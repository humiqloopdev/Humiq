import { type LLMProvider } from "./types";
import { GeminiProvider } from "./providers/gemini";
import { currentApiKey } from "./runtime";

// Gemini is the only LLM provider.
const gemini = new GeminiProvider();
const providers = new Map<string, LLMProvider>([[gemini.id, gemini]]);

/** Resolve the provider for a given model name or provider id (always Gemini). */
export function getProvider(_idOrModel?: string | null): LLMProvider {
  return gemini;
}

export function listProviders(): LLMProvider[] {
  return Array.from(providers.values());
}

/** Model used for post-interview report generation. */
export const REPORT_MODEL = "gemini-3.5-flash-lite";

/** Model used for interview question generation and refinement. */
export const GENERATOR_MODEL = "gemini-3.5-flash-lite";

/** Throws a clear error when no Gemini key is configured (otherwise the call fails with an opaque auth error). */
export function assertLlmConfigured(): void {
  if (!currentApiKey()) {
    throw new Error("No Gemini API key is configured. An admin can add one under LLM Settings (or set GEMINI_API_KEY on the server).");
  }
}
