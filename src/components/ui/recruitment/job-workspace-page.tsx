// src/components/ui/recruitment/job-workspace-page.tsx
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ExternalLink, Pencil } from 'lucide-react';
import { Alert, Btn, Card, Tabs } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { useJob } from '@/api/recruitment/useRecruitment';
import { AnalyticsView } from './analytics-view';
import { JobCandidatesPanel } from './job-candidates-panel';
import {
  EMPLOYMENT_LABEL, fmtDate, formatExperience, formatSalary, JobStatusBadge, LEVEL_LABEL, PageHeader, Skeleton, SkillChips, WORK_MODE_LABEL,
} from './recruitment-parts';

type View = 'candidates' | 'analytics' | 'details';

export function JobWorkspacePage({ jobId }: { jobId: string }) {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('candidates');
  const { data: job, isLoading, isError } = useJob(jobId);

  return (
    <EmployerShell>
      <button onClick={() => navigate({ to: '/employer/recruitment/jobs' })} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-navy mb-3 cursor-pointer"><ArrowLeft size={15} /> All jobs</button>

      {isError && <Alert v="error">Could not load this job. It may have been deleted.</Alert>}
      {isLoading && <div className="space-y-3"><Skeleton className="h-8 w-1/2" /><Skeleton className="h-5 w-1/3" /></div>}

      {job && (
        <>
          <PageHeader
            title={job.title}
            subtitle={[job.jobCode, job.department, job.location ?? (job.workMode === 'REMOTE' ? 'Remote' : null)].filter(Boolean).join(' · ')}
            actions={<><JobStatusBadge status={job.status} />{job.status === 'PUBLISHED' && <a href={`/jobs/${jobId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-600 hover:border-green hover:text-green"><ExternalLink size={15} /> View on job board</a>}<Btn v="outline" icon={<Pencil size={15} />} onClick={() => navigate({ to: '/employer/recruitment/jobs/$jobId/edit', params: { jobId } })}>Edit</Btn></>}
          />
          <Tabs
            tabs={[{ key: 'candidates', label: `Candidates (${job.metrics.applications})` }, { key: 'analytics', label: 'Analytics' }, { key: 'details', label: 'Job details' }]}
            active={view}
            onChange={(k) => setView(k as View)}
          />
          {view === 'candidates' && <JobCandidatesPanel jobId={jobId} />}
          {view === 'analytics' && <AnalyticsView jobId={jobId} />}
          {view === 'details' && (
            <div className="space-y-5">
              <Card>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <Fact label="Employment" value={EMPLOYMENT_LABEL[job.employmentType]} />
                  <Fact label="Work mode" value={job.workMode ? WORK_MODE_LABEL[job.workMode] : '—'} />
                  <Fact label="Experience" value={formatExperience(job.minExperience, job.maxExperience, job.experienceLevel)} />
                  <Fact label="Level" value={LEVEL_LABEL[job.experienceLevel]} />
                  <Fact label="Salary" value={formatSalary(job)} />
                  <Fact label="Openings" value={String(job.openings)} />
                  <Fact label="Published" value={fmtDate(job.publishedAt)} />
                  <Fact label="Deadline" value={fmtDate(job.deadline)} />
                </dl>
              </Card>
              <Card>
                <h3 className="font-display font-bold text-navy mb-2">Skills</h3>
                <div className="space-y-2"><div className="text-xs text-gray-400">Required</div><SkillChips skills={job.requiredSkills} max={30} /><div className="text-xs text-gray-400 pt-2">Preferred</div><SkillChips skills={job.preferredSkills} max={30} /></div>
              </Card>
              <Card>
                <h3 className="font-display font-bold text-navy mb-2">Description</h3>
                <p className="text-sm text-gray-600 whitespace-pre-line">{job.description || '—'}</p>
              </Card>
              <Card>
                <h3 className="font-display font-bold text-navy mb-2">AI interview</h3>
                <p className="text-sm text-gray-600">{job.aiInterview ? `Generated from this job: ${job.aiInterview.questionCount} questions. Candidates take it after applying.` : job.status === 'PUBLISHED' ? 'It will be generated when the first candidate applies.' : 'It is generated when you publish the job.'}</p>
              </Card>
            </div>
          )}
        </>
      )}
    </EmployerShell>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (<div><dt className="text-xs text-gray-400">{label}</dt><dd className="font-semibold text-gray-700">{value}</dd></div>);
