// src/components/ui/recruitment/charts.tsx
// Recruitment charts (Recharts). Every chart has a text empty state so a page never shows a blank frame.
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { FunnelStage, Scores, Series } from '@/api/recruitment/recruitmentApi';

const GREEN = '#1D9E75';
const NAVY = '#16254a';
const BLUE = '#3b82f6';
const AMBER = '#f59e0b';
const GRID = '#eef0f4';

const shortDate = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Empty({ text }: { text: string }) {
  return <div className="h-full flex items-center justify-center text-sm text-gray-400 text-center px-6">{text}</div>;
}

const hasData = (s: { count: number }[]) => s.some((x) => x.count > 0);

export function ImpressionsLine({ total, unique }: { total: Series[]; unique: Series[] }) {
  if (!hasData(total)) return <div className="h-64"><Empty text="No job views in this period yet." /></div>;
  const data = total.map((t, i) => ({ date: t.date, views: t.count, unique: unique[i]?.count ?? 0 }));
  return (
    <div className="h-64" role="img" aria-label="Line chart of job impressions over time">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(l) => shortDate(String(l))} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="views" name="Total views" stroke={GREEN} strokeWidth={2.5} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="unique" name="Unique visitors" stroke={BLUE} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ApplicationsBars({ data }: { data: Series[] }) {
  if (!hasData(data)) return <div className="h-64"><Empty text="No applications in this period yet." /></div>;
  return (
    <div className="h-64" role="img" aria-label="Bar chart of applications over time">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(l) => shortDate(String(l))} />
          <Bar dataKey="count" name="Applications" fill={NAVY} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal funnel with the count and the step conversion at every stage. */
export function FunnelBars({ stages }: { stages: FunnelStage[] }) {
  const max = Math.max(1, ...stages.map((s) => s.count));
  const shades = [NAVY, '#1f5c7a', BLUE, GREEN, '#15803d'];
  if (stages.every((s) => s.count === 0)) return <div className="h-48"><Empty text="The funnel fills in once the job gets views and applications." /></div>;
  return (
    <ol className="space-y-3" aria-label="Recruitment funnel">
      {stages.map((s, i) => (
        <li key={s.key}>
          <div className="flex items-baseline justify-between text-sm mb-1">
            <span className="font-semibold text-gray-700">{s.label}</span>
            <span className="text-gray-500">
              <strong className="text-navy">{s.count.toLocaleString()}</strong>
              {i > 0 && <span className="ml-2 text-xs">{s.conversion}% of previous</span>}
            </span>
          </div>
          <div className="h-6 rounded-lg bg-gray-100 overflow-hidden">
            <div className="h-full rounded-lg transition-all duration-500" style={{ width: `${Math.max(s.count ? 3 : 0, (s.count / max) * 100)}%`, background: shades[i % shades.length] }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ScoreDistributionBars({ data }: { data: { range: string; count: number }[] }) {
  if (!data.some((d) => d.count > 0)) return <div className="h-56"><Empty text="Scores appear once candidates complete the AI interview." /></div>;
  return (
    <div className="h-56" role="img" aria-label="Candidate score distribution">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="range" tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="count" name="Candidates" radius={[4, 4, 0, 0]}>
            {data.map((d, i) => <Cell key={d.range} fill={['#ef4444', AMBER, '#eab308', BLUE, GREEN][i]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Donut-style completion rate rendered as an SVG ring. */
export function CompletionRing({ rate, completed, started }: { rate: number; completed: number; started: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-5">
      <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`Interview completion rate ${rate}%`}>
        <circle cx="66" cy="66" r={r} fill="none" stroke="#eef0f4" strokeWidth="14" />
        <circle cx="66" cy="66" r={r} fill="none" stroke={GREEN} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(Math.min(100, rate) / 100) * c} ${c}`} transform="rotate(-90 66 66)" />
        <text x="66" y="62" textAnchor="middle" className="fill-navy" style={{ fontSize: 26, fontWeight: 700 }}>{rate}%</text>
        <text x="66" y="82" textAnchor="middle" className="fill-gray-400" style={{ fontSize: 11 }}>completion</text>
      </svg>
      <div className="text-sm text-gray-500 space-y-1">
        <div><strong className="text-navy text-lg">{completed}</strong> completed</div>
        <div><strong className="text-navy text-lg">{started}</strong> started</div>
      </div>
    </div>
  );
}

const DIMENSIONS: { key: keyof Omit<Scores, 'overall'>; label: string }[] = [
  { key: 'technical', label: 'Technical' },
  { key: 'communication', label: 'Communication' },
  { key: 'problemSolving', label: 'Problem-Solving' },
  { key: 'analytical', label: 'Analytical' },
  { key: 'domain', label: 'Domain' },
];

export function ScoreRadar({ scores }: { scores: Scores }) {
  const data = DIMENSIONS.map((d) => ({ subject: d.label, score: scores[d.key] ?? 0 }));
  if (DIMENSIONS.every((d) => scores[d.key] == null)) return <div className="h-64"><Empty text="Detailed dimension scores were not available for this interview." /></div>;
  return (
    <div className="h-64" role="img" aria-label="Radar chart of AI interview scores">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="75%">
          <PolarGrid stroke={GRID} />
          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar dataKey="score" stroke={GREEN} fill={GREEN} fillOpacity={0.3} />
          <Tooltip />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Top candidates side by side across the five dimensions. */
export function PerformanceComparison({ data }: { data: ({ name: string } & Scores)[] }) {
  if (!data.length) return <div className="h-64"><Empty text="Candidate comparison appears once interviews are scored." /></div>;
  const rows = data.map((d) => ({ name: d.name.split(' ')[0], Technical: d.technical ?? 0, Communication: d.communication ?? 0, 'Problem-Solving': d.problemSolving ?? 0, Analytical: d.analytical ?? 0, Domain: d.domain ?? 0 }));
  return (
    <div className="h-72" role="img" aria-label="Candidate performance comparison">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="Technical" fill={NAVY} radius={[3, 3, 0, 0]} />
          <Bar dataKey="Communication" fill={GREEN} radius={[3, 3, 0, 0]} />
          <Bar dataKey="Problem-Solving" fill={BLUE} radius={[3, 3, 0, 0]} />
          <Bar dataKey="Analytical" fill={AMBER} radius={[3, 3, 0, 0]} />
          <Bar dataKey="Domain" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

