// src/components/ui/recruitment/my-applications-page.tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { Award, Briefcase, Building2, MapPin, PlayCircle, Undo2 } from 'lucide-react';
import { Alert, Btn, EmptyState, Modal, Tabs } from '@/components/ui/common';
import { CandidateShell } from '@/components/ui/layout';
import { useMyApplications, useStartInterview, useWithdraw } from '@/api/recruitment/useRecruitment';
import type { MyApplication } from '@/api/recruitment/recruitmentApi';
import { toast } from '@/store/toastStore';
import { apiErrorMessage } from '@/lib/utils';
import { AppStatusBadge, APP_STATUS_LABEL, ConfirmDialog, EMPLOYMENT_LABEL, fmtDate, fmtDateTime, InterviewBadge, PageHeader, Skeleton, WORK_MODE_LABEL } from './recruitment-parts';
import { ScorecardView } from './scorecard-view';
import { useAuthStore } from '@/store/authStore';
import { hasSeenInterviewIntro, introUrl } from '@/lib/interview-intro';

type View = 'applications' | 'upcoming' | 'completed' | 'scorecards';

const CLOSED = ['REJECTED', 'WITHDRAWN', 'HIRED'];
const isUpcoming = (a: MyApplication) => !CLOSED.includes(a.status) && ['NOT_STARTED', 'SCHEDULED', 'IN_PROGRESS', 'INTERRUPTED'].includes(a.interview.state);

export function MyApplicationsPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { start: startParam } = useSearch({ strict: false }) as { start?: string };
  const autoStarted = useRef(false);
  const [view, setView] = useState<View>('applications');
  const [scorecardFor, setScorecardFor] = useState<MyApplication | null>(null);
  const [withdrawing, setWithdrawing] = useState<MyApplication | null>(null);
  const { data, isLoading, isError } = useMyApplications();
  const start = useStartInterview();
  const withdraw = useWithdraw();

  const all = data ?? [];
  const lists: Record<View, MyApplication[]> = {
    applications: all,
    upcoming: all.filter(isUpcoming),
    completed: all.filter((a) => a.interview.state === 'COMPLETED'),
    scorecards: all.filter((a) => !!a.scorecard),
  };
  const rows = lists[view];

  const begin = async (a: MyApplication) => {
    // First interview ever: show the "How it works" tour, which comes back here and starts this application's interview.
    if (!hasSeenInterviewIntro(user?.id)) { router.history.push(introUrl(`/candidate/recruitment/applications?start=${a.id}`)); return; }
    try {
      const { sessionId } = await start.mutateAsync(a.id);
      void navigate({ to: '/i/session/$sessionId', params: { sessionId }, search: { preview: undefined } });
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  // Returning from the tour with ?start=<applicationId>: start that interview once the list has loaded.
  useEffect(() => {
    if (!startParam || !data || autoStarted.current) return;
    autoStarted.current = true;
    void navigate({ to: '/candidate/recruitment/applications', replace: true });
    const a = data.find((x) => x.id === startParam);
    if (a && isUpcoming(a)) void begin(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startParam, data]);

  const empty: Record<View, [string, string]> = {
    applications: ['No applications yet', 'Browse open jobs and apply. Your applications and their status appear here.'],
    upcoming: ['No interviews waiting', 'When you apply to a job, its AI interview shows up here until you complete it.'],
    completed: ['No completed interviews yet', 'Interviews you finish will be listed here.'],
    scorecards: ['No scorecards yet', 'Your AI scorecard is created a short while after you complete an interview.'],
  };

  return (
    <CandidateShell>
      <PageHeader title="My applications" subtitle="Track your applications, AI interviews and scorecards" actions={<Btn v="outline" icon={<Briefcase size={15} />} onClick={() => navigate({ to: '/candidate/recruitment/jobs' })}>Browse jobs</Btn>} />
      <Tabs
        tabs={[
          { key: 'applications', label: `Applications (${lists.applications.length})` },
          { key: 'upcoming', label: `Upcoming AI interviews (${lists.upcoming.length})` },
          { key: 'completed', label: `Completed interviews (${lists.completed.length})` },
          { key: 'scorecards', label: `Scorecards (${lists.scorecards.length})` },
        ]}
        active={view}
        onChange={(k) => setView(k as View)}
      />

      {isError && <Alert v="error">Could not load your applications.</Alert>}
      {isLoading && <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>}

      {data && rows.length === 0 && (
        <div className="bg-white rounded-2xl shadow-card"><EmptyState icon={<Briefcase size={40} />} title={empty[view][0]} body={empty[view][1]} action={view === 'applications' ? <Btn onClick={() => navigate({ to: '/candidate/recruitment/jobs' })}>Browse jobs</Btn> : undefined} /></div>
      )}

      <ul className="space-y-3">
        {rows.map((a) => (
          <li key={a.id} className="bg-white rounded-2xl shadow-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-navy-lt text-navy flex items-center justify-center flex-shrink-0"><Building2 size={20} /></div>
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-navy truncate">{a.job.title}</h3>
                  <p className="text-sm text-gray-500 truncate">{a.job.companyName}</p>
                  <p className="text-xs text-gray-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1"><MapPin size={12} />{a.job.location ?? (a.job.workMode === 'REMOTE' ? 'Remote' : '—')}</span>
                    <span>{EMPLOYMENT_LABEL[a.job.employmentType]}{a.job.workMode ? ` · ${WORK_MODE_LABEL[a.job.workMode]}` : ''}</span>
                    <span>Applied {fmtDate(a.appliedAt)}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <AppStatusBadge status={a.status} />
                <InterviewBadge state={a.interview.state} />
              </div>
            </div>

            {view === 'applications' && a.history.length > 1 && (
              <p className="text-xs text-gray-400 mt-3">Latest update: <span className="font-semibold text-gray-500">{APP_STATUS_LABEL[a.history[a.history.length - 1].status] ?? a.history[a.history.length - 1].status.replace(/_/g, ' ').toLowerCase()}</span> · {fmtDateTime(a.history[a.history.length - 1].at)}</p>
            )}
            {a.interview.state === 'COMPLETED' && <p className="text-xs text-gray-400 mt-3">Interview completed {fmtDateTime(a.interview.completedAt)}</p>}
            {a.interview.state === 'INTERRUPTED' && <p className="text-xs text-amber mt-3">Your last attempt was interrupted. You can continue where you left off.</p>}

            <div className="flex flex-wrap gap-2 mt-4">
              {isUpcoming(a) && <Btn sz="sm" icon={<PlayCircle size={14} />} loading={start.isPending && start.variables === a.id} onClick={() => void begin(a)}>{a.interview.state === 'NOT_STARTED' || a.interview.state === 'SCHEDULED' ? 'Start AI interview' : 'Continue interview'}</Btn>}
              {a.scorecard && <Btn sz="sm" v="outline" icon={<Award size={14} />} onClick={() => setScorecardFor(a)}>View AI scorecard</Btn>}
              <Btn sz="sm" v="ghost" onClick={() => navigate({ to: `/candidate/recruitment/jobs/${a.job.id}` as never })}>View job</Btn>
              {!CLOSED.includes(a.status) && <Btn sz="sm" v="ghost" icon={<Undo2 size={14} />} onClick={() => setWithdrawing(a)}>Withdraw</Btn>}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={!!scorecardFor} onClose={() => setScorecardFor(null)} title="AI interview scorecard">
        {scorecardFor?.scorecard && (
          <div className="-mx-2 sm:mx-0">
            <ScorecardView
              scorecard={scorecardFor.scorecard}
              candidate={{ name: user?.name ?? 'You', email: user?.email ?? '' }}
              jobTitle={scorecardFor.job.title}
              interview={scorecardFor.interview}
              showRecommendation={false}
            />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!withdrawing} danger title="Withdraw this application?" confirmLabel="Withdraw" loading={withdraw.isPending}
        body={<>Your application for “{withdrawing?.job.title}” will be withdrawn and the hiring team will no longer consider it. You cannot apply to the same job again.</>}
        onClose={() => setWithdrawing(null)}
        onConfirm={() => withdrawing && withdraw.mutateAsync(withdrawing.id).then(() => toast.success('Application withdrawn.')).catch((e) => toast.error(apiErrorMessage(e))).finally(() => setWithdrawing(null))}
      />
    </CandidateShell>
  );
}
