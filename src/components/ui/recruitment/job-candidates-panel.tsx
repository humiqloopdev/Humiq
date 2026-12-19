// src/components/ui/recruitment/job-candidates-panel.tsx
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowUpDown, BellRing, FileText, Search, ThumbsDown, ThumbsUp, UserRound, Video, Award } from 'lucide-react';
import { Alert, Btn, EmptyState, Modal, Tabs } from '@/components/ui/common';
import { useCandidate, useDecision, useJobCandidates, useRemind } from '@/api/recruitment/useRecruitment';
import { resumeUrl, type CandidateRow, type CandidateTab } from '@/api/recruitment/recruitmentApi';
import { toast } from '@/store/toastStore';
import { apiErrorMessage, cn } from '@/lib/utils';
import {
  AppStatusBadge, ConfirmDialog, fmtDate, fmtDateTime, fmtScore, InterviewBadge, Pagination, RecommendationBadge, scoreColor, Select, SkillChips, TableSkeleton, APP_STATUS_LABEL,
  RECOMMENDATION_LABEL,
} from './recruitment-parts';

const TABS: { key: CandidateTab; label: string }[] = [
  { key: 'all', label: 'All Candidates' },
  { key: 'applied', label: 'Applied' },
  { key: 'interview_pending', label: 'Interview Pending' },
  { key: 'interview_in_progress', label: 'In Progress' },
  { key: 'interview_completed', label: 'Interview Completed' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'rejected', label: 'Rejected' },
];

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function JobCandidatesPanel({ jobId }: { jobId: string }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<CandidateTab>('all');
  const [search, setSearch] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [sort, setSort] = useState('appliedAt');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [reject, setReject] = useState<CandidateRow | null>(null);
  const q = useDebounced(search);

  useEffect(() => setPage(1), [tab, q, recommendation, sort, dir]);

  const list = useJobCandidates(jobId, { tab, search: q || undefined, recommendation: recommendation || undefined, sort, dir, page, pageSize: 10 });
  const decision = useDecision();
  const remind = useRemind();

  const decide = async (row: CandidateRow, d: 'SHORTLISTED' | 'REJECTED') => {
    try {
      await decision.mutateAsync({ id: row.id, decision: d });
      toast.success(d === 'SHORTLISTED' ? `${row.name} shortlisted.` : `${row.name} rejected.`);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setReject(null);
    }
  };

  const toggleSort = (key: string) => { if (sort === key) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setSort(key); setDir('desc'); } };
  const th = (key: string | null, label: string, right = false) => (
    <th className={cn('px-3 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap', right ? 'text-right' : 'text-left')}>
      {key ? <button onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 hover:text-navy cursor-pointer">{label}<ArrowUpDown size={12} className={sort === key ? 'text-green' : ''} /></button> : label}
    </th>
  );

  const counts = list.data?.tabCounts;

  return (
    <div>
      <Tabs tabs={TABS.map((t) => ({ key: t.key, label: counts ? `${t.label} (${counts[t.key]})` : t.label }))} active={tab} onChange={(k) => setTab(k as CandidateTab)} />

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_14rem] gap-3 mb-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email or skill" aria-label="Search candidates"
            className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm outline-none focus:border-green focus:ring-2 focus:ring-green/20" />
        </div>
        <Select value={recommendation} onChange={setRecommendation} placeholder="Any AI recommendation" options={Object.entries(RECOMMENDATION_LABEL).map(([value, label]) => ({ value, label }))} />
      </div>

      {list.isError && <Alert v="error">Could not load candidates.</Alert>}
      {list.isLoading && <TableSkeleton />}

      {list.data && list.data.items.length === 0 && (
        <div className="bg-white rounded-2xl shadow-card">
          <EmptyState icon={<UserRound size={40} />} title={q || recommendation || tab !== 'all' ? 'No candidates in this view' : 'No applications yet'} body={q || recommendation || tab !== 'all' ? 'Try another tab or clear the filters.' : 'Applications appear here as soon as candidates apply to this job.'} />
        </div>
      )}

      {list.data && list.data.items.length > 0 && (
        <div className={cn('bg-white rounded-2xl shadow-card overflow-hidden transition-opacity', list.isFetching && 'opacity-70')}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1100px]">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>{th('name', 'Candidate')}{th('appliedAt', 'Applied')}{th('experience', 'Exp.')}{th(null, 'Skills')}{th(null, 'Status')}{th(null, 'AI interview')}{th('score', 'AI score', true)}{th(null, 'Recommendation')}{th(null, 'Actions', true)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {list.data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60 align-top">
                    <td className="px-3 py-3 max-w-[14rem]">
                      <button onClick={() => setProfileId(r.id)} className="font-semibold text-navy hover:text-green text-left truncate block max-w-full cursor-pointer">{r.name}</button>
                      <div className="text-xs text-gray-400 truncate">{r.email}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-gray-600">{fmtDate(r.appliedAt)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-gray-600">{r.experience != null ? `${r.experience} yrs` : '—'}</td>
                    <td className="px-3 py-3 max-w-[14rem]"><SkillChips skills={r.skills} max={3} /></td>
                    <td className="px-3 py-3"><AppStatusBadge status={r.status} /></td>
                    <td className="px-3 py-3"><InterviewBadge state={r.interview.state} /></td>
                    <td className={cn('px-3 py-3 text-right font-bold tabular-nums', scoreColor(r.overallScore))}>{fmtScore(r.overallScore)}</td>
                    <td className="px-3 py-3"><RecommendationBadge value={r.recommendation} /></td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1">
                        <Act label="View profile" onClick={() => setProfileId(r.id)}><UserRound size={15} /></Act>
                        {r.hasResume && <a title="View resume" aria-label="View resume" href={resumeUrl(r.id)} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-green"><FileText size={15} /></a>}
                        {r.hasScorecard && r.interview.sessionId && <Act label="View AI scorecard" onClick={() => navigate({ to: '/employer/recruitment/scorecards/$sessionId', params: { sessionId: r.interview.sessionId! } })}><Award size={15} /></Act>}
                        {r.interview.sessionId && <Act label="Review interview" onClick={() => navigate({ to: '/employer/ai/sessions/$sessionId', params: { sessionId: r.interview.sessionId! } })}><Video size={15} /></Act>}
                        {r.interview.state !== 'COMPLETED' && !['REJECTED', 'WITHDRAWN', 'HIRED'].includes(r.status) && (
                          <Act label="Send interview reminder" onClick={() => remind.mutateAsync(r.id).then(() => toast.success(`Reminder sent to ${r.name}.`)).catch((e) => toast.error(apiErrorMessage(e)))}><BellRing size={15} /></Act>
                        )}
                        {r.status !== 'SHORTLISTED' && !['WITHDRAWN', 'HIRED'].includes(r.status) && <Act label="Shortlist" tone="good" onClick={() => void decide(r, 'SHORTLISTED')}><ThumbsUp size={15} /></Act>}
                        {!['REJECTED', 'WITHDRAWN', 'HIRED'].includes(r.status) && <Act label="Reject" tone="bad" onClick={() => setReject(r)}><ThumbsDown size={15} /></Act>}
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

      <CandidateProfileModal applicationId={profileId} onClose={() => setProfileId(null)} />
      <ConfirmDialog
        open={!!reject} danger title="Reject this candidate?" confirmLabel="Reject candidate" loading={decision.isPending}
        body={<>{reject?.name} will be notified that their application is not moving forward. You can still change the decision later.</>}
        onClose={() => setReject(null)} onConfirm={() => reject && void decide(reject, 'REJECTED')}
      />
    </div>
  );
}

function Act({ label, onClick, children, tone }: { label: string; onClick: () => void; children: React.ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick}
      className={cn('w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 cursor-pointer', tone === 'good' ? 'hover:text-green' : tone === 'bad' ? 'hover:text-red' : 'hover:text-navy')}>
      {children}
    </button>
  );
}

function CandidateProfileModal({ applicationId, onClose }: { applicationId: string | null; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: c, isLoading, isError } = useCandidate(applicationId);
  return (
    <Modal open={!!applicationId} onClose={onClose} title={c?.name ?? 'Candidate profile'}
      footer={c?.interview.sessionId && c.hasScorecard ? <Btn onClick={() => navigate({ to: '/employer/recruitment/scorecards/$sessionId', params: { sessionId: c.interview.sessionId! } })}>Open full scorecard</Btn> : undefined}>
      {isLoading && <div className="text-sm text-gray-400">Loading…</div>}
      {isError && <Alert v="error">Could not load this candidate.</Alert>}
      {c && (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-2 gap-3">
            <Item label="Email" value={c.email} /><Item label="Phone" value={c.phone ?? '—'} />
            <Item label="Experience" value={c.experience != null ? `${c.experience} years` : '—'} />
            <Item label="Current role" value={[c.currentDesignation, c.currentCompany].filter(Boolean).join(' at ') || '—'} />
            <Item label="Applied" value={fmtDateTime(c.appliedAt)} />
            <Item label="AI match" value={c.matchScore != null ? `${Math.round(c.matchScore <= 1 ? c.matchScore * 100 : c.matchScore)}%` : '—'} />
          </dl>
          <div><div className="text-xs text-gray-400 mb-1">Skills</div><SkillChips skills={c.skills} max={20} /></div>
          {c.coverNote && <div><div className="text-xs text-gray-400 mb-1">Note from candidate</div><p className="text-gray-600 whitespace-pre-line">{c.coverNote}</p></div>}
          <div className="flex flex-wrap gap-2 items-center">
            <AppStatusBadge status={c.status} /><InterviewBadge state={c.interview.state} />
            {c.overallScore != null && <span className={cn('font-bold', scoreColor(c.overallScore))}>AI score {c.overallScore}</span>}
            <RecommendationBadge value={c.recommendation} />
          </div>
          {c.scorecard?.summary && <p className="text-gray-600 bg-gray-50 rounded-xl p-3"><span className="text-xs font-semibold text-blue block mb-1">AI-generated summary</span>{c.scorecard.summary}</p>}
          <div>
            <div className="text-xs text-gray-400 mb-2">History</div>
            <ol className="space-y-1.5">
              {[...c.history].reverse().map((h, i) => (
                <li key={i} className="flex justify-between gap-3 text-xs"><span className="font-semibold text-gray-600">{APP_STATUS_LABEL[h.status] ?? h.status.replace(/_/g, ' ').toLowerCase()}</span><span className="text-gray-400">{fmtDateTime(h.at)} · {h.by}</span></li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}

const Item = ({ label, value }: { label: string; value: string }) => (<div className="min-w-0"><dt className="text-xs text-gray-400">{label}</dt><dd className="font-semibold text-gray-700 break-words">{value}</dd></div>);
