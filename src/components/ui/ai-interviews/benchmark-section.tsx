// Benchmark: how this candidate compares with other candidates, on the core interview and (when enabled) the
// prompt-engineering block. A radar chart for the core criteria and a single 0-100 scale for each section score.
// Only averages are shown, and an average appears only when enough other candidates back it (see the server's minimums).
import { useState } from 'react';
import { Alert, Card } from '@/components/ui/common';
import { useSessionBenchmark } from '@/api/aiInterviews/useAiInterviews';
import type { Benchmark, BenchmarkCriterion, BenchmarkScore } from '@/api/aiInterviews/aiInterviewsApi';
import { cn } from '@/lib/utils';

const COLORS = { candidate: '#1E9BF0', company: '#F9BC15', platform: '#6B3A6E' } as const;
const NAMES = { candidate: 'Candidate score', company: 'Company average', platform: 'Platform average' } as const;
type Series = keyof typeof COLORS;

const glow = (c: string) => ({ filter: `drop-shadow(0 0 5px ${c}99)` });
const fmtPct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

/** Splits a long criterion name over up to two lines for the chart labels. */
export function wrapLabel(text: string, max = 16): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) return [lines[0], `${lines.slice(1).join(' ').slice(0, max - 1)}…`];
  return lines;
}

function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm" aria-label="Chart legend">
      {series.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5 font-medium" style={{ color: COLORS[s] }}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[s] }} aria-hidden />{NAMES[s]}
        </li>
      ))}
    </ul>
  );
}

/** Five (or more) axes, rings every 25%, one polygon per series. Needs at least three criteria. */
export function RadarChart({ criteria }: { criteria: BenchmarkCriterion[] }) {
  const n = criteria.length;
  const cx = 250, cy = 205, R = 118;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * R * (v / 100), cy + Math.sin(ang(i)) * R * (v / 100)] as const;
  const ring = (v: number) => criteria.map((_, i) => pt(i, v).join(',')).join(' ');

  // A series is drawn only when every axis has a value, so a partly empty polygon never misleads.
  const complete = (k: 'company' | 'platform') => criteria.every((c) => c[k] !== null);
  const drawn: Series[] = ['candidate', ...(complete('company') ? (['company'] as const) : []), ...(complete('platform') ? (['platform'] as const) : [])];
  const value = (c: BenchmarkCriterion, s: Series) => (s === 'candidate' ? c.candidate : (c[s] as number));

  return (
    <div>
      <svg viewBox="10 28 480 364" className="mx-auto h-auto w-full max-w-[520px]" role="img"
        aria-label={`Radar chart comparing the candidate with averages across ${n} criteria`} data-testid="benchmark-radar">
        {[25, 50, 75, 100].map((v) => <polygon key={v} points={ring(v)} fill="none" stroke="#E5E7EB" strokeWidth={1} />)}
        {criteria.map((_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#E5E7EB" strokeWidth={1} />; })}

        {[...drawn].reverse().map((s) => (
          <g key={s} data-series={s} style={glow(COLORS[s])}>
            <polygon points={criteria.map((c, i) => pt(i, value(c, s)).join(',')).join(' ')} fill="none" stroke={COLORS[s]} strokeWidth={3.5} strokeLinejoin="round" />
            {criteria.map((c, i) => { const [x, y] = pt(i, value(c, s)); return <circle key={i} cx={x} cy={y} r={5} fill={COLORS[s]}><title>{`${c.name}: ${NAMES[s]} ${fmtPct(value(c, s))}`}</title></circle>; })}
          </g>
        ))}

        {criteria.map((c, i) => {
          const a = ang(i);
          const [x, y] = [cx + Math.cos(a) * (R + 26), cy + Math.sin(a) * (R + 26)];
          const anchor = Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';
          const lines = wrapLabel(c.name);
          const dy = Math.sin(a) < -0.5 ? -(lines.length - 1) * 18 : 0;
          return (
            <text key={i} x={x} y={y + dy + 5} textAnchor={anchor} fontSize={15} fill="#374151" fontFamily="'DM Sans', sans-serif">
              {lines.map((l, k) => <tspan key={k} x={x} dy={k === 0 ? 0 : 18}>{l}</tspan>)}
            </text>
          );
        })}
      </svg>
      <Legend series={drawn} />
      {/* The same numbers as text, for screen readers */}
      <table className="sr-only" aria-label="Benchmark by criterion">
        <thead><tr><th>Criterion</th><th>Candidate</th><th>Company average</th><th>Platform average</th></tr></thead>
        <tbody>{criteria.map((c) => <tr key={c.name}><td>{c.name}</td><td>{fmtPct(c.candidate)}</td><td>{c.company === null ? 'not available' : fmtPct(c.company)}</td><td>{c.platform === null ? 'not available' : fmtPct(c.platform)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/** One skill on a 0-100 line, with each average hanging from a labelled box. */
export function ScoreScale({ label, score, thresholds }: { label: string; score: BenchmarkScore; thresholds: { company: number; platform: number } }) {
  const x0 = 60, x1 = 560;
  const X = (v: number) => x0 + ((x1 - x0) * v) / 100;
  const markers = (['candidate', 'company', 'platform'] as const)
    .map((k) => ({ k, v: score[k] }))
    .filter((m): m is { k: Series; v: number } => m.v !== null && m.v !== undefined);
  // Boxes are staggered in height so they cannot overlap when two scores are close.
  const top: Record<Series, number> = { company: 4, platform: 42, candidate: 80 };
  const missing = (['company', 'platform'] as const).filter((k) => score[k] === null);

  return (
    <div data-testid={`scale-${label}`}>
      <svg viewBox="0 0 770 190" className="mx-auto h-auto w-full max-w-[770px]" role="img"
        aria-label={`${label}: ${markers.map((m) => `${NAMES[m.k]} ${fmtPct(m.v)}`).join(', ')}`}>
        <line x1={x0} y1={150} x2={x1} y2={150} stroke="#CFCFCF" strokeWidth={3} strokeLinecap="round" />
        <circle cx={x0} cy={150} r={4} fill="#CFCFCF" /><circle cx={x1} cy={150} r={4} fill="#CFCFCF" />
        <text x={x0 - 4} y={176} fontSize={15} fill="#C4C4C4" fontFamily="'DM Sans', sans-serif">0</text>
        <text x={x1 - 18} y={176} fontSize={15} fill="#C4C4C4" fontFamily="'DM Sans', sans-serif">100</text>
        <text x={x1 + 22} y={wrapLabel(label, 12).length > 1 ? 148 : 156} fontSize={17} fontWeight={700} fill="#1F2937" fontFamily="'DM Sans', sans-serif">
          {wrapLabel(label, 12).map((l, i) => <tspan key={i} x={x1 + 22} dy={i === 0 ? 0 : 20}>{l}</tspan>)}
        </text>

        {/* Dashed lines first, then the boxes, so a box always sits on top of any line that passes behind it. */}
        {markers.map(({ k, v }) => (
          <g key={`line-${k}`}>
            <line x1={X(v)} y1={top[k] + 34} x2={X(v)} y2={150} stroke={COLORS[k]} strokeWidth={2.5} strokeDasharray="5 4" style={glow(COLORS[k])} />
            <circle cx={X(v)} cy={150} r={5} fill={COLORS[k]} />
          </g>
        ))}
        {markers.map(({ k, v }) => {
          const text = `${NAMES[k]}: ${fmtPct(v)}`;
          const w = text.length * 8.6 + 24;
          const bx = Math.min(Math.max(X(v) - w / 2, 4), 676 - w);
          return (
            <g key={k} data-marker={k}>
              <rect x={bx} y={top[k]} width={w} height={34} rx={5} fill="#fff" stroke="#374151" strokeWidth={1} />
              <text x={bx + w / 2} y={top[k] + 22} textAnchor="middle" fontSize={15} fontWeight={600} fill="#1F2937" fontFamily="'DM Sans', sans-serif">{text}</text>
            </g>
          );
        })}
      </svg>
      {missing.length > 0 && (
        <p className="mt-1 text-center text-xs text-gray-400">
          {missing.includes('company') && `Company average appears once at least ${thresholds.company} other candidates have been scored. `}
          {missing.includes('platform') && `Platform average appears once at least ${thresholds.platform} candidates from other employers have been scored.`}
        </p>
      )}
    </div>
  );
}

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-100 p-4 sm:p-5">
      <h3 className="text-lg font-bold text-gray-900">{title}</h3>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
      <div className="mt-3">{children}</div>
    </div>
  );
}

export function BenchmarkView({ data }: { data: Benchmark }) {
  const [skill, setSkill] = useState(0);
  const criteria = data.core.criteria;
  const sel = criteria[Math.min(skill, criteria.length - 1)];
  const noScores = data.core.overall.candidate === null && (!data.promptEngineering || data.promptEngineering.candidate === null) && criteria.length === 0;

  if (!data.hasReport || noScores) {
    return <Alert v="info">The benchmark appears after the AI report is generated, because it compares the scores in that report.</Alert>;
  }
  return (
    <div className="space-y-5">
      {data.core.overall.candidate !== null && (
        <Panel title="Core interview" sub="Overall score across the regular interview questions">
          {criteria.length >= 3 && <RadarChart criteria={criteria} />}
          <ScoreScale label="Core interview" score={data.core.overall} thresholds={data.thresholds} />
          {criteria.length > 0 && criteria.length < 3 && <p className="mt-2 text-xs text-gray-500">A radar chart needs at least three criteria. This interview has {criteria.length}.</p>}
        </Panel>
      )}

      {data.promptEngineering && (
        <Panel title="Prompt Engineering" sub="Score on the prompt-engineering questions at the start of the interview">
          {data.promptEngineering.candidate === null
            ? <p className="text-sm text-gray-500">No prompt-engineering answers were scored for this session.</p>
            : <ScoreScale label="Prompt Engineering" score={data.promptEngineering} thresholds={data.thresholds} />}
        </Panel>
      )}

      {criteria.length > 0 && (
        <Panel title="By criterion" sub="Pick a criterion to see it on its own line">
          <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Criteria">
            {criteria.map((c, i) => (
              <button key={c.name} type="button" role="tab" aria-selected={i === skill} onClick={() => setSkill(i)}
                className={cn('rounded-full border px-3 py-1 text-xs font-semibold', i === skill ? 'border-green bg-green-xlt text-green-dk' : 'border-gray-200 text-gray-600 hover:bg-gray-50')}>{c.name}</button>
            ))}
          </div>
          {sel && <ScoreScale label={sel.name} score={sel} thresholds={data.thresholds} />}
        </Panel>
      )}
      <p className="text-[11px] text-gray-400">
        Averages come from other candidates already scored in this workspace (company) and, anonymised, across other employers (platform). There is no external industry data.
        An average is shown only when enough candidates back it, so one person's result is never exposed.
      </p>
    </div>
  );
}

export function BenchmarkSection({ sessionId }: { sessionId: string }) {
  const q = useSessionBenchmark(sessionId);
  if (q.isLoading) return <Card><div className="h-6 w-40 animate-pulse rounded bg-gray-100" aria-busy="true" aria-label="Loading benchmark" /></Card>;
  if (q.error || !q.data) return null; // the report page works without it
  return (
    <Card className="break-inside-avoid">
      <h2 className="mb-4 text-xl font-display font-bold text-navy">Benchmark</h2>
      <BenchmarkView data={q.data} />
    </Card>
  );
}
