import { interviewState, type InterviewState } from '../ai-interviews/lib/scorecard';

// Pure helpers for the candidate tabs, analytics and impression rules (unit-tested).

export const TABS = ['all', 'applied', 'interview_pending', 'interview_in_progress', 'interview_completed', 'shortlisted', 'rejected'] as const;
export type Tab = (typeof TABS)[number];

const DECIDED = new Set(['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED', 'HIRED']);
const CLOSED = new Set(['REJECTED', 'WITHDRAWN']);

export interface TabInput {
  status: string;
  interview: InterviewState;
}

export function matchesTab(tab: Tab, a: TabInput): boolean {
  switch (tab) {
    case 'all': return true;
    case 'applied': return a.status === 'APPLIED' || a.status === 'IN_REVIEW';
    case 'interview_pending': return !DECIDED.has(a.status) && !CLOSED.has(a.status) && (a.interview === 'NOT_STARTED' || a.interview === 'SCHEDULED' || a.interview === 'INTERRUPTED');
    case 'interview_in_progress': return a.interview === 'IN_PROGRESS';
    case 'interview_completed': return a.interview === 'COMPLETED';
    case 'shortlisted': return DECIDED.has(a.status);
    case 'rejected': return a.status === 'REJECTED';
  }
}

export function tabCounts(items: TabInput[]): Record<Tab, number> {
  return Object.fromEntries(TABS.map((t) => [t, items.filter((i) => matchesTab(t, i)).length])) as Record<Tab, number>;
}

export function parseTab(v: unknown): Tab {
  return (TABS as readonly string[]).includes(v as string) ? (v as Tab) : 'all';
}

/** Ten-point buckets from the overall AI score: 0-20, 20-40, ... 80-100 (100 falls in the top bucket). */
export function scoreDistribution(scores: number[]): { range: string; count: number }[] {
  const buckets = ['0-20', '20-40', '40-60', '60-80', '80-100'].map((range) => ({ range, count: 0 }));
  for (const s of scores) {
    if (!Number.isFinite(s)) continue;
    buckets[Math.min(4, Math.max(0, Math.floor(s / 20)))].count++;
  }
  return buckets;
}

export function pctOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

export interface FunnelStage {
  key: string;
  label: string;
  count: number;
  /** Share of the previous stage; the first stage is 100. */
  conversion: number;
  /** Share of the first stage. */
  ofTotal: number;
}

/** Impressions -> Applications -> Interviews started -> Interviews completed -> Shortlisted, with conversion at each step. */
export function buildFunnel(c: { impressions: number; applications: number; started: number; completed: number; shortlisted: number }): FunnelStage[] {
  const stages = [
    { key: 'impressions', label: 'Job Impressions', count: c.impressions },
    { key: 'applications', label: 'Applications', count: c.applications },
    { key: 'started', label: 'AI Interviews Started', count: c.started },
    { key: 'completed', label: 'AI Interviews Completed', count: c.completed },
    { key: 'shortlisted', label: 'Shortlisted', count: c.shortlisted },
  ];
  return stages.map((s, i) => ({
    ...s,
    conversion: i === 0 ? 100 : pctOf(s.count, stages[i - 1].count),
    ofTotal: pctOf(s.count, stages[0].count),
  }));
}

export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** One entry per day for the last `days` days (oldest first), zero filled. */
export function dailySeries(dates: Date[], days: number, now = new Date()): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const d of dates) counts.set(dayKey(d), (counts.get(dayKey(d)) ?? 0) + 1);
  const out: { date: string; count: number }[] = [];
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(new Date(+end - i * 86_400_000));
    out.push({ date: key, count: counts.get(key) ?? 0 });
  }
  return out;
}

/** Sum of the last N days of a daily series. */
export const lastDays = (series: { count: number }[], n: number) => series.slice(-n).reduce((s, x) => s + x.count, 0);

// ── Impression rules ──────────────────────────────────────────────────────────

/** Repeated views by the same visitor inside this window are one view (a refresh is not a new impression). */
export const IMPRESSION_WINDOW_MINUTES = 30;

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|headless|lighthouse|curl|wget|python-requests|axios|node-fetch|go-http|java\/|monitor|facebookexternalhit|embedly|whatsapp|telegram/i;

export function isBotUserAgent(ua: string | undefined | null): boolean {
  if (!ua || !ua.trim()) return true;
  return BOT_PATTERN.test(ua);
}

/** Decides what a new view means given the visitor's previous views of the same job. */
export function classifyImpression(previous: { createdAt: Date }[], now = new Date()): { count: boolean; unique: boolean } {
  if (!previous.length) return { count: true, unique: true };
  const newest = Math.max(...previous.map((p) => +p.createdAt));
  const recent = +now - newest < IMPRESSION_WINDOW_MINUTES * 60_000;
  return { count: !recent, unique: false };
}

export { interviewState };
