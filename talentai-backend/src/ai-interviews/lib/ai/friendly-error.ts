/** Maps raw provider errors (often a JSON blob) to a short message the user can act on. */
export function friendlyAiError(e: unknown): string {
  const raw = (e as Error)?.message || '';
  if (/\b(503|UNAVAILABLE)\b|high demand/i.test(raw)) {
    return 'The AI service is busy right now. Please wait a minute and try again.';
  }
  if (/\b429\b|quota|rate.?limit|RESOURCE_EXHAUSTED/i.test(raw)) {
    return 'The AI service rate limit was reached. Please wait a moment and try again.';
  }
  if (/api.?key|not configured|\b(401|403)\b/i.test(raw)) {
    return 'The AI provider is not configured correctly. Please check the API key in the backend settings.';
  }
  return raw || 'Failed to generate interview';
}
