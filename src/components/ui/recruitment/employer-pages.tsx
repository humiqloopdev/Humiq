// src/components/ui/recruitment/employer-pages.tsx
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Award, RefreshCw, Search, Video } from 'lucide-react';
import { Alert, Btn, EmptyState } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { useRegenerateScorecard, useScorecard, useScorecards } from '@/api/recruitment/useRecruitment';
import { toast } from '@/store/toastStore';
import { apiErrorMessage, cn } from '@/lib/utils';
import { AnalyticsView } from './analytics-view';
import { ScorecardView } from './scorecard-view';
import { AppStatusBadge, fmtDate, fmtScore, InterviewBadge, PageHeader, Pagination, RECOMMENDATION_LABEL, RecommendationBadge, scoreColor, Select, Skeleton, TableSkeleton } from './recruitment-parts';

/** All jobs: totals, charts and job-wise statistics. */
export function RecruitmentAnalyticsPage() {
  return (
    <EmployerShell>
      <PageHeader title="Recruitment analytics" subtitle="Impressions, applications and AI interview performance across all your jobs" />
      <AnalyticsView jobId={null} />
    </EmployerShell>
  );
}

/** AI interview results and scorecards across every job. */
export function ScorecardsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [debounced, recommendation, sort]);

  const list = useScorecards({ search: debounced || undefined, recommendation: recommendation || undefined, sort: sort || undefined, page, pageSize: 10 });

  return (
    <EmployerShell>
      <PageHeader title="AI interview results" subtitle="Scorecards generated from candidates' AI interviews for your jobs" />
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_14rem_10rem] gap-3 mb-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by candidate or job" aria-label="Search results"
            className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm outline-none focus:border-green focus:ring-2 focus:ring-green/20" />
        </div>
        <Select value={recommendation} onChange={setRecommendation} placeholder="Any recommendation" options={Object.entries(RECOMMENDATION_LABEL).map(([value, label]) => ({ value, label }))} />
        <Select value={sort} onChange={setSort} placeholder="Newest first" options={[{ value: 'score', label: 'Highest score' }]} />
      </div>

      {list.isError && <Alert v="error">Could not load results.</Alert>}
      {list.isLoading && <TableSkeleton />}
      {list.data && list.data.items.length === 0 && (
        <div className="bg-white rounded-2xl shadow-card"><EmptyState icon={<Award size={40} />} title="No AI interview results yet" body="Results appear here once candidates start the AI interview for one of your jobs." /></div>
      )}
      {list.data && list.data.items.length > 0 && (
        <div className={cn('bg-white rounded-2xl shadow-card overflow-hidden', list.isFetching && 'opacity-70')}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead className="bg-gray-50 border-b border-gray-100"><tr className="text-xs text-gray-400 uppercase tracking-wide text-left">
                <th className="px-3 py-3">Candidate</th><th className="px-3 py-3">Job</th><th className="px-3 py-3">Applied</th><th className="px-3 py-3">Interview</th><th className="px-3 py-3 text-right">AI score</th><th className="px-3 py-3">Recommendation</th><th className="px-3 py-3 text-right">Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {list.data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60">
                    <td className="px-3 py-3"><div className="font-semibold text-navy">{r.name}</div><div className="text-xs text-gray-400">{r.email}</div></td>
                    <td className="px-3 py-3 text-gray-600">{r.job.title}<div className="text-xs text-gray-400">{r.job.jobCode}</div></td>
                    <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{fmtDate(r.appliedAt)}<div className="mt-1"><AppStatusBadge status={r.status} /></div></td>
                    <td className="px-3 py-3"><InterviewBadge state={r.interview.state} /></td>
                    <td className={cn('px-3 py-3 text-right font-bold tabular-nums', scoreColor(r.overallScore))}>{fmtScore(r.overallScore)}</td>
                    <td className="px-3 py-3"><RecommendationBadge value={r.recommendation} /></td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1.5">
                        {r.interview.sessionId && r.hasScorecard && <Btn sz="sm" v="outline" icon={<Award size={13} />} onClick={() => navigate({ to: '/employer/recruitment/scorecards/$sessionId', params: { sessionId: r.interview.sessionId! } })}>Scorecard</Btn>}
                        {r.interview.sessionId && <Btn sz="sm" v="ghost" icon={<Video size={13} />} onClick={() => navigate({ to: '/employer/ai/sessions/$sessionId', params: { sessionId: r.interview.sessionId! } })}>Review</Btn>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}
    </EmployerShell>
  );
}

/** One candidate's AI scorecard. */
export function ScorecardPage({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useScorecard(sessionId);
  const regenerate = useRegenerateScorecard();

  return (
    <EmployerShell>
      <button onClick={() => window.history.length > 1 ? window.history.back() : navigate({ to: '/employer/recruitment/scorecards' })} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-navy mb-3 cursor-pointer print:hidden"><ArrowLeft size={15} /> Back</button>
      <PageHeader title="AI interview scorecard" subtitle={data ? `${data.candidate.name} · ${data.job.title}` : undefined} />
      {isError && <Alert v="error">Could not load this scorecard.</Alert>}
      {isLoading && <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>}
      {data && !data.scorecard && (
        <div className="bg-white rounded-2xl shadow-card">
          <EmptyState icon={<Award size={40} />} title="Scorecard not generated yet"
            body={data.interview.state === 'COMPLETED' ? 'The interview is complete. Generate the AI scorecard now.' : 'The scorecard is created automatically once the candidate finishes the interview.'}
            action={data.interview.state === 'COMPLETED' ? <Btn loading={regenerate.isPending} onClick={() => regenerate.mutateAsync(sessionId).then(() => toast.success('Scorecard generated.')).catch((e) => toast.error(apiErrorMessage(e)))}>Generate scorecard</Btn> : undefined} />
        </div>
      )}
      {data?.scorecard && (
        <ScorecardView
          scorecard={data.scorecard}
          candidate={data.candidate}
          jobTitle={data.job.title}
          interview={data.interview}
          actions={
            <>
              <Btn v="outline" icon={<Video size={15} />} onClick={() => navigate({ to: '/employer/ai/sessions/$sessionId', params: { sessionId } })}>Review interview</Btn>
              <Btn v="ghost" icon={<RefreshCw size={15} />} loading={regenerate.isPending} onClick={() => regenerate.mutateAsync(sessionId).then(() => toast.success('Scorecard regenerated.')).catch((e) => toast.error(apiErrorMessage(e)))}>Regenerate</Btn>
            </>
          }
        />
      )}
    </EmployerShell>
  );
}
