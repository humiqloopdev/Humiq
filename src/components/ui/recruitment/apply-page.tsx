// src/components/ui/recruitment/apply-page.tsx
// Candidate application form -> confirmation -> start the AI interview.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { ArrowLeft, CheckCircle2, FileUp, Sparkles } from 'lucide-react';
import { Alert, Btn, Card, Input, Textarea } from '@/components/ui/common';
import { CandidateShell } from '@/components/ui/layout';
import { useApply, useApplyPrefill, useJobApplyStatus, usePublicJob, useStartInterview } from '@/api/recruitment/useRecruitment';
import type { MyApplication } from '@/api/recruitment/recruitmentApi';
import { toast } from '@/store/toastStore';
import { apiErrorMessage } from '@/lib/utils';
import { PageHeader, Skeleton, SkillInput } from './recruitment-parts';
import { useAuthStore } from '@/store/authStore';
import { hasSeenInterviewIntro, introUrl } from '@/lib/interview-intro';

interface Form { fullName: string; email: string; phone: string; totalExperience: string; currentCompany: string; currentDesignation: string; skills: string[]; coverNote: string }
type Errors = Partial<Record<keyof Form | 'resume', string>>;

const MAX_RESUME_MB = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(f: Form, resume: File | null, hasProfileResume: boolean): Errors {
  const e: Errors = {};
  if (f.fullName.trim().length < 2) e.fullName = 'Enter your full name';
  if (!EMAIL.test(f.email.trim())) e.email = 'Enter a valid email address';
  if (f.phone.replace(/\D/g, '').length < 7) e.phone = 'Enter a valid phone number';
  const exp = Number(f.totalExperience);
  if (f.totalExperience === '' || Number.isNaN(exp) || exp < 0 || exp > 60) e.totalExperience = 'Enter years of experience (0 to 60)';
  if (!f.skills.length) e.skills = 'Add at least one relevant skill';
  if (!resume && !hasProfileResume) e.resume = 'Upload your resume (PDF, DOC or DOCX)';
  if (resume && !/\.(pdf|doc|docx)$/i.test(resume.name)) e.resume = 'Resume must be a PDF, DOC or DOCX file';
  if (resume && resume.size > MAX_RESUME_MB * 1024 * 1024) e.resume = `Resume must be smaller than ${MAX_RESUME_MB} MB`;
  return e;
}

export function ApplyPage({ jobId }: { jobId: string }) {
  const navigate = useNavigate();
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id);
  const job = usePublicJob(jobId);
  const prefill = useApplyPrefill(true);
  const status = useJobApplyStatus(jobId, true);
  const apply = useApply(jobId);
  const startInterview = useStartInterview();

  const [form, setForm] = useState<Form>({ fullName: '', email: '', phone: '', totalExperience: '', currentCompany: '', currentDesignation: '', skills: [], coverNote: '' });
  const [resume, setResume] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState<{ application: MyApplication; interviewAvailable: boolean } | null>(null);
  const filled = useRef(false);

  useEffect(() => {
    const p = prefill.data;
    if (p && !filled.current) {
      filled.current = true;
      setForm((f) => ({ ...f, fullName: p.fullName, email: p.email, phone: p.phone, currentDesignation: p.currentDesignation, skills: p.skills }));
    }
  }, [prefill.data]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const text = (k: keyof Form, label: string, extra: Record<string, unknown> = {}) => <Input label={label} value={form[k] as string} error={errors[k]} onChange={(e) => set(k, e.target.value as never)} {...extra} />;

  const submit = async () => {
    setFormError('');
    const errs = validate(form, resume, !!prefill.data?.hasResume);
    setErrors(errs);
    if (Object.keys(errs).length) { setFormError('Please fix the highlighted fields.'); return; }
    try {
      setDone(await apply.mutateAsync({ form: { ...form, totalExperience: form.totalExperience }, resume }));
    } catch (e) {
      const msg = apiErrorMessage(e);
      setFormError(msg);
      toast.error(msg);
    }
  };

  const takeInterview = async (applicationId: string) => {
    if (!hasSeenInterviewIntro(userId)) { router.history.push(introUrl(`/candidate/recruitment/applications?start=${applicationId}`)); return; }
    try {
      const { sessionId } = await startInterview.mutateAsync(applicationId);
      void navigate({ to: '/i/session/$sessionId', params: { sessionId }, search: { preview: undefined } });
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  /* Confirmation */
  if (done) {
    return (
      <CandidateShell>
        <Card className="max-w-xl mx-auto text-center py-10">
          <div className="w-16 h-16 rounded-full bg-green-xlt text-green flex items-center justify-center mx-auto mb-4"><CheckCircle2 size={36} /></div>
          <h1 className="text-2xl font-display font-bold text-navy">Application submitted</h1>
          <p className="text-gray-500 mt-2">Your application for <strong className="text-gray-700">{done.application.job.title}</strong> at {done.application.job.companyName} was received. We emailed you a confirmation.</p>
          <div className="mt-6 rounded-2xl bg-gray-50 p-5 text-left">
            <div className="flex items-center gap-2 font-display font-bold text-navy"><Sparkles size={16} className="text-green" /> Next: your AI interview</div>
            <p className="text-sm text-gray-500 mt-1.5">A short AI-led interview tailored to this role. You can take it now, or come back from My Applications any time. It can only be taken once.</p>
            <div className="flex flex-wrap gap-2 mt-4">
              {done.interviewAvailable
                ? <Btn loading={startInterview.isPending} onClick={() => void takeInterview(done.application.id)}>Start AI interview now</Btn>
                : <Alert v="warning">The interview is still being prepared. Check My Applications shortly.</Alert>}
              <Btn v="outline" onClick={() => navigate({ to: '/candidate/recruitment/applications' })}>Interview later</Btn>
            </div>
          </div>
        </Card>
      </CandidateShell>
    );
  }

  const loading = job.isLoading || prefill.isLoading || status.isLoading;

  return (
    <CandidateShell>
      <button onClick={() => navigate({ to: `/candidate/recruitment/jobs/${jobId}` as never })} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-navy mb-3 cursor-pointer"><ArrowLeft size={15} /> Job details</button>
      <PageHeader title="Apply for this job" subtitle={job.data ? `${job.data.title} · ${job.data.companyName ?? ''}` : undefined} />

      {loading && <div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>}
      {job.isError && <Alert v="error">This job is no longer accepting applications.</Alert>}
      {prefill.isError && <Alert v="error">We could not load your profile. Make sure you are signed in as a candidate.</Alert>}

      {status.data?.applied && (
        <Card className="text-center py-8">
          <CheckCircle2 size={32} className="text-green mx-auto mb-2" />
          <h2 className="font-display font-bold text-navy">You have already applied for this job</h2>
          <p className="text-sm text-gray-500 mt-1">Each job can only be applied to once. Track your application and take the AI interview from My Applications.</p>
          <div className="mt-4"><Btn onClick={() => navigate({ to: '/candidate/recruitment/applications' })}>Go to My Applications</Btn></div>
        </Card>
      )}

      {job.data && prefill.data && status.data && !status.data.applied && (
        <form className="space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {formError && <Alert v="error">{formError}</Alert>}
          <Card>
            <h2 className="font-display font-bold text-navy mb-4">Your details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {text('fullName', 'Full name *', { autoComplete: 'name' })}
              {text('email', 'Email address *', { type: 'email', autoComplete: 'email' })}
              {text('phone', 'Phone number *', { type: 'tel', autoComplete: 'tel' })}
              {text('totalExperience', 'Total experience (years) *', { type: 'number', min: 0, step: 0.5 })}
              {text('currentCompany', 'Current company')}
              {text('currentDesignation', 'Current designation')}
              <div className="sm:col-span-2"><SkillInput label="Relevant skills *" value={form.skills} onChange={(v) => set('skills', v)} error={errors.skills} hint={`Required for this job: ${job.data.requiredSkills.slice(0, 6).join(', ')}`} /></div>
              <div className="sm:col-span-2"><Textarea label="Note to the hiring team (optional)" rows={3} value={form.coverNote} onChange={(e) => set('coverNote', e.target.value)} /></div>
            </div>
          </Card>

          <Card>
            <h2 className="font-display font-bold text-navy mb-3">Resume *</h2>
            <label className="flex items-center gap-3 rounded-xl border-2 border-dashed border-gray-200 hover:border-green px-4 py-5 cursor-pointer">
              <FileUp size={22} className="text-gray-400" />
              <span className="text-sm text-gray-600 min-w-0">
                {resume ? <strong className="text-navy break-all">{resume.name}</strong> : prefill.data.hasResume ? 'Using the resume on your profile. Click to upload a different one.' : 'Click to upload your resume'}
                <span className="block text-xs text-gray-400">PDF, DOC or DOCX, up to {MAX_RESUME_MB} MB</span>
              </span>
              <input type="file" accept=".pdf,.doc,.docx" className="sr-only" aria-label="Upload resume" onChange={(e) => { setResume(e.target.files?.[0] ?? null); setErrors((er) => ({ ...er, resume: undefined })); }} />
            </label>
            {errors.resume && <p className="text-xs text-red-600 mt-1.5">{errors.resume}</p>}
          </Card>

          <div className="flex justify-end gap-2">
            <Btn type="button" v="outline" onClick={() => navigate({ to: `/candidate/recruitment/jobs/${jobId}` as never })}>Cancel</Btn>
            <Btn type="submit" loading={apply.isPending}>Submit application</Btn>
          </div>
        </form>
      )}
    </CandidateShell>
  );
}
