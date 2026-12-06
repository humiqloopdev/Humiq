// Benchmark: how a candidate's score on each assessment criterion compares with other candidates' scores.
// Pure, so it is unit-tested. Scores are 0-10 in the reports; the benchmark reports percentages (0-100).

export interface CriterionScore { name: string; score: number }
/** One scored criterion from some other session, with the employer it belongs to. */
export interface PeerScore { employerId: string; name: string; score: number }

/** Smallest group we are willing to show an average for, so one person's score is never exposed as "the average". */
export const MIN_COMPANY_SAMPLE = 3;
export const MIN_PLATFORM_SAMPLE = 5;
export const MIN_PLATFORM_EMPLOYERS = 3;

export const normalizeName = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const pct = (score: number) => Math.round(Math.min(10, Math.max(0, score)) * 100) / 10;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Reads criterion scores out of a session's insights. Skips entries with no usable name or score. */
export function criteriaFromInsights(insights: unknown): CriterionScore[] {
  const list = (insights as { criteriaEvaluations?: unknown } | null)?.criteriaEvaluations;
  if (!Array.isArray(list)) return [];
  const out: CriterionScore[] = [];
  for (const e of list) {
    const name = String(e?.name ?? e?.criterion ?? '').trim();
    const score = typeof e?.score === 'number' ? e.score : Number(e?.score);
    if (name && Number.isFinite(score)) out.push({ name, score });
  }
  return out;
}

export function buildBenchmark(input: { employerId: string; candidate: CriterionScore[]; peers: PeerScore[] }) {
  const { employerId, candidate, peers } = input;

  // Group peers by criterion name once.
  const byName = new Map<string, PeerScore[]>();
  for (const p of peers) {
    const key = normalizeName(p.name);
    const list = byName.get(key);
    if (list) list.push(p); else byName.set(key, [p]);
  }

  const criteria = candidate.map((c) => {
    const same = byName.get(normalizeName(c.name)) ?? [];
    const own = same.filter((p) => p.employerId === employerId);
    const others = same.filter((p) => p.employerId !== employerId);
    const company = own.length >= MIN_COMPANY_SAMPLE ? pct(mean(own.map((p) => p.score))) : null;
    const platformEnough = others.length >= MIN_PLATFORM_SAMPLE && new Set(others.map((p) => p.employerId)).size >= MIN_PLATFORM_EMPLOYERS;
    const platform = platformEnough ? pct(mean(others.map((p) => p.score))) : null;
    return {
      name: c.name,
      candidate: pct(c.score),
      company, companySample: own.length,
      platform, platformSample: others.length,
    };
  });

  const avg = (key: 'candidate' | 'company' | 'platform') => {
    const xs = criteria.map((c) => c[key]).filter((v): v is number => v !== null);
    return xs.length === criteria.length && xs.length > 0 ? Math.round(mean(xs) * 10) / 10 : null;
  };

  return {
    criteria,
    overall: { candidate: avg('candidate'), company: avg('company'), platform: avg('platform') },
    thresholds: { company: MIN_COMPANY_SAMPLE, platform: MIN_PLATFORM_SAMPLE },
  };
}

/* ── Sections: the core interview and the prompt-engineering block are scored and benchmarked separately ── */

export type Section = 'CORE' | 'PROMPT_ENGINEERING';
export interface QuestionInfo { order: number; text: string; section: string }
export interface SectionScores { CORE: number | null; PROMPT_ENGINEERING: number | null }

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Average 0-10 score of each section, from the session's per-question evaluations. An evaluation is matched to its question
 * by the question text; when no text matches and the counts are equal, by position.
 */
export function sectionScoresFrom(questions: QuestionInfo[], insights: unknown): SectionScores {
  const evals = (insights as { questionEvaluations?: unknown } | null)?.questionEvaluations;
  const out: SectionScores = { CORE: null, PROMPT_ENGINEERING: null };
  if (!Array.isArray(evals) || !questions.length) return out;
  const qs = [...questions].sort((a, b) => a.order - b.order);
  const sums: Record<Section, number[]> = { CORE: [], PROMPT_ENGINEERING: [] };
  const byText = new Map(qs.map((q) => [norm(q.text), q]));
  const sameLength = evals.length === qs.length;

  evals.forEach((e: any, i: number) => {
    const score = typeof e?.score === 'number' ? e.score : Number(e?.score);
    if (!Number.isFinite(score)) return;
    const t = norm(e?.question);
    let q = byText.get(t);
    if (!q && t) q = qs.find((x) => norm(x.text).startsWith(t.slice(0, 40)) || t.startsWith(norm(x.text).slice(0, 40)));
    if (!q && sameLength) q = qs[i];
    if (!q) return;
    sums[q.section === 'PROMPT_ENGINEERING' ? 'PROMPT_ENGINEERING' : 'CORE'].push(score);
  });
  for (const k of ['CORE', 'PROMPT_ENGINEERING'] as Section[]) if (sums[k].length) out[k] = mean(sums[k]);
  return out;
}

export interface SectionPeer { employerId: string; scores: SectionScores }

/** One score on a 0-100 scale with the company and platform averages beside it, using the same minimum group sizes. */
export function buildSectionBenchmark(section: Section, employerId: string, candidate: number | null, peers: SectionPeer[]) {
  const own = peers.filter((p) => p.employerId === employerId && p.scores[section] !== null).map((p) => p.scores[section] as number);
  const others = peers.filter((p) => p.employerId !== employerId && p.scores[section] !== null);
  const platformEnough = others.length >= MIN_PLATFORM_SAMPLE && new Set(others.map((p) => p.employerId)).size >= MIN_PLATFORM_EMPLOYERS;
  return {
    candidate: candidate === null ? null : pct(candidate),
    company: own.length >= MIN_COMPANY_SAMPLE ? pct(mean(own)) : null,
    companySample: own.length,
    platform: platformEnough ? pct(mean(others.map((p) => p.scores[section] as number))) : null,
    platformSample: others.length,
  };
}
