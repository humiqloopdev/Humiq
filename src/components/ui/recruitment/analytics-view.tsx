// src/components/ui/recruitment/analytics-view.tsx
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Award, CalendarClock, CheckCircle2, Eye, FileText, PlayCircle, Star, UserCheck, Users } from 'lucide-react';
import { Alert, Card, MetricCard } from '@/components/ui/common';
import { useAnalytics } from '@/api/recruitment/useRecruitment';
import { ApplicationsBars, CompletionRing, FunnelBars, ImpressionsLine, PerformanceComparison, ScoreDistributionBars } from './charts';
import { fmtScore, JobStatusBadge, Skeleton } from './recruitment-parts';

const RANGES = [7, 30, 90] as const;

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="mb-3">
        <h3 className="font-display font-bold text-navy">{title}</h3>
        {hint && <p className="text-xs text-gray-400 mt-0.5">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

/** KPI cards, charts and funnel for one job (jobId) or for all jobs (null). */
export function AnalyticsView({ jobId }: { jobId: string | null }) {
  const [days, setDays] = useState<number>(30);
  const { data, isLoading, isError } = useAnalytics(jobId, days);

  if (isError) return <Alert v="error">Could not load analytics.</Alert>;
  if (isLoading || !data) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading analytics">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-72" /><Skeleton className="h-72" />
      </div>
    );
  }

  const k = data.kpis;
  const cards = [
    { icon: <Eye size={20} />, value: k.totalImpressions.toLocaleString(), label: 'Job impressions', delta: `${k.uniqueVisitors.toLocaleString()} unique ${k.uniqueVisitors === 1 ? 'visitor' : 'visitors'}`, accent: 'navy' as const },
    { icon: <FileText size={20} />, value: String(k.totalApplications), label: 'Applications received', delta: 'All time', accent: 'blue' as const },
    { icon: <Users size={20} />, value: String(k.candidatesApplied), label: 'Candidates applied', delta: 'Distinct people', accent: 'purple' as const },
    { icon: <CalendarClock size={20} />, value: String(k.interviewsScheduled), label: 'AI interviews scheduled', delta: 'Invited, not started', accent: 'amber' as const },
    { icon: <PlayCircle size={20} />, value: String(k.interviewsStarted), label: 'AI interviews started', delta: 'Started or finished', accent: 'blue' as const },
    { icon: <CheckCircle2 size={20} />, value: String(k.interviewsCompleted), label: 'AI interviews completed', delta: `${k.completionRate}% completion`, accent: 'green' as const },
    { icon: <Star size={20} />, value: fmtScore(k.avgScore), label: 'Average AI score', delta: 'Out of 100', accent: 'amber' as const },
    { icon: <UserCheck size={20} />, value: String(k.shortlisted), label: 'Shortlisted candidates', delta: 'Shortlisted or later', accent: 'green' as const },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">{data.scope.title}</p>
        <div role="group" aria-label="Time range" className="inline-flex rounded-xl border border-gray-200 bg-white p-0.5">
          {RANGES.map((r) => (
            <button key={r} onClick={() => setDays(r)} aria-pressed={days === r}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${days === r ? 'bg-navy text-white' : 'text-gray-500 hover:text-navy'}`}>{r} days</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{cards.map((c) => <MetricCard key={c.label} {...c} up />)}</div>

      <Section title="Recruitment funnel" hint="Impressions → Applications → AI interviews started → completed → shortlisted. Percentages are the share of the previous stage.">
        <FunnelBars stages={data.funnel} />
      </Section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Section title="Job impressions over time" hint={data.impressions.note}>
          <ImpressionsLine total={data.impressions.daily} unique={data.impressions.uniqueDaily} />
          <p className="text-xs text-gray-500 mt-2">Last 7 days: <strong>{data.impressions.last7}</strong> {data.impressions.last7 === 1 ? 'view' : 'views'} · Last 30 days: <strong>{data.impressions.last30}</strong> {data.impressions.last30 === 1 ? 'view' : 'views'}</p>
        </Section>
        <Section title="Applications over time">
          <ApplicationsBars data={data.applicationsDaily} />
        </Section>
        <Section title="AI interview completion rate">
          <CompletionRing rate={data.completion.rate} completed={data.completion.completed} started={data.completion.started} />
        </Section>
        <Section title="Candidate score distribution" hint="Overall AI score, in bands of 20.">
          <ScoreDistributionBars data={data.scoreDistribution} />
        </Section>
      </div>

      <Section title="Candidate performance comparison" hint="Top candidates by overall AI score, across the five evaluation dimensions.">
        <PerformanceComparison data={data.performance} />
      </Section>

      {!jobId && data.perJob.length > 0 && (
        <Section title="Job-wise statistics">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-xs text-gray-400 uppercase tracking-wide text-left">
                <th className="py-2 pr-3">Job</th><th className="py-2 px-3">Status</th><th className="py-2 px-3 text-right">Views</th><th className="py-2 px-3 text-right">Unique</th>
                <th className="py-2 px-3 text-right">Applied</th><th className="py-2 px-3 text-right">AI done</th><th className="py-2 pl-3 text-right">Avg score</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {data.perJob.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2.5 pr-3"><Link to="/employer/recruitment/jobs/$jobId" params={{ jobId: j.id }} className="font-semibold text-navy hover:text-green">{j.title}</Link><div className="text-xs text-gray-400">{j.jobCode}</div></td>
                    <td className="py-2.5 px-3"><JobStatusBadge status={j.status === 'ACTIVE' ? 'PUBLISHED' : j.status === 'DRAFT' ? 'DRAFT' : 'CLOSED'} /></td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{j.impressions}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{j.uniqueVisitors}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{j.applications}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{j.interviewsCompleted}</td>
                    <td className="py-2.5 pl-3 text-right tabular-nums font-semibold">{fmtScore(j.avgScore)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <p className="text-xs text-gray-400 flex items-center gap-1.5"><Award size={13} /> Scores are AI-generated evaluations, not independently verified hiring decisions.</p>
    </div>
  );
}
