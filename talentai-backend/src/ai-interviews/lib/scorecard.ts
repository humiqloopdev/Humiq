// Pure helpers for the AI hiring scorecard (job interviews). The model supplies per-dimension scores; the overall score
// and the recommendation are always computed here so they stay consistent and explainable.

export const SCORE_DIMENSIONS = ['technical', 'communication', 'problemSolving', 'analytical', 'domain'] as const;
export type ScoreDimension = (typeof SCORE_DIMENSIONS)[number];

export type Recommendation = 'STRONGLY_RECOMMENDED' | 'RECOMMENDED' | 'FURTHER_EVALUATION' | 'NOT_RECOMMENDED';

export interface Scorecard {
  scores: Record<ScoreDimension, number | null> & { overall: number | null };
  strengths: string[];
  weaknesses: string[];
  improvements: string[];
  summary: string;
  recommendation: Recommendation | null;
  /** Always "AI": this is an automated evaluation, not a verified hiring decision. */
  generatedBy: 'AI';
  /** True when the model could not be used and only the existing interview report scores were available. */
  partial?: boolean;
}

/** Clamps to 0-100 and rounds; anything that is not a finite number becomes null. */
export function cleanScore(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(100, Math.max(0, n)));
}

export function overallFrom(scores: Partial<Record<ScoreDimension, number | null>>): number | null {
  const vals = SCORE_DIMENSIONS.map((d) => scores[d]).filter((v): v is number => typeof v === 'number');
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}

export function recommendationFor(overall: number | null): Recommendation | null {
  if (overall == null) return null;
  if (overall >= 80) return 'STRONGLY_RECOMMENDED';
  if (overall >= 65) return 'RECOMMENDED';
  if (overall >= 50) return 'FURTHER_EVALUATION';
  return 'NOT_RECOMMENDED';
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 8) : []);

/** Builds a Scorecard from the model's JSON. */
export function buildScorecard(parsed: Record<string, any>): Scorecard {
  const s = (parsed.scores ?? parsed) as Record<string, unknown>;
  const dims = Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d, cleanScore(s[d])])) as Record<ScoreDimension, number | null>;
  const overall = overallFrom(dims);
  return {
    scores: { ...dims, overall },
    strengths: list(parsed.strengths),
    weaknesses: list(parsed.weaknesses),
    improvements: list(parsed.improvements),
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
    recommendation: recommendationFor(overall),
    generatedBy: 'AI',
  };
}

/** Fallback when the model call fails but the interview report already has 1-10 scores. */
export function partialScorecard(reportScore10: number | null, summary: string | null): Scorecard {
  const overall = reportScore10 == null ? null : cleanScore(reportScore10 * 10);
  return {
    scores: { technical: null, communication: null, problemSolving: null, analytical: null, domain: null, overall },
    strengths: [], weaknesses: [], improvements: [],
    summary: summary ?? '',
    recommendation: recommendationFor(overall),
    generatedBy: 'AI',
    partial: true,
  };
}

export type InterviewState = 'NOT_STARTED' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'INTERRUPTED';

/** Minutes without activity after which an unfinished session counts as interrupted. */
export const STALE_MINUTES = 30;

export function interviewState(session: { status: string; lastActivityAt: Date | string } | null | undefined, now = Date.now()): InterviewState {
  if (!session) return 'NOT_STARTED';
  if (session.status === 'COMPLETED') return 'COMPLETED';
  if (session.status === 'ABANDONED') return 'INTERRUPTED';
  return now - +new Date(session.lastActivityAt) > STALE_MINUTES * 60_000 ? 'INTERRUPTED' : 'IN_PROGRESS';
}
