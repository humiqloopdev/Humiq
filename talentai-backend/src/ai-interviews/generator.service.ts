import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import type { Response } from 'express';
import { assertLlmConfigured, getProvider, GENERATOR_MODEL } from './lib/ai/registry';
import { friendlyAiError } from './lib/ai/friendly-error';
import { buildGeneratorPrompt, buildImprovePrompt } from './lib/ai/prompts/generator';
import type { LLMMessage } from './lib/ai/types';
import { withLlmContext } from './lib/ai/runtime';
import { fetchUrlWithReaderFallback } from './lib/url-fetch';

// pdf-parse ships CommonJS without usable ESM typings.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse') as (buffer: Buffer) => Promise<{ text: string }>;

const MAX_TEXT_LENGTH = 15_000;
const MAX_RETRIES = 2;

/** Parses a JSON object out of an LLM reply, repairing a truncated tail where possible. */
function parseJsonSafe(raw: string): unknown {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Failed to parse AI response as JSON');
  try {
    return JSON.parse(match[0]);
  } catch {
    let repaired = match[0].replace(/,\s*$/, '');
    const openBrackets = (repaired.match(/\[/g) || []).length - (repaired.match(/\]/g) || []).length;
    const openBraces = (repaired.match(/\{/g) || []).length - (repaired.match(/\}/g) || []).length;
    for (let i = 0; i < openBrackets; i++) repaired += ']';
    for (let i = 0; i < openBraces; i++) repaired += '}';
    return JSON.parse(repaired);
  }
}

function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, svg, img, video, audio, iframe, nav, footer, header').remove();
  const main = $('main').text() || $('article').text() || $('[role="main"]').text() || $('body').text();
  return main.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

const CODE_LANGUAGES = new Set(['javascript', 'typescript', 'python', 'java', 'csharp', 'cpp', 'go', 'sql', 'ruby', 'php', 'kotlin', 'swift', 'rust']);
const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', node: 'javascript', nodejs: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python',
  'c#': 'csharp', cs: 'csharp', 'c++': 'cpp', golang: 'go', rb: 'ruby', kt: 'kotlin',
};

/**
 * Makes the model's questions safe to store and edit: CODING questions always carry a valid starter-code object
 * (known language, string code, no options); every other type has none.
 */
function normalizeGenerated(data: unknown): unknown {
  const interview = data as { questions?: Record<string, any>[] } | null;
  if (!interview || !Array.isArray(interview.questions)) return data;
  for (const q of interview.questions) {
    if (q?.type !== 'CODING') {
      if (q && 'starterCode' in q) q.starterCode = null;
      continue;
    }
    const raw = String(q.starterCode?.language ?? '').trim().toLowerCase();
    const language = LANGUAGE_ALIASES[raw] ?? raw;
    q.starterCode = {
      language: CODE_LANGUAGES.has(language) ? language : 'javascript',
      code: typeof q.starterCode?.code === 'string' ? q.starterCode.code : '',
    };
    q.options = null;
  }
  return data;
}

/**
 * Prompt-engineering mode: the first 5 questions must be 3 single-choice (with options) then 2 typed, followed by the
 * regular interview questions. Throws a retryable error when the model did not produce that shape.
 */
function enforcePromptEngineering(data: unknown): void {
  const interview = data as { questions?: Record<string, any>[] } | null;
  const qs = Array.isArray(interview?.questions) ? interview!.questions!.filter((q) => q?.text) : [];
  const isChoice = (q: Record<string, any>) => q?.type === 'SINGLE_CHOICE' && Array.isArray(q.options?.options) && q.options.options.length >= 2;
  const shapeOk = qs.length >= 8 && qs.slice(0, 3).every(isChoice) && qs.slice(3, 5).every((q) => q?.type === 'OPEN_ENDED');
  if (!shapeOk) {
    throw Object.assign(new Error('Expected 3 single-choice + 2 typed prompt-engineering questions followed by the regular interview'), { retryable: true });
  }
  interview!.questions = qs.map((q, i) => ({
    ...q,
    order: i + 1,
    ...(i < 5 ? { starterCode: null } : {}),
    ...(i >= 3 && i < 5 ? { options: null } : {}),
  }));
}

const truncate = (t: string) => (t.length <= MAX_TEXT_LENGTH ? t : `${t.slice(0, MAX_TEXT_LENGTH)}\n\n[...truncated]`);

/**
 * AI interview generator: streams the model's reasoning and draft to the browser as server-sent events,
 * then sends the parsed interview structure. Also extracts text from a job description / resume (PDF or URL).
 */
@Injectable()
export class GeneratorService {
  private readonly logger = new Logger(GeneratorService.name);

  generate(res: Response, employerId: string | null, body: { description?: string; durationMinutes?: number; language?: string; jobDescription?: string; resumeText?: string; promptEngineering?: boolean }) {
    if (!body.description?.trim()) throw new BadRequestException('Description is required');
    const pe = body.promptEngineering === true;
    return this.stream(res, buildGeneratorPrompt(body.description, body.durationMinutes, body.language, body.jobDescription, body.resumeText, pe), pe, employerId, 'interview_generate');
  }

  refine(res: Response, employerId: string | null, body: { interview?: any; feedback?: string; language?: string; jobDescription?: string; resumeText?: string; promptEngineering?: boolean }) {
    if (!body.interview || !body.feedback?.trim()) throw new BadRequestException('Interview and feedback are required');
    const pe = body.promptEngineering === true;
    return this.stream(res, buildImprovePrompt(body.interview, body.feedback, body.language, body.jobDescription, body.resumeText, pe), pe, employerId, 'interview_refine');
  }

  /** Every model call made while streaming is recorded against the employer that asked for it. */
  private stream(res: Response, messages: LLMMessage[], promptEngineering: boolean, employerId: string | null, purpose: string) {
    return withLlmContext({ employerId, purpose }, () => this.runStream(res, messages, promptEngineering));
  }

  private async runStream(res: Response, messages: LLMMessage[], promptEngineering = false) {
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    let closed = false;
    res.on('close', () => { closed = true; });
    const send = (obj: Record<string, unknown>) => { if (!closed) res.write(`data: ${JSON.stringify(obj)}\n\n`); };

    try {
      assertLlmConfigured();
      const provider = getProvider(GENERATOR_MODEL);
      let generated: unknown = null;
      let lastError: unknown;

      for (let attempt = 0; attempt <= MAX_RETRIES && !generated; attempt++) {
        try {
          // Reasoning models wrap their thinking in <think>…</think>; show it separately from the draft.
          let inThink = false;
          let full = '';
          for await (const chunk of provider.streamResponse({ messages, temperature: 0.7, maxTokens: 8192, model: GENERATOR_MODEL })) {
            if (closed) return;
            let rest = chunk;
            while (rest.length) {
              if (inThink) {
                const end = rest.indexOf('</think>');
                if (end >= 0) {
                  if (end > 0 && attempt === 0) send({ type: 'thinking', text: rest.slice(0, end) });
                  inThink = false;
                  rest = rest.slice(end + '</think>'.length);
                } else {
                  if (attempt === 0) send({ type: 'thinking', text: rest });
                  rest = '';
                }
              } else {
                const start = rest.indexOf('<think>');
                if (start >= 0) {
                  const before = rest.slice(0, start);
                  if (before) { full += before; if (attempt === 0) send({ type: 'content', text: before }); }
                  inThink = true;
                  rest = rest.slice(start + '<think>'.length);
                } else {
                  full += rest;
                  if (attempt === 0) send({ type: 'content', text: rest });
                  rest = '';
                }
              }
            }
          }
          try {
            const parsed = parseJsonSafe(full);
            if (promptEngineering) enforcePromptEngineering(parsed); // throws (retryable) before `generated` is set
            generated = parsed;
          } catch (parseError) {
            throw Object.assign(parseError as Error, { retryable: true });
          }
        } catch (e) {
          lastError = e;
          if (!(e as { retryable?: boolean }).retryable) throw e; // provider/network errors are not fixed by retrying
          if (attempt < MAX_RETRIES) {
            this.logger.warn(`Generation attempt ${attempt + 1} failed: ${(e as Error).message}`);
            send({ type: 'status', message: `Output was malformed, retrying (${attempt + 2}/${MAX_RETRIES + 1})…` });
          }
        }
      }

      if (!generated) throw lastError ?? new Error('Failed to parse AI response after retries');
      send({ type: 'done', data: normalizeGenerated(generated) });
    } catch (e) {
      this.logger.error(`Interview generation error: ${(e as Error).message}`);
      send({ type: 'error', message: friendlyAiError(e) });
    } finally {
      res.end();
    }
  }

  /** Text of an uploaded PDF or a web page (job description / resume), capped so it fits in a prompt. */
  async extractText(file: Express.Multer.File | undefined, url: string | undefined): Promise<{ text: string }> {
    if (!file && !url) throw new BadRequestException('Provide either a PDF file or a URL');
    let text: string;

    if (file) {
      text = ((await pdfParse(file.buffer)).text ?? '').trim();
      if (!text) throw new BadRequestException('Could not extract text from the PDF');
    } else {
      const target = url!.trim();
      if (!/^https?:\/\//i.test(target)) throw new BadRequestException('Invalid URL: it must start with http:// or https://');
      const { response } = await fetchUrlWithReaderFallback(target);
      if (!response.ok) throw new BadRequestException(`Failed to fetch URL (HTTP ${response.status})`);
      const type = response.headers.get('content-type') ?? '';
      if (type.includes('application/pdf')) text = ((await pdfParse(Buffer.from(await response.arrayBuffer()))).text ?? '').trim();
      else if (type.includes('text/plain')) text = (await response.text()).trim();
      else text = htmlToText(await response.text());
      if (!text) throw new BadRequestException('Could not extract meaningful text from the URL');
    }
    return { text: truncate(text) };
  }
}
