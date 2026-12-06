// Framework-free hooks between the Gemini provider and the rest of the app, so the provider stays plain code:
//  - which API key to use right now (an admin-saved key, else the server environment),
//  - where to report token usage, and which employer / purpose a call belongs to.
import { AsyncLocalStorage } from 'node:async_hooks';

export interface LlmCallContext {
  /** The employer the call is made for. Null or missing for platform-level calls (for example resume parsing). */
  employerId?: string | null;
  sessionId?: string | null;
  /** Why the call is made, e.g. "interview_chat", "interview_report", "interview_generate". */
  purpose?: string;
}

export interface LlmUsageRecord extends LlmCallContext {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

const als = new AsyncLocalStorage<LlmCallContext>();

/** Runs `fn` so every Gemini call inside it is attributed to this context. */
export function withLlmContext<T>(ctx: LlmCallContext, fn: () => T): T {
  return als.run({ ...(als.getStore() ?? {}), ...ctx }, fn);
}

let keyResolver: () => string | undefined = () => undefined;
let usageSink: (record: LlmUsageRecord) => void = () => undefined;

/** Installed by the app at start-up; returns the saved key or undefined. */
export function setApiKeyResolver(fn: () => string | undefined) { keyResolver = fn; }
export function setUsageSink(fn: (record: LlmUsageRecord) => void) { usageSink = fn; }

/** The key to use for the next call. Read per call, so a key saved by an admin takes effect immediately. */
export function currentApiKey(): string | undefined {
  return keyResolver()?.trim() || process.env.GEMINI_API_KEY?.trim() || undefined;
}

export function recordUsage(model: string, usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number }, defaultPurpose?: string) {
  if (!usage) return;
  const promptTokens = usage.promptTokens ?? 0;
  const completionTokens = usage.completionTokens ?? 0;
  const totalTokens = usage.totalTokens ?? promptTokens + completionTokens;
  if (totalTokens <= 0) return;
  try {
    const ctx = als.getStore() ?? {};
    usageSink({ ...ctx, purpose: ctx.purpose ?? defaultPurpose, model, promptTokens, completionTokens, totalTokens });
  } catch { /* usage tracking must never break a call */ }
}
