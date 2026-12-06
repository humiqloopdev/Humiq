// Turns raw per-call usage rows into the numbers the LLM Settings page shows. Pure, so it is unit-tested.

export interface UsageRow { employerId: string | null; purpose: string; model: string; totalTokens: number; promptTokens: number; completionTokens: number; createdAt: Date }
export interface EmployerInfo { id: string; companyName: string | null; email: string | null }

export const DEFAULT_MONTHLY_BUDGET = 1_000_000;

/** [start, end) of the UTC month containing `ref`. */
export function monthRange(ref = new Date()) {
  const start = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
  const end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 1));
  return { start, end };
}

export function buildUsageReport(rows: UsageRow[], employers: EmployerInfo[], budget: number) {
  const total = rows.reduce((n, r) => n + r.totalTokens, 0);

  const purposes = new Map<string, { tokens: number; calls: number }>();
  const days = new Map<string, number>();
  const perEmployer = new Map<string, { tokens: number; promptTokens: number; completionTokens: number; calls: number; lastUsedAt: Date }>();

  for (const r of rows) {
    const p = purposes.get(r.purpose) ?? { tokens: 0, calls: 0 };
    p.tokens += r.totalTokens; p.calls += 1; purposes.set(r.purpose, p);

    const d = r.createdAt.toISOString().slice(0, 10);
    days.set(d, (days.get(d) ?? 0) + r.totalTokens);

    const key = r.employerId ?? '';
    const e = perEmployer.get(key) ?? { tokens: 0, promptTokens: 0, completionTokens: 0, calls: 0, lastUsedAt: r.createdAt };
    e.tokens += r.totalTokens; e.promptTokens += r.promptTokens; e.completionTokens += r.completionTokens; e.calls += 1;
    if (r.createdAt > e.lastUsedAt) e.lastUsedAt = r.createdAt;
    perEmployer.set(key, e);
  }

  const info = new Map(employers.map((e) => [e.id, e]));
  const byEmployer = [...perEmployer.entries()]
    .map(([id, v]) => {
      const emp = id ? info.get(id) : undefined;
      return {
        employerId: id || null,
        company: id ? emp?.companyName?.trim() || emp?.email || 'Unnamed employer' : 'Platform (not tied to an employer)',
        email: emp?.email ?? null,
        tokens: v.tokens, promptTokens: v.promptTokens, completionTokens: v.completionTokens, calls: v.calls,
        percentOfTotal: total ? Math.round((v.tokens / total) * 1000) / 10 : 0,
        lastUsedAt: v.lastUsedAt.toISOString(),
      };
    })
    .sort((a, b) => b.tokens - a.tokens);

  return {
    usedThisMonth: total,
    calls: rows.length,
    budget,
    percentUsed: budget > 0 ? Math.round((total / budget) * 1000) / 10 : 0,
    byPurpose: [...purposes.entries()].map(([purpose, v]) => ({ purpose, ...v })).sort((a, b) => b.tokens - a.tokens),
    byDay: [...days.entries()].map(([day, tokens]) => ({ day, tokens })).sort((a, b) => a.day.localeCompare(b.day)),
    byEmployer,
  };
}
