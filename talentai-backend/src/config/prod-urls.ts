// Production URL mapping checks. The public-facing URLs must be set explicitly, must be https (session cookies are Secure in
// production) and must not point at this machine. Pure function so it is unit-tested; main.ts refuses to start on any problem.

export const PROD_URL_SETTINGS = ['FRONTEND_URL', 'CORS_ORIGINS', 'AUTH_URL'] as const;

const LOCAL = /(^|[/@.])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[?::1\]?)(:\d+)?([/?#]|$)/i;

export function findProdUrlProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  for (const key of PROD_URL_SETTINGS) {
    const raw = env[key]?.trim();
    if (!raw) { problems.push(`${key} is not set`); continue; }
    // CORS_ORIGINS may list several origins.
    for (const value of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (LOCAL.test(value)) problems.push(`${key} points at this machine (${value})`);
      else if (!/^https:\/\//i.test(value)) problems.push(`${key} must start with https:// (${value})`);
    }
  }
  return problems;
}
