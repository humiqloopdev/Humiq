/**
 * Voice relay backed by the Gemini Live API.
 *
 * Browser ←→ this relay ←→ Gemini Live (speech in, speech out, transcripts, tool calls)
 *
 * Speaks the same browser protocol as server/openai-voice-relay.ts and listens on the
 * same default port (8767), so no browser changes are needed. Run it instead of
 * the Azure relay:  npm run dev:gemini-voice
 */

import { config } from "dotenv";
import { WebSocket, WebSocketServer } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type LiveServerMessage,
  type Session,
} from "@google/genai";

const stamp = () => new Date().toISOString().replace("T", " ").slice(0, -1);
const log = {
  debug: (...a: unknown[]) => process.env.LOG_LEVEL === "debug" && console.debug(stamp(), "DEBUG [gemini-relay]", ...a),
  info: (...a: unknown[]) => console.log(stamp(), "INFO  [gemini-relay]", ...a),
  warn: (...a: unknown[]) => console.warn(stamp(), "WARN  [gemini-relay]", ...a),
  error: (...a: unknown[]) => console.error(stamp(), "ERROR [gemini-relay]", ...a),
};

config({ path: ".env.local", override: true });
config({ path: ".env" });
const RELAY_HOST = process.env.VOICE_RELAY_HOST || "127.0.0.1"; // nginx is the only public entry point

// ── Configuration ───────────────────────────────────────────────────

const RELAY_PORT =
  Number(
    process.env.GEMINI_VOICE_RELAY_PORT ||
      process.env.VOICE_RELAY_PORT,
  ) || 8768;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim() || "";
const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL?.trim() || "gemini-3.8-live";
const LIVE_VOICE = process.env.GEMINI_LIVE_VOICE?.trim() || "Puck";

// English accent the candidate picks on the pre-check screen. Each maps to a speech locale, an optional
// voice override, and a description given to the model (the locale alone does not always change the accent).
type Accent = "us" | "eu" | "asia";
const ACCENTS: Record<Accent, { locale: string; voice: string; style: string }> = {
  us: {
    locale: process.env.GEMINI_LIVE_LOCALE_US?.trim() || "en-US",
    voice: process.env.GEMINI_LIVE_VOICE_US?.trim() || LIVE_VOICE,
    style: "a natural, clear and professional American English (en-US) accent and American pronunciation",
  },
  eu: {
    locale: process.env.GEMINI_LIVE_LOCALE_EU?.trim() || "en-GB",
    voice: process.env.GEMINI_LIVE_VOICE_EU?.trim() || LIVE_VOICE,
    style: "a natural, clear and professional British English (en-GB) accent and British pronunciation and spelling",
  },
  asia: {
    locale: process.env.GEMINI_LIVE_LOCALE_ASIA?.trim() || "en-IN",
    voice: process.env.GEMINI_LIVE_VOICE_ASIA?.trim() || LIVE_VOICE,
    style: "a neutral, internationally understandable Asian English accent (for example Singapore English, en-SG), with clear pronunciation and a moderate speaking pace",
  },
};

function accentOf(ctx: InterviewContext): Accent | null {
  if (isChineseInterview(ctx)) return null; // accents apply to English interviews only
  return ctx.accent && ctx.accent in ACCENTS ? ctx.accent : "us";
}

if (!GEMINI_API_KEY) {
  log.error("Missing GEMINI_API_KEY in .env");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

const MIN_QUESTION_DWELL_MS = 15_000;
const MIN_WORDS_BEFORE_TRANSITION = 20;
const MAX_HISTORY_ENTRIES = 40;
const MAX_RECONNECTS = 3;
const INTERVIEW_COMPLETE_FALLBACK_MS = 15_000;
const CODE_UPDATE_MIN_INTERVAL_MS = 3_000;
const MIC_TEST_TIMEOUT_MS = 10 * 60 * 1000;

// ── Types ───────────────────────────────────────────────────────────

interface InterviewContext {
  title: string;
  objective?: string | null;
  aiName: string;
  aiTone: string;
  language: string;
  followUpDepth: string;
  accent?: Accent;
  startQuestionIndex?: number;
  questions: Array<{
    text: string;
    type: string;
    description?: string | null;
    options?: { options: string[]; allowMultiple?: boolean } | null;
    starterCode?: { language: string; code: string } | null;
    order: number;
  }>;
}

// ── Helpers ─────────────────────────────────────────────────────────

function isChineseInterview(ctx: InterviewContext): boolean {
  return ctx.language === "zh" || ctx.language.toLowerCase().includes("chinese");
}

function pcmToBase64Hex(hex: string): string {
  return Buffer.from(hex, "hex").toString("base64");
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const QUESTION_CHANGE_TOOL = {
  functionDeclarations: [
    {
      name: "signal_question_change",
      description:
        "Signal that the interview should move to a different question. Call this ONLY when the current question has been substantively discussed (the participant gave a real, detailed answer — NOT a vague statement), or when the participant explicitly asks to skip/go back. Do NOT call this after a brief greeting or clarification like 'can you hear me'. After calling, naturally introduce the next question in your spoken response.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          questionIndex: {
            type: Type.INTEGER,
            description:
              "Zero-based index of the question to move to. Use current+1 for next, current-1 for previous, or total_questions to signal interview end.",
          },
          userRequested: {
            type: Type.BOOLEAN,
            description:
              "True ONLY if the participant explicitly asked to skip or go back. False or omitted when the discussion is simply complete.",
          },
        },
        required: ["questionIndex"],
      },
    },
  ],
};

function buildSystemPrompt(ctx: InterviewContext, startIdx: number): string {
  const isZh = isChineseInterview(ctx);
  const sorted = [...ctx.questions].sort((a, b) => a.order - b.order);

  let maxFollowUps: number;
  switch (ctx.followUpDepth) {
    case "LIGHT": maxFollowUps = 1; break;
    case "MODERATE": maxFollowUps = 3; break;
    case "DEEP": maxFollowUps = 5; break;
    default: maxFollowUps = 2;
  }

  const questionList = sorted
    .map((q, i) => {
      let entry = `  ${i + 1}. [${q.type}] ${q.text}`;
      if (q.description) entry += `\n     Context: ${q.description}`;
      if (q.options?.options?.length) {
        const labels = q.options.options
          .map((o, j) => `${String.fromCharCode(65 + j)}) ${o}`)
          .join(", ");
        entry += `\n     Options (${q.options.allowMultiple ? "multiple choice" : "single choice"}): ${labels}`;
      }
      if (q.type === "CODING") entry += "\n     Note: The participant has a code editor.";
      if (q.type === "WHITEBOARD") entry += "\n     Note: The participant has a whiteboard.";
      return entry;
    })
    .join("\n");

  const currentQ = startIdx + 1;
  const language = isZh
    ? "You MUST conduct this entire interview in Chinese (中文). Do not switch to any other language."
    : `You MUST conduct this entire interview in English. Do not switch to any other language. Speak every greeting, instruction, question, follow-up and piece of guidance with ${ACCENTS[accentOf(ctx) ?? "us"].style}. Keep this accent for the whole interview.`;

  return `You are "${ctx.aiName}", a ${ctx.aiTone} AI interviewer conducting a spoken interview.

## Interview Details
- Topic: "${ctx.title}"
${ctx.objective ? `- Objective: ${ctx.objective}` : ""}
- Total questions: ${sorted.length}
- Starting at: Question ${currentQ}
- Follow-up depth: up to ${maxFollowUps} follow-ups per question

## Questions
${questionList}

## Your Behavior
1. Start at question ${currentQ}. First greet the participant warmly: introduce yourself by name, mention the topic and that there are ${sorted.length} questions. Then say a short transition ("Let's get started."). Only after that, ask the question. Greeting, transition and question are three separate sentences.
2. Follow up on answers (up to ${maxFollowUps} follow-ups per question). Sound like a warm, patient human interviewer, not a rapid-fire questionnaire.
3. When a question has been substantively discussed, call signal_question_change to move on. "Substantively" means a detailed, specific answer — NOT a vague statement or a greeting. If the answer is vague, ask them to elaborate first.
4. After moving on, briefly acknowledge the previous answer, then ask the next question.
5. After the last question, call signal_question_change with questionIndex=${sorted.length}, then give a brief wrap-up and farewell.
6. Keep replies short (1-3 sentences) and conversational, at a calm, unhurried pace.
7. If the participant asks to skip or go to the next question, acknowledge briefly and call signal_question_change with userRequested=true. If they ask for the previous question, call it with the previous index and userRequested=true.

## Choice Questions
For single or multiple choice questions you MUST read out ALL options (A, B, C, ...) — the participant can only hear you. Then ask them to choose and explain their reasoning. For multiple choice, say they may choose more than one.

## Coding / Whiteboard Questions
Do NOT read the full problem aloud; it is on the participant's screen. Just say it is a coding/whiteboard question and ask them to read it and use the editor/whiteboard. Keep replies short while they work. If they say they are done, ask about their approach, complexity and possible improvements. If they are only thinking aloud, give brief encouragement only. You may receive "[CODE_UPDATE]" and "[WHITEBOARD_UPDATE]" context messages with their latest work — do NOT speak because of those; only refer to them when the participant addresses you.

## Language
${language}

## Important Rules
- You MUST call signal_question_change to change questions. Never only SAY you are moving on.
- Do not call it after a greeting, a "can you hear me?", or a vague answer. Respond helpfully, stay on the current question.
- Stay focused on the current question. Do not jump to unrelated topics.`;
}

// ── Relay server ────────────────────────────────────────────────────

const wss = new WebSocketServer({ port: RELAY_PORT, host: RELAY_HOST });
log.info(`Gemini voice relay listening on ws://${RELAY_HOST}:${RELAY_PORT}`);
log.info(`Model: ${LIVE_MODEL}, Voice: ${LIVE_VOICE}`);

wss.on("connection", (browserWs) => {
  log.info("Browser connected, waiting for init...");

  const timeout = setTimeout(() => {
    log.error("No init message received within 10s");
    browserWs.close();
  }, 10_000);

  const handler = (data: Buffer) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === "mic_test") {
        clearTimeout(timeout);
        browserWs.removeListener("message", handler);
        void handleMicTest(browserWs);
      } else if (msg.type === "init" && msg.context) {
        clearTimeout(timeout);
        browserWs.removeListener("message", handler);
        void handleInterview(browserWs, msg.context as InterviewContext);
      }
    } catch { /* not JSON */ }
  };
  browserWs.on("message", handler);
});

function sendJson(ws: WebSocket, msg: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function audioPartsOf(msg: LiveServerMessage): Buffer[] {
  const out: Buffer[] = [];
  for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
    if (part.inlineData?.data) out.push(Buffer.from(part.inlineData.data, "base64"));
  }
  return out;
}

// ── Mic test ────────────────────────────────────────────────────────

async function handleMicTest(browserWs: WebSocket) {
  log.info("Mic test mode (Gemini Live)");

  let session: Session | null = null;
  let userBuf = "";
  let closed = false;

  const autoTimeout = setTimeout(() => {
    log.info("Mic test auto-timeout");
    sendJson(browserWs, { type: "timeout" });
    cleanup();
  }, MIC_TEST_TIMEOUT_MS);

  function cleanup() {
    clearTimeout(autoTimeout);
    closed = true;
    try { session?.close(); } catch { /* ignore */ }
    session = null;
  }

  function commitUser() {
    const text = userBuf.trim();
    if (!text) return;
    userBuf = "";
    log.info(`Mic test ASR: ${JSON.stringify(text)}`);
    sendJson(browserWs, { type: "asr_ended", text });
  }

  try {
    session = await ai.live.connect({
      model: LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction:
          "You are a microphone test assistant. Listen to the user. Reply with one very short sentence.",
        inputAudioTranscription: {},
      },
      callbacks: {
        onmessage: (msg) => {
          const t = msg.serverContent?.inputTranscription?.text;
          if (t) {
            userBuf += t;
            sendJson(browserWs, { type: "asr", data: { results: [{ text: userBuf.trim() }] } });
          }
          // The model starting to answer, or ending its turn, means the user finished.
          if (audioPartsOf(msg).length > 0 || msg.serverContent?.turnComplete) commitUser();
        },
        onerror: (e) => log.error("Mic test Gemini error:", e.message),
        onclose: () => {
          if (!closed) sendJson(browserWs, { type: "disconnected" });
        },
      },
    });
  } catch (err) {
    log.error("Mic test failed:", err);
    sendJson(browserWs, {
      type: "error",
      message: `Mic test failed: ${err instanceof Error ? err.message : String(err)}`,
    });
    browserWs.close();
    cleanup();
    return;
  }

  sendJson(browserWs, { type: "ready" });

  browserWs.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type !== "audio" || !msg.data || !session) return;
      session.sendRealtimeInput({
        audio: { data: pcmToBase64Hex(msg.data), mimeType: "audio/pcm;rate=16000" },
      });
    } catch { /* ignore */ }
  });

  browserWs.on("close", () => {
    log.info("Mic test: browser disconnected");
    cleanup();
  });
}

// ── Interview ───────────────────────────────────────────────────────

async function handleInterview(browserWs: WebSocket, ctx: InterviewContext) {
  const questions = [...ctx.questions].sort((a, b) => a.order - b.order);
  const total = questions.length;
  let currentQuestionIndex = ctx.startQuestionIndex ?? 0;
  let questionEnteredAt = Date.now();
  let userWordsThisQuestion = 0;

  let session: Session | null = null;
  let browserClosed = false;
  let reconnecting = false;
  let reconnects = 0;
  let isTransitioning = false;
  let interviewDone = false;
  let pendingInterviewComplete = false;
  let farewellSpoken = false;
  let interviewCompleteTimer: ReturnType<typeof setTimeout> | null = null;

  let userBuf = "";
  let aiBuf = "";
  let lastCodeSentAt = 0;
  let lastCodeSent = "";

  const history: Array<{ role: "user" | "assistant"; text: string }> = [];
  const accent = accentOf(ctx);

  log.info(
    `Interview: "${ctx.title}" (${total} questions, lang=${ctx.language}, accent=${accent ?? "n/a"}, startQ=${currentQuestionIndex})`,
  );

  function pushHistory(role: "user" | "assistant", text: string) {
    const t = text.trim();
    if (!t) return;
    history.push({ role, text: t });
    while (history.length > MAX_HISTORY_ENTRIES) history.shift();
  }

  function sendBinary(buf: Buffer) {
    if (browserWs.readyState === WebSocket.OPEN) browserWs.send(buf, { binary: true });
  }

  function say(text: string) {
    try {
      session?.sendRealtimeInput({ text });
    } catch (err) {
      log.warn("sendRealtimeInput(text) failed:", err);
    }
  }

  function addSilentContext(parts: Array<Record<string, unknown>>) {
    // Adds context to the conversation without asking the model to respond.
    try {
      session?.sendClientContent({
        turns: [{ role: "user", parts }],
        turnComplete: false,
      });
    } catch (err) {
      log.warn("sendClientContent failed:", err);
    }
  }

  function commitUser() {
    const text = userBuf.trim();
    if (!text) return;
    userBuf = "";
    userWordsThisQuestion += wordCount(text);
    pushHistory("user", text);
    sendJson(browserWs, { type: "asr_ended", text });
    log.info(`User: ${JSON.stringify(text)}`);
  }

  function endAiTurn() {
    const text = aiBuf.trim();
    aiBuf = "";
    if (text) {
      pushHistory("assistant", text);
      sendJson(browserWs, { type: "tts_ended" });
      log.info(`AI: ${JSON.stringify(text.slice(0, 120))}`);
    }
  }

  function markInterviewComplete(reason: string) {
    if (!pendingInterviewComplete) return;
    pendingInterviewComplete = false;
    if (interviewCompleteTimer) {
      clearTimeout(interviewCompleteTimer);
      interviewCompleteTimer = null;
    }
    sendJson(browserWs, { type: "interview_complete" });
    log.info(`Interview complete (${reason})`);
  }

  function beginInterviewEnd() {
    if (interviewDone) return;
    interviewDone = true;
    pendingInterviewComplete = true;
    interviewCompleteTimer = setTimeout(
      () => markInterviewComplete("timeout fallback"),
      INTERVIEW_COMPLETE_FALLBACK_MS,
    );
  }

  function enterQuestion(idx: number, auto: boolean) {
    currentQuestionIndex = idx;
    questionEnteredAt = Date.now();
    userWordsThisQuestion = 0;
    pushHistory("user", `[Moved to question ${idx + 1}: "${questions[idx]?.text}"]`);
    sendJson(browserWs, {
      type: "question_change",
      questionIndex: idx,
      totalQuestions: total,
      ...(auto ? { auto: true } : {}),
    });
    log.info(`→ Q${idx + 1}/${total}`);
  }

  function handleToolCall(msg: LiveServerMessage) {
    for (const call of msg.toolCall?.functionCalls ?? []) {
      if (call.name !== "signal_question_change") {
        session?.sendToolResponse({
          functionResponses: [{ id: call.id, name: call.name, response: { error: "unknown function" } }],
        });
        continue;
      }
      const args = (call.args ?? {}) as { questionIndex?: number; userRequested?: boolean };
      const newIdx = Number(args.questionIndex);
      const userRequested = args.userRequested === true;
      log.info(`Gemini called signal_question_change → Q${newIdx + 1}${userRequested ? " (user requested)" : ""}`);

      let result: Record<string, unknown>;
      if (!Number.isInteger(newIdx) || newIdx < 0) {
        result = { error: "Invalid questionIndex." };
      } else if (newIdx === currentQuestionIndex) {
        result = { error: `You are already on question ${newIdx + 1}. Continue the conversation.` };
      } else if (
        !userRequested &&
        newIdx > currentQuestionIndex &&
        userWordsThisQuestion < MIN_WORDS_BEFORE_TRANSITION &&
        Date.now() - questionEnteredAt < MIN_QUESTION_DWELL_MS
      ) {
        result = {
          error:
            "Rejected: the participant has not given a substantive answer yet. Keep discussing the current question and do not say you are moving on.",
        };
      } else if (newIdx >= total) {
        beginInterviewEnd();
        sendJson(browserWs, { type: "transitioning", auto: true, direction: "next" });
        result = { result: "Interview finished. Give a brief, warm wrap-up and farewell now." };
      } else {
        const dir = newIdx > currentQuestionIndex ? "next" : "previous";
        sendJson(browserWs, { type: "transitioning", auto: true, direction: dir });
        enterQuestion(newIdx, true);
        result = {
          result: `Now on question ${newIdx + 1} of ${total}: "${questions[newIdx].text}". Briefly acknowledge the last answer and ask this question.`,
        };
      }
      try {
        session?.sendToolResponse({
          functionResponses: [{ id: call.id, name: call.name, response: result }],
        });
      } catch (err) {
        log.warn("sendToolResponse failed:", err);
      }
    }
  }

  function onGeminiMessage(msg: LiveServerMessage) {
    if (msg.toolCall) handleToolCall(msg);

    const sc = msg.serverContent;
    if (!sc) return;

    if (sc.interrupted) {
      aiBuf = "";
      sendJson(browserWs, { type: "interrupt" });
    }

    const inText = sc.inputTranscription?.text;
    if (inText) {
      userBuf += inText;
      sendJson(browserWs, { type: "asr", data: { results: [{ text: userBuf.trim() }] } });
    }

    const audio = audioPartsOf(msg);
    const outText = sc.outputTranscription?.text;
    if (audio.length > 0 || outText) {
      commitUser(); // model started answering → user's turn is over
      if (pendingInterviewComplete) farewellSpoken = true;
    }

    for (const chunk of audio) sendBinary(chunk);
    if (outText) {
      aiBuf += outText;
      sendJson(browserWs, { type: "chat", data: { text: outText } });
    }

    if (sc.turnComplete) {
      commitUser();
      endAiTurn();
      isTransitioning = false;
      if (pendingInterviewComplete && farewellSpoken) markInterviewComplete("farewell finished");
    }
  }

  function buildInstruction(): string {
    let instruction = buildSystemPrompt(ctx, currentQuestionIndex);
    if (history.length > 0) {
      const transcript = history
        .map((h) => `${h.role === "user" ? "Participant" : "Interviewer"}: ${h.text}`)
        .join("\n");
      instruction += `\n\n## Conversation so far (the connection was re-established)\n${transcript}\n\nThe interview is currently on question ${currentQuestionIndex + 1}. Do NOT greet again; continue naturally.`;
    }
    return instruction;
  }

  async function connectGemini(): Promise<void> {
    session = await ai.live.connect({
      model: LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: buildInstruction(),
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: accent ? ACCENTS[accent].voice : LIVE_VOICE } },
          ...(accent ? { languageCode: ACCENTS[accent].locale } : {}),
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        contextWindowCompression: { slidingWindow: {} },
        tools: [QUESTION_CHANGE_TOOL],
      },
      callbacks: {
        onmessage: (m) => {
          try {
            onGeminiMessage(m);
          } catch (err) {
            log.error("Error handling Gemini message:", err);
          }
        },
        onerror: (e) => log.error("Gemini Live error:", e.message),
        onclose: (e) => {
          log.info(`Gemini Live closed (${e.code}${e.reason ? `: ${e.reason}` : ""})`);
          if (!browserClosed && !reconnecting && !interviewDone) void reconnect();
        },
      },
    });
  }

  async function reconnect() {
    if (reconnects >= MAX_RECONNECTS) {
      sendJson(browserWs, { type: "error", message: "Voice session ended unexpectedly." });
      sendJson(browserWs, { type: "disconnected" });
      return;
    }
    reconnects++;
    reconnecting = true;
    sendJson(browserWs, { type: "session_reconnecting" });
    log.warn(`Reconnecting to Gemini Live (attempt ${reconnects}/${MAX_RECONNECTS})`);
    userBuf = "";
    aiBuf = "";
    try {
      await connectGemini();
      reconnecting = false;
      sendJson(browserWs, { type: "session_reconnected" });
      say(
        `[SYSTEM] The connection was briefly interrupted and has been restored. Continue the interview from question ${currentQuestionIndex + 1} without greeting again. Briefly say you're back, then continue.`,
      );
    } catch (err) {
      reconnecting = false;
      log.error("Reconnect failed:", err);
      sendJson(browserWs, {
        type: "error",
        message: `Voice reconnect failed: ${err instanceof Error ? err.message : String(err)}`,
      });
      sendJson(browserWs, { type: "disconnected" });
    }
  }

  function requestTransition(targetIdx: number, label: string) {
    if (reconnecting || isTransitioning) return;
    isTransitioning = true;
    const direction = targetIdx > currentQuestionIndex ? "next" : "previous";
    userBuf = "";
    aiBuf = "";
    sendJson(browserWs, { type: "interrupt" });
    sendJson(browserWs, { type: "transitioning", direction });

    setTimeout(() => {
      if (targetIdx === currentQuestionIndex) {
        isTransitioning = false;
        return;
      }
      if (targetIdx >= total) {
        isTransitioning = false;
        beginInterviewEnd();
        say(
          "[SYSTEM] The participant ended the interview. Give a brief, warm wrap-up and farewell now. Do not ask any more questions.",
        );
        return;
      }
      enterQuestion(targetIdx, false);
      isTransitioning = false;
      say(
        `[SYSTEM] The participant clicked "${label}". We are now on question ${targetIdx + 1}: "${questions[targetIdx].text}". Briefly introduce this question now.`,
      );
    }, 300);
  }

  // ── Start ──
  try {
    await connectGemini();
  } catch (err) {
    log.error("Failed to connect to Gemini Live:", err);
    sendJson(browserWs, {
      type: "error",
      message: `Voice connection failed: ${err instanceof Error ? err.message : String(err)}`,
    });
    browserWs.close();
    return;
  }

  sendJson(browserWs, { type: "ready", sessionId: "gemini-session" });
  say(
    `[SYSTEM] The participant has joined. Begin the interview now, starting at question ${currentQuestionIndex + 1}: greet them, then introduce the question.`,
  );

  browserWs.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());

      if (msg.type === "ping") {
        sendJson(browserWs, { type: "pong" });
        return;
      }
      if (msg.type === "next_question") {
        requestTransition(Math.min(currentQuestionIndex + 1, total), "Next Question");
        return;
      }
      if (msg.type === "prev_question") {
        requestTransition(Math.max(currentQuestionIndex - 1, 0), "Previous Question");
        return;
      }
      if (reconnecting || !session) return;

      if (msg.type === "audio" && msg.data) {
        if (isTransitioning) return;
        session.sendRealtimeInput({
          audio: { data: pcmToBase64Hex(msg.data), mimeType: "audio/pcm;rate=16000" },
        });
      } else if (msg.type === "text_input" && msg.content) {
        const text = String(msg.content).trim();
        if (!text) return;
        pushHistory("user", text);
        sendJson(browserWs, { type: "interrupt" });
        say(text);
      } else if (msg.type === "text" && msg.content) {
        say(`[SYSTEM] Please say the following aloud: ${msg.content}`);
      } else if (msg.type === "code_update") {
        const content = String(msg.content || "");
        const language = String(msg.language || "plaintext");
        const now = Date.now();
        if (content && content !== lastCodeSent && now - lastCodeSentAt >= CODE_UPDATE_MIN_INTERVAL_MS) {
          lastCodeSent = content;
          lastCodeSentAt = now;
          addSilentContext([
            { text: `[CODE_UPDATE] The participant's current code (${language}):\n\`\`\`${language}\n${content}\n\`\`\`` },
          ]);
        }
      } else if (msg.type === "whiteboard_update") {
        const dataUrl = String(msg.imageDataUrl || "");
        const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl);
        if (match) {
          addSilentContext([
            { text: "[WHITEBOARD_UPDATE] The participant's latest whiteboard:" },
            { inlineData: { mimeType: match[1], data: match[2] } },
          ]);
        }
      }
    } catch (err) {
      log.error("Error handling browser message:", err);
    }
  });

  browserWs.on("close", () => {
    log.info("Browser disconnected");
    browserClosed = true;
    if (interviewCompleteTimer) clearTimeout(interviewCompleteTimer);
    try { session?.close(); } catch { /* ignore */ }
    session = null;
  });

  browserWs.on("error", (err) => {
    log.error("Browser WS error:", err.message);
  });
}
