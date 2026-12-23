// src/components/ui/recruitment/job-board-pages.tsx
// Candidate job board and job details. Used both on the public site (/jobs) and inside the candidate portal.
import { confirmDialog } from '@/store/dialogStore';
import { ReactNode, useEffect, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Briefcase, Building2, Calendar, Clock, GraduationCap, MapPin, Users, Wallet } from 'lucide-react';
import { Btn, Card, EmptyState } from '@/components/ui/common';
import { CandidateShell, PublicNav } from '@/components/ui/layout';
import { PublicFooter } from '@/components/ui/landing/public-footer';
import { useJobApplyStatus, usePublicJob } from '@/api/recruitment/useRecruitment';
import { trackImpression, type PublicJob } from '@/api/recruitment/recruitmentApi';
import { useAuthStore } from '@/store/authStore';
import { cn, timeAgo } from '@/lib/utils';
import {
  EMPLOYMENT_LABEL, fmtDate, formatExperience, formatSalary, LEVEL_LABEL, Skeleton, SkillChips, WORK_MODE_LABEL,
} from './recruitment-parts';

export type BoardMode = 'public' | 'candidate';

const base = (mode: BoardMode) => (mode === 'public' ? '/jobs' : '/candidate/recruitment/jobs');

export function Frame({ mode, wide, children }: { mode: BoardMode; wide?: boolean; children: ReactNode }) {
  if (mode === 'candidate') return <CandidateShell wide={wide}>{children}</CandidateShell>;
  return (
    <div className="min-h-screen bg-gray-50">
      <PublicNav />
      <main className="pt-20"><div className={cn('mx-auto p-4 sm:p-6 lg:p-8 page-enter', wide ? 'max-w-7xl' : 'max-w-5xl')}>{children}</div></main>
      <PublicFooter />
    </div>
  );
}

/** Resolves once the app has finished checking for an existing session (or after a few seconds, so a click never hangs). */
function sessionReady(): Promise<void> {
  if (!useAuthStore.getState().loading) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { unsubscribe(); clearTimeout(timer); resolve(); };
    const unsubscribe = useAuthStore.subscribe((s) => { if (!s.loading) done(); });
    const timer = setTimeout(done, 5000);
  });
}

/**
 * "Apply Now": signed-in candidate -> straight to the application form; nobody signed in -> candidate sign-in (and back here
 * afterwards); signed in as an employer or admin -> offer to sign out and continue as a candidate.
 */
export function useApplyAction(jobId: string) {
  const navigate = useNavigate();
  return async () => {
    await sessionReady();
    const { user, logout } = useAuthStore.getState();
    const target = `/candidate/recruitment/jobs/${jobId}/apply`;
    if (!user) { void navigate({ to: '/login', search: { redirect: target } }); return; }
    if (user.role !== 'candidate') {
      if (!(await confirmDialog(`You are signed in as ${user.role === 'employer' ? 'an employer' : 'an admin'}. Sign out and continue as a candidate to apply for this job?`, { title: 'Switch account', confirmLabel: 'Sign out and apply' }))) return;
      await logout();
      void navigate({ to: '/login', search: { redirect: target } });
      return;
    }
    void navigate({ to: target as never });
  };
}

/* ── Job card ────────────────────────────────────────────── */
export function JobCard({ job, mode }: { job: PublicJob; mode: BoardMode }) {
  const navigate = useNavigate();
  const apply = useApplyAction(job.id);
  const open = () => navigate({ to: `${base(mode)}/${job.id}` as never });
  return (
    <article className="bg-white rounded-2xl shadow-card p-5 flex flex-col gap-3 hover:shadow-hover transition-shadow">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-navy-lt text-navy flex items-center justify-center flex-shrink-0 overflow-hidden">
          {job.logoUrl ? <img src={job.logoUrl} alt="" className="w-full h-full object-cover" /> : <Building2 size={20} />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display font-bold text-navy leading-snug"><button onClick={open} className="text-left hover:text-green cursor-pointer">{job.title}</button></h3>
          <p className="text-sm text-gray-500 truncate">{job.companyName ?? 'Company'}</p>
        </div>
        <span className="text-xs text-gray-400 whitespace-nowrap">{timeAgo(job.publishedAt)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm text-gray-600">
        <div className="flex items-center gap-1.5 min-w-0"><MapPin size={14} className="text-gray-400 flex-shrink-0" /><span className="truncate">{job.location ?? (job.workMode === 'REMOTE' ? 'Remote' : 'Not specified')}{job.workMode && job.location && !job.location.toLowerCase().includes(WORK_MODE_LABEL[job.workMode].toLowerCase()) ? ` · ${WORK_MODE_LABEL[job.workMode]}` : ''}</span></div>
        <div className="flex items-center gap-1.5"><Briefcase size={14} className="text-gray-400 flex-shrink-0" />{formatExperience(job.minExperience, job.maxExperience, job.experienceLevel)}</div>
        <div className="flex items-center gap-1.5"><Wallet size={14} className="text-gray-400 flex-shrink-0" />{formatSalary(job)}</div>
        <div className="flex items-center gap-1.5"><Clock size={14} className="text-gray-400 flex-shrink-0" />{EMPLOYMENT_LABEL[job.employmentType]}</div>
      </dl>
      <SkillChips skills={job.requiredSkills} max={5} />
      <div className="flex items-center justify-between gap-2 mt-auto pt-1">
        <Btn v="outline" sz="sm" onClick={open}>View details</Btn>
        <Btn sz="sm" onClick={apply}>Apply Now</Btn>
      </div>
    </article>
  );
}

/* ── Job details ─────────────────────────────────────────── */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Card><h2 className="font-display font-bold text-navy mb-3">{title}</h2>{children}</Card>;
}

const lines = (text: string | null) => (text ?? '').split('\n').map((l) => l.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean);

export function JobDetailsPage({ jobId, mode }: { jobId: string; mode: BoardMode }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { data: job, isLoading, isError } = usePublicJob(jobId);
  const apply = useApplyAction(jobId);
  const status = useJobApplyStatus(jobId, user?.role === 'candidate');

  // One impression per page view; the server ignores refreshes within 30 minutes and bots.
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (job && tracked.current !== job.id) {
      tracked.current = job.id;
      void trackImpression(job.id).catch(() => undefined);
    }
  }, [job]);

  const applied = status.data?.applied;
  const cta = applied
    ? <Btn v="outline" sz="lg" onClick={() => navigate({ to: '/candidate/recruitment/applications' })}>You applied · View application</Btn>
    : <Btn sz="lg" onClick={apply}>Apply Now</Btn>;

  return (
    <Frame mode={mode}>
      <button onClick={() => navigate({ to: base(mode) as never })} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-navy mb-3 cursor-pointer"><ArrowLeft size={15} /> All jobs</button>

      {isLoading && <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-48" /></div>}
      {isError && (
        <div className="bg-white rounded-2xl shadow-card"><EmptyState icon={<Briefcase size={40} />} title="This job is no longer available" body="It may have been closed or reached its deadline." action={<Btn onClick={() => navigate({ to: base(mode) as never })}>Browse other jobs</Btn>} /></div>
      )}

      {job && (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <div className="w-14 h-14 rounded-2xl bg-navy-lt text-navy flex items-center justify-center flex-shrink-0 overflow-hidden">{job.logoUrl ? <img src={job.logoUrl} alt="" className="w-full h-full object-cover" /> : <Building2 size={26} />}</div>
                <div className="min-w-0">
                  <h1 className="text-2xl font-display font-bold text-navy">{job.title}</h1>
                  <p className="text-gray-500">{job.company.name ?? job.companyName}{job.department ? ` · ${job.department}` : ''}</p>
                  <p className="text-xs text-gray-400 mt-1">{job.jobCode} · Posted {fmtDate(job.publishedAt)}</p>
                </div>
              </div>
              <div className="print:hidden">{cta}</div>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-5 border-t border-gray-100 text-sm">
              <Fact icon={<MapPin size={15} />} label="Location" value={job.location ?? (job.workMode === 'REMOTE' ? 'Remote' : '—')} />
              <Fact icon={<Clock size={15} />} label="Employment" value={`${EMPLOYMENT_LABEL[job.employmentType]}${job.workMode ? ` · ${WORK_MODE_LABEL[job.workMode]}` : ''}`} />
              <Fact icon={<Briefcase size={15} />} label="Experience" value={formatExperience(job.minExperience, job.maxExperience, job.experienceLevel)} />
              <Fact icon={<Wallet size={15} />} label="Salary" value={formatSalary(job)} />
              <Fact icon={<Users size={15} />} label="Openings" value={String(job.openings)} />
              <Fact icon={<Calendar size={15} />} label="Apply by" value={fmtDate(job.deadline)} />
            </dl>
          </Card>

          <Section title="Job description"><p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{job.description}</p></Section>
          {job.responsibilities && <Section title="Roles and responsibilities"><ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">{lines(job.responsibilities).map((l, i) => <li key={i}>{l}</li>)}</ul></Section>}
          <Section title="Required skills"><SkillChips skills={job.requiredSkills} max={40} /></Section>
          {job.preferredSkills.length > 0 && <Section title="Preferred skills"><SkillChips skills={job.preferredSkills} max={40} /></Section>}
          <Section title="Experience requirements"><p className="text-sm text-gray-600">{formatExperience(job.minExperience, job.maxExperience, job.experienceLevel)} · {LEVEL_LABEL[job.experienceLevel]}</p></Section>
          {job.qualifications && <Section title="Educational qualifications"><div className="flex gap-2 text-sm text-gray-600"><GraduationCap size={16} className="text-gray-400 mt-0.5 flex-shrink-0" /><p className="whitespace-pre-line">{job.qualifications}</p></div></Section>}
          <Section title="Salary information"><p className="text-sm text-gray-600">{formatSalary(job)}{job.salaryFrom || job.salaryTo ? ` (${job.salaryCurrency})` : ''}</p></Section>
          <Section title="About the company">
            <p className="font-semibold text-gray-700">{job.company.name}</p>
            <p className="text-sm text-gray-500 mb-2">{[job.company.industry, job.company.size, job.company.headquarters].filter(Boolean).join(' · ')}</p>
            {job.company.about && <p className="text-sm text-gray-600 whitespace-pre-line">{job.company.about}</p>}
            {job.company.website && <a href={/^https?:\/\//.test(job.company.website) ? job.company.website : `https://${job.company.website}`} target="_blank" rel="noreferrer" className="text-sm text-blue hover:underline">{job.company.website}</a>}
          </Section>

          <div className="flex flex-col items-center gap-2 py-4 print:hidden">
            {cta}
            <p className="text-xs text-gray-400">After you apply you will take a short AI interview for this role.</p>
          </div>
        </div>
      )}
    </Frame>
  );
}

const Fact = ({ icon, label, value }: { icon: ReactNode; label: string; value: string }) => (
  <div className="min-w-0"><dt className="text-xs text-gray-400 flex items-center gap-1">{icon}{label}</dt><dd className="font-semibold text-gray-700 truncate">{value}</dd></div>
);
