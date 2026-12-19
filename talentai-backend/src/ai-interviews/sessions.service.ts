import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { InterviewsService } from './interviews.service';
import { assertLlmConfigured, getProvider, REPORT_MODEL } from './lib/ai/registry';
import { withLlmContext } from './lib/ai/runtime';
import { friendlyAiError } from './lib/ai/friendly-error';
import { extractJson } from './lib/ai/extract-json';
import { buildInterviewerPrompt } from './lib/ai/prompts/interviewer';
import { buildSummaryPrompt } from './lib/ai/prompts/summary';
import type { LLMMessage, LLMProvider } from './lib/ai/types';
import { ScorecardService } from './scorecard.service';
import { DUPLICATE_PARTICIPATION_MESSAGE, isValidEmail, normalizeEmail } from './lib/participation';

/** Turns any provider failure (missing/invalid key, quota, network) into a clear 503 instead of a bare 500. */
async function callLlm<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    throw new ServiceUnavailableException(friendlyAiError(e));
  }
}

const MOVE_ON_PATTERN = /\b(next\s*question|move\s*on|skip\s*(this|it)?|next\s*one|let'?s\s*(move|continue)\s*(on|forward)?)\b/i;

/** Public-facing view of an interview: never expose the owner or internal settings the participant does not need. */
const MAX_CODE_LENGTH = 50_000;
const PUBLIC_INTERVIEW_INCLUDE = { questions: { orderBy: { order: 'asc' as const } } };

/**
 * Candidate-side interview runtime (join by share link or invite token, chat turns, completion)
 * plus the AI-generated session report used by the employer Sessions screen.
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private prisma: PrismaService,
    private interviews: InterviewsService,
    private scorecards: ScorecardService,
  ) {}

  /* ── Joining ────────────────────────────────────────────── */

  async interviewBySlug(slug: string) {
    const interview = await this.prisma.aiInterview.findFirst({
      where: { publicSlug: slug, isActive: true },
      include: PUBLIC_INTERVIEW_INCLUDE,
    });
    if (!interview) throw new NotFoundException('Interview not found');
    return interview;
  }

  private startingMode(voiceEnabled: boolean) {
    return voiceEnabled ? ('VOICE' as const) : ('CHAT' as const);
  }

  async createSession(body: { interviewSlug: string; participantName?: string; participantEmail?: string }) {
    const interview = await this.interviewBySlug(body.interviewSlug);

    if (interview.requireInvite) {
      const email = body.participantEmail?.trim().toLowerCase();
      if (!email) throw new ForbiddenException('Email is required for invite-only interviews.');
      const candidate = await this.prisma.aiInterviewCandidate.findFirst({ where: { interviewId: interview.id, email } });
      if (!candidate) throw new ForbiddenException('Your email is not on the invite list for this interview.');
    }

    // An email is optional on open links, but when one is given it must be valid and counts as that person's one attempt.
    const email = normalizeEmail(body.participantEmail);
    if (email && !isValidEmail(email)) throw new BadRequestException('Enter a valid email address');

    const session = await this.createSessionOnce(interview.id, email || null, {
      participantName: body.participantName ?? null,
      modeUsed: this.startingMode(interview.voiceEnabled),
      currentQuestionId: interview.questions[0]?.id ?? null,
    });
    return { sessionId: session.id, interview };
  }

  /**
   * Creates a session and, when an email is known, records the (interview, normalized email) participation in the same
   * transaction. The unique constraint on that pair is what stops duplicates, so two tabs or two simultaneous requests
   * can never both get a session: one wins, the other gets a 409.
   */
  private async createSessionOnce(
    interviewId: string,
    email: string | null,
    data: Omit<Prisma.AiInterviewSessionUncheckedCreateInput, 'interviewId' | 'participantEmail'>,
  ) {
    if (!email) return this.prisma.aiInterviewSession.create({ data: { ...data, interviewId } });

    const taken = await this.prisma.aiInterviewParticipation.findUnique({
      where: { interviewId_emailNormalized: { interviewId, emailNormalized: email } },
      select: { id: true },
    });
    if (taken) throw new ConflictException(DUPLICATE_PARTICIPATION_MESSAGE);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const participation = await tx.aiInterviewParticipation.create({ data: { interviewId, emailNormalized: email } });
        const session = await tx.aiInterviewSession.create({ data: { ...data, interviewId, participantEmail: email } });
        await tx.aiInterviewParticipation.update({ where: { id: participation.id }, data: { sessionId: session.id } });
        return session;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(DUPLICATE_PARTICIPATION_MESSAGE);
      }
      throw e;
    }
  }

  /** Signed-in candidate attends a published interview from the listing. Open to any candidate, once per email per interview. */
  async attendFromListing(userId: string, interviewId: string, rawEmail: string) {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) throw new BadRequestException('Enter a valid email address');

    const interview = await this.prisma.aiInterview.findFirst({
      where: { id: interviewId, isActive: true, publicSlug: { not: null } },
      include: PUBLIC_INTERVIEW_INCLUDE,
    });
    if (!interview) throw new NotFoundException('This interview is no longer open.');

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
    const session = await this.createSessionOnce(interview.id, email, {
      participantName: user?.fullName ?? null,
      modeUsed: this.startingMode(interview.voiceEnabled),
      currentQuestionId: interview.questions[0]?.id ?? null,
    });
    return { sessionId: session.id, interview };
  }

  /**
   * Job application flow: the signed-in candidate starts the AI interview that belongs to the job they applied to.
   * Same once-per-email rule as every other interview. `metadata` carries the application snapshot (skills, experience).
   */
  async startForJob(interviewId: string, email: string, name: string | null, metadata: Prisma.InputJsonValue) {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) throw new BadRequestException('Enter a valid email address');
    const interview = await this.prisma.aiInterview.findFirst({ where: { id: interviewId, isActive: true, jobId: { not: null } }, include: PUBLIC_INTERVIEW_INCLUDE });
    if (!interview) throw new NotFoundException('This interview is no longer available.');
    const session = await this.createSessionOnce(interview.id, normalized, {
      participantName: name,
      participantMetadata: metadata,
      modeUsed: this.startingMode(interview.voiceEnabled),
      currentQuestionId: interview.questions[0]?.id ?? null,
    });
    return { sessionId: session.id, interview };
  }

  async candidateByToken(token: string) {
    const candidate = await this.prisma.aiInterviewCandidate.findUnique({
      where: { inviteToken: token },
      include: { interview: { include: PUBLIC_INTERVIEW_INCLUDE } },
    });
    if (!candidate) throw new NotFoundException('Invalid invite link');
    return candidate;
  }

  async createFromInvite(inviteToken: string) {
    const candidate = await this.candidateByToken(inviteToken);
    const { interview } = candidate;

    if (candidate.sessionId) {
      const existing = await this.prisma.aiInterviewSession.findUnique({ where: { id: candidate.sessionId } });
      if (existing) return { sessionId: existing.id, interview, isExisting: true };
    }

    const session = await this.createSessionOnce(interview.id, normalizeEmail(candidate.email) || null, {
      participantName: candidate.name,
      participantPhone: candidate.phone,
      modeUsed: this.startingMode(interview.voiceEnabled),
      currentQuestionId: interview.questions[0]?.id ?? null,
    });
    await this.prisma.aiInterviewCandidate.update({ where: { id: candidate.id }, data: { sessionId: session.id } });
    return { sessionId: session.id, interview, isExisting: false };
  }

  /** Employer-only: open a throwaway session on one of their own published interviews. */
  async createPreview(userId: string, interviewId: string) {
    const employerId = await this.interviews.employerIdFor(userId);
    const interview = await this.prisma.aiInterview.findFirst({
      where: { id: interviewId, employerId },
      include: PUBLIC_INTERVIEW_INCLUDE,
    });
    if (!interview) throw new NotFoundException('Interview not found');
    if (!interview.publicSlug || !interview.isActive) {
      throw new BadRequestException('Publish the interview before opening a preview session.');
    }
    const session = await this.prisma.aiInterviewSession.create({
      data: {
        interviewId,
        participantName: 'Preview',
        participantMetadata: { preview: true },
        modeUsed: this.startingMode(interview.voiceEnabled),
        currentQuestionId: interview.questions[0]?.id ?? null,
      },
    });
    return { sessionId: session.id, interview, slug: interview.publicSlug };
  }

  /* ── In-session ─────────────────────────────────────────── */

  async getSession(id: string) {
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id },
      include: { interview: { include: PUBLIC_INTERVIEW_INCLUDE }, messages: { orderBy: { timestamp: 'asc' } } },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }

  private async activeSession(id: string) {
    const session = await this.prisma.aiInterviewSession.findUnique({ where: { id } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'IN_PROGRESS') throw new BadRequestException('Session is no longer active');
    return session;
  }

  async addMessage(
    sessionId: string,
    body: { content: string; contentType?: string; questionId?: string; internal?: boolean; whiteboardData?: { label?: string; code?: string; language?: string } },
  ) {
    await this.activeSession(sessionId);
    if (!body.content?.trim()) throw new BadRequestException('content is required');
    // Submitted code is stored with its label/language so the AI report and the session page can show it as a snippet.
    const isCode = body.contentType === 'CODE';
    if (isCode && body.content.length > MAX_CODE_LENGTH) throw new BadRequestException(`Code is too long (max ${MAX_CODE_LENGTH} characters)`);
    const whiteboardData = isCode
      ? {
          label: String(body.whiteboardData?.label ?? 'Code').slice(0, 120),
          code: body.content,
          language: String(body.whiteboardData?.language ?? 'plaintext').slice(0, 32),
        }
      : undefined;
    const [userMessage] = await this.prisma.$transaction([
      this.prisma.aiInterviewMessage.create({
        data: {
          sessionId,
          role: body.internal ? 'SYSTEM' : 'USER',
          content: body.content,
          contentType: (body.contentType as any) ?? 'TEXT',
          questionId: body.questionId ?? null,
          whiteboardData,
          wordCount: body.content.split(/\s+/).length,
        },
      }),
      this.prisma.aiInterviewSession.update({ where: { id: sessionId }, data: { lastActivityAt: new Date() } }),
    ]);
    return { userMessage };
  }

  async setCurrentQuestion(sessionId: string, questionId: string) {
    await this.activeSession(sessionId);
    await this.prisma.aiInterviewSession.update({ where: { id: sessionId }, data: { currentQuestionId: questionId } });
    return { success: true };
  }

  /** One interviewer turn: build the prompt from the script + history, call the LLM, persist and interpret its markers. */
  async chat(
    sessionId: string,
    body: { messages: { role: 'user' | 'assistant'; content: string }[]; currentQuestionIndex?: number; manualNavigation?: boolean },
  ) {
    const session = await this.activeSession(sessionId);
    const interview = await this.prisma.aiInterview.findUnique({
      where: { id: session.interviewId },
      include: { questions: { orderBy: { order: 'asc' } } },
    });
    if (!interview) throw new NotFoundException('Interview not found');

    const index = body.currentQuestionIndex ?? 0;
    const history: LLMMessage[] = (body.messages ?? [])
      .filter((m) => typeof m.content === 'string' && m.content.trim())
      .map((m) => ({ role: m.role, content: m.content.trim() }));

    let provider: LLMProvider;
    try {
      assertLlmConfigured();
      provider = getProvider(interview.llmProvider);
    } catch (e) {
      throw new ServiceUnavailableException((e as Error).message);
    }

    const response = await withLlmContext({ employerId: interview.employerId, sessionId, purpose: 'interview_chat' }, () =>
      callLlm(() =>
        provider.generateResponse({
          messages: buildInterviewerPrompt({ interview, conversationHistory: history, currentQuestionIndex: index }),
          temperature: 0.7,
          maxTokens: 1024,
          model: interview.llmModel ?? undefined,
        }),
      ),
    );

    const isComplete = response.content.includes('[INTERVIEW_COMPLETE]');
    let questionAdvanced = response.content.includes('[NEXT_QUESTION]');
    // The greeting only introduces question 1, so a marker there is a model mistake.
    if (questionAdvanced && history.length === 0) questionAdvanced = false;
    if (questionAdvanced && body.manualNavigation) questionAdvanced = false;

    const content = response.content.replace('[INTERVIEW_COMPLETE]', '').replace('[NEXT_QUESTION]', '').trim();

    // Fallback: the model sometimes moves on verbally without the marker after "next question".
    if (!body.manualNavigation && !questionAdvanced && !isComplete && history.length > 0) {
      const lastUser = [...history].reverse().find((m) => m.role === 'user');
      const nextQ = interview.questions[index + 1];
      if (lastUser && typeof lastUser.content === 'string' && MOVE_ON_PATTERN.test(lastUser.content) && nextQ) {
        const words = nextQ.text.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
        const lower = content.toLowerCase();
        if (words.length && words.filter((w) => lower.includes(w)).length / words.length >= 0.4) questionAdvanced = true;
      }
    }

    await this.prisma.aiInterviewMessage.create({
      data: { sessionId, role: 'ASSISTANT', content, wordCount: content.split(/\s+/).length },
    });
    if (questionAdvanced && interview.questions[index + 1]) {
      await this.prisma.aiInterviewSession.update({
        where: { id: sessionId },
        data: { currentQuestionId: interview.questions[index + 1].id },
      });
    }
    return { content, questionAdvanced, isComplete };
  }

  async complete(sessionId: string) {
    const session = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    const first = await this.prisma.aiInterviewMessage.findFirst({ where: { sessionId }, orderBy: { timestamp: 'asc' } });
    const start = first?.timestamp ?? session.startedAt;
    const now = new Date();
    await this.prisma.aiInterviewSession.update({
      where: { id: sessionId },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        startedAt: start,
        totalDurationSeconds: Math.round((+now - +start) / 1000),
      },
    });
    // Job interviews: tell both sides and, for chat sessions, build the AI report (which ends by generating the scorecard).
    // Voice sessions get their report from voiceSave.
    if (session.status !== 'COMPLETED') void this.afterJobInterview(sessionId, session.modeUsed !== 'VOICE');
    return { success: true };
  }

  /** No-op for interviews that are not tied to a job. */
  private async afterJobInterview(sessionId: string, buildReport: boolean) {
    try {
      const s = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId }, select: { interview: { select: { jobId: true } } } });
      if (!s?.interview.jobId) return;
      await this.scorecards.onCompleted(sessionId);
      if (buildReport) {
        // generateReport ends by generating the scorecard. If the report fails, still try the scorecard on its own.
        await this.generateReport(sessionId).catch(async (e) => {
          this.logger.warn(`Job report failed: ${(e as Error).message}`);
          await this.scorecards.generate(sessionId).catch((err) => this.logger.warn(`Scorecard failed: ${(err as Error).message}`));
        });
      }
    } catch (e) {
      this.logger.warn(`Post-interview step failed: ${(e as Error).message}`);
    }
  }

  async reportViolation(sessionId: string, violation: { type: string; timestamp: number; detail?: string }) {
    const session = await this.prisma.aiInterviewSession.findUnique({ where: { id: sessionId }, select: { antiCheatingLog: true } });
    if (!session) throw new NotFoundException('Session not found');
    const log = Array.isArray(session.antiCheatingLog) ? session.antiCheatingLog : [];
    await this.prisma.aiInterviewSession.update({ where: { id: sessionId }, data: { antiCheatingLog: [...log, violation] as any } });
    return { success: true };
  }

  /* ── AI report (employer) ───────────────────────────────── */

  /** Generates (or regenerates) the summary, themes, sentiment and per-question scores for a finished session. */
  async summarize(userId: string, sessionId: string) {
    const employerId = await this.interviews.employerIdFor(userId);
    return this.generateReport(sessionId, employerId);
  }

  /** Report generation proper. `employerId` scopes the lookup for employer calls; internal callers (voice completion) omit it. */
  private async generateReport(sessionId: string, employerId?: string) {
    const session = await this.prisma.aiInterviewSession.findFirst({
      where: { id: sessionId, ...(employerId ? { interview: { employerId } } : {}) },
      include: {
        interview: { include: { questions: { orderBy: { order: 'asc' } } } },
        messages: { orderBy: { timestamp: 'asc' } },
      },
    });
    if (!session) throw new NotFoundException('Session not found');

    const { interview } = session;
    const text = session.messages
      .filter((m) => m.contentType === 'TEXT' && m.role !== 'SYSTEM')
      .map((m) => ({ role: m.role.toLowerCase(), content: m.content }));
    const code = session.messages
      .filter((m) => m.contentType === 'CODE' && m.whiteboardData)
      .map((m) => ({
        label: ((m.whiteboardData as any)?.label as string) || 'Untitled Snippet',
        code: ((m.whiteboardData as any)?.code as string) || '',
        language: ((m.whiteboardData as any)?.language as string) || 'plaintext',
      }))
      .filter((c) => c.code.trim());

    let provider: LLMProvider;
    try {
      assertLlmConfigured();
      provider = getProvider(REPORT_MODEL);
    } catch (e) {
      throw new ServiceUnavailableException((e as Error).message);
    }

    const prompt = buildSummaryPrompt(
      interview.title,
      text,
      interview.objective,
      interview.assessmentCriteria as any,
      interview.questions,
      interview.language,
      null,
      code.length ? code : null,
    );
    const res = await withLlmContext({ employerId: interview.employerId, sessionId, purpose: 'interview_report' }, () =>
      callLlm(() => provider.generateResponse({ messages: prompt, temperature: 0.3, maxTokens: 8192, model: REPORT_MODEL })),
    );
    const parsed = extractJson<Record<string, any>>(res.content);

    const insights: Record<string, unknown> = { keyInsights: parsed.keyInsights ?? [] };
    for (const k of ['criteriaEvaluations', 'questionEvaluations', 'researchFindings', 'toneAnalysis']) {
      if (parsed[k]) insights[k] = parsed[k];
    }
    await this.prisma.aiInterviewSession.update({
      where: { id: sessionId },
      data: {
        summary: String(parsed.summary ?? ''),
        themes: Array.isArray(parsed.themes) ? parsed.themes : [],
        sentiment: parsed.sentiment ?? undefined,
        insights: insights as any,
      },
    });
    this.logger.log(`Summarised session ${sessionId}`);
    if (interview.jobId) void this.scorecards.generate(sessionId).catch((e) => this.logger.warn(`Scorecard failed: ${(e as Error).message}`));
    return parsed;
  }

  /* ── Voice interviews ───────────────────────────────────── */

  /**
   * Persists voice-interview progress from the browser: transcript turns, current question, heartbeats,
   * and completion (which also kicks off the AI report in the background so the candidate is not kept waiting).
   */
  async voiceSave(body: {
    sessionId: string;
    messages?: { role: 'user' | 'assistant'; content: string; source?: string; questionId?: string }[];
    complete?: boolean;
    currentQuestionIndex?: number;
  }): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
    if (!body.sessionId) return { status: 400, body: { error: 'Missing sessionId' } };
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: body.sessionId },
      include: { interview: { include: { questions: { orderBy: { order: 'asc' } } } } },
    });
    if (!session) return { status: 404, body: { error: 'Session not found' } };

    // A candidate may not keep talking long after the interview's time limit (a short grace period covers wrap-up).
    const limit = session.interview.timeLimitMinutes;
    if (limit && !body.complete && session.status === 'IN_PROGRESS' && Date.now() - +session.startedAt > (limit * 60 + 120) * 1000) {
      return { status: 403, body: { error: 'TIME_LIMIT_EXCEEDED' } };
    }

    try {
      const turns = (body.messages ?? []).filter((m) => m?.content?.trim());
      if (turns.length) {
        await this.prisma.aiInterviewMessage.createMany({
          data: turns.map((m) => ({
            sessionId: body.sessionId,
            role: m.role === 'user' ? ('USER' as const) : ('ASSISTANT' as const),
            content: m.content,
            contentType: 'TEXT' as const,
            questionId: m.questionId ?? null,
            wordCount: m.content.split(/\s+/).length,
            transcription: m.source === 'chat' ? 'chat' : null,
          })),
        });
      }

      if (body.complete) {
        if (session.status !== 'COMPLETED') {
          await this.complete(body.sessionId);
          // Fire and forget: the candidate should not wait for the report.
          void this.generateReport(body.sessionId).catch((e) => this.logger.warn(`Background report failed: ${(e as Error).message}`));
        }
      } else {
        const question = typeof body.currentQuestionIndex === 'number' ? session.interview.questions[body.currentQuestionIndex] : undefined;
        await this.prisma.aiInterviewSession.update({
          where: { id: body.sessionId },
          data: { lastActivityAt: new Date(), ...(question ? { currentQuestionId: question.id } : {}) },
        });
      }
      return { status: 200, body: { ok: true } };
    } catch (e) {
      this.logger.error(`Voice save failed: ${(e as Error).message}`);
      return { status: 500, body: { error: 'Failed to save voice data' } };
    }
  }
}
