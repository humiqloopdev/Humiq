// src/components/ui/recruitment/job-form-page.tsx
// Create / edit a job. Same look as the New Interview generator: describe the role, and AI drafts the description and responsibilities.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Loader2, RefreshCw, Save, Send, Sparkles } from 'lucide-react';
import { Alert, Btn, Card, Input, Textarea } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { useGenerateJobContent, useJob, useSaveJob } from '@/api/recruitment/useRecruitment';
import type { EmploymentType, ExperienceLevel, GeneratedJobContent, Job, JobFormInput, WorkMode } from '@/api/recruitment/recruitmentApi';
import { toast } from '@/store/toastStore';
import { apiErrorMessage, cn } from '@/lib/utils';
import { EMPLOYMENT_LABEL, LEVEL_LABEL, Select, Skeleton, SkillInput, WORK_MODE_LABEL } from './recruitment-parts';

const EMPTY: JobFormInput = {
  title: '', companyName: '', department: '', category: '', employmentType: 'FULL_TIME', workMode: '', location: '', experienceLevel: '',
  minExperience: '', maxExperience: '', requiredSkills: [], preferredSkills: [], description: '', responsibilities: '', qualifications: '',
  openings: '1', rateFrom: '', rateTo: '', salaryCurrency: 'USD', salaryPeriod: 'YEAR', deadline: '',
};

const fromJob = (j: Job): JobFormInput => ({
  title: j.title, companyName: j.companyName ?? '', department: j.department ?? '', category: j.category ?? '', employmentType: j.employmentType,
  workMode: j.workMode ?? '', location: j.location ?? '', experienceLevel: j.experienceLevel, minExperience: j.minExperience?.toString() ?? '', maxExperience: j.maxExperience?.toString() ?? '',
  requiredSkills: j.requiredSkills, preferredSkills: j.preferredSkills, description: j.description, responsibilities: j.responsibilities ?? '', qualifications: j.qualifications ?? '',
  openings: String(j.openings), rateFrom: j.salaryFrom ? String(j.salaryFrom) : '', rateTo: j.salaryTo ? String(j.salaryTo) : '', salaryCurrency: j.salaryCurrency, salaryPeriod: j.salaryPeriod,
  deadline: j.deadline ? j.deadline.slice(0, 10) : '',
});

type Errors = Partial<Record<keyof JobFormInput, string>>;

/** Same rules the server applies; checked here first so the user sees every problem at once. */
function validate(f: JobFormInput, publish: boolean): Errors {
  const e: Errors = {};
  if (!f.title.trim()) e.title = 'Job title is required';
  const min = f.minExperience === '' ? null : Number(f.minExperience);
  const max = f.maxExperience === '' ? null : Number(f.maxExperience);
  if (min != null && (Number.isNaN(min) || min < 0)) e.minExperience = 'Enter a number of years';
  if (max != null && (Number.isNaN(max) || max < 0)) e.maxExperience = 'Enter a number of years';
  if (min != null && max != null && max < min) e.maxExperience = 'Must be at least the minimum';
  const from = f.rateFrom === '' ? 0 : Number(f.rateFrom);
  const to = f.rateTo === '' ? 0 : Number(f.rateTo);
  if (from < 0 || Number.isNaN(from)) e.rateFrom = 'Enter a valid amount';
  if (to < 0 || Number.isNaN(to)) e.rateTo = 'Enter a valid amount';
  if (to < from) e.rateTo = 'Must be at least the minimum';
  if (!Number.isInteger(Number(f.openings)) || Number(f.openings) < 1) e.openings = 'At least 1';
  if (publish) {
    if (f.description.trim().length < 30) e.description = 'Add at least 30 characters before publishing';
    if (!f.requiredSkills.length) e.requiredSkills = 'Add at least one required skill';
    if (!f.location.trim() && f.workMode !== 'REMOTE') e.location = 'Add a location, or choose Remote';
    if (f.deadline && new Date(f.deadline).getTime() < Date.now() - 86_400_000) e.deadline = 'The deadline is in the past';
  }
  return e;
}

/** Everything the AI draft depends on. When it changes, the draft is out of date. */
const signature = (f: JobFormInput) => JSON.stringify([f.title.trim(), f.category.trim(), f.experienceLevel, f.minExperience, f.maxExperience, f.requiredSkills, f.preferredSkills]);

const AUTO_DELAY_MS = 1800;

export function JobFormPage({ jobId }: { jobId?: string }) {
  const navigate = useNavigate();
  const existing = useJob(jobId);
  const save = useSaveJob();
  const generate = useGenerateJobContent();
  const [form, setForm] = useState<JobFormInput>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');

  // AI draft state
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<Pick<GeneratedJobContent, 'source' | 'notice'> | null>(null);
  const [draftSig, setDraftSig] = useState<string | null>(null);
  /** True once the user types in a generated field: from then on the AI never overwrites their text on its own. */
  const [edited, setEdited] = useState(false);
  const requestId = useRef(0);
  // When editing, keep showing the skeleton until the saved values are in the form (no flash of an empty form).
  const [ready, setReady] = useState(!jobId);

  useEffect(() => { if (existing.data) { setForm(fromJob(existing.data)); setEdited(true); setReady(true); } }, [existing.data]);

  const set = <K extends keyof JobFormInput>(k: K, v: JobFormInput[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const field = (k: keyof JobFormInput, label: string, extra: Record<string, unknown> = {}) => (
    <Input label={label} value={form[k] as string} error={errors[k]} onChange={(e) => set(k, e.target.value as never)} {...extra} />
  );

  const sig = signature(form);
  const canGenerate = form.title.trim().length >= 3;
  const stale = draftSig !== null && draftSig !== sig;

  const write = async (manual: boolean) => {
    if (!canGenerate) return;
    const id = ++requestId.current;
    const snapshot = sig;
    setWriting(true);
    try {
      const out = await generate.mutateAsync({
        title: form.title, category: form.category, department: form.department, experienceLevel: form.experienceLevel, minExperience: form.minExperience,
        maxExperience: form.maxExperience, skills: form.requiredSkills, preferredSkills: form.preferredSkills, employmentType: form.employmentType, workMode: form.workMode,
      });
      if (id !== requestId.current) return; // a newer request replaced this one
      setForm((f) => ({ ...f, description: out.description, responsibilities: out.responsibilities, qualifications: out.qualifications }));
      setErrors((e) => ({ ...e, description: undefined }));
      setDraft({ source: out.source, notice: out.notice });
      setDraftSig(snapshot);
      setEdited(false);
      if (manual) toast.success(out.source === 'ai' ? 'Job description and responsibilities generated.' : 'Draft created from your inputs.');
    } catch (e) {
      if (id === requestId.current) toast.error(apiErrorMessage(e, 'Could not generate the job content.'));
    } finally {
      if (id === requestId.current) setWriting(false);
    }
  };

  // Auto-fill: once the title (and whatever else is entered) settles for a moment, draft the text. Only for a new job, and never over the user's own edits.
  useEffect(() => {
    if (jobId || !canGenerate || edited || draftSig === sig) return;
    const t = setTimeout(() => { void write(false); }, AUTO_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, edited, jobId, canGenerate]);

  const submit = async (publish: boolean) => {
    setFormError('');
    const errs = validate(form, publish);
    setErrors(errs);
    if (Object.keys(errs).length) { setFormError('Please fix the highlighted fields.'); return; }
    try {
      const job = await save.mutateAsync({ id: jobId, form, publish });
      toast.success(publish ? 'Job published. It is now live on the job board for candidates.' : 'Draft saved.');
      void navigate({ to: '/employer/recruitment/jobs/$jobId', params: { jobId: job.id } });
    } catch (err) {
      const msg = apiErrorMessage(err);
      setFormError(msg);
      toast.error(msg);
    }
  };

  const loading = !!jobId && (existing.isLoading || (!ready && !existing.isError));
  const isLive = existing.data?.status === 'PUBLISHED';
  const aiText = (k: 'description' | 'responsibilities' | 'qualifications') => (e: React.ChangeEvent<HTMLTextAreaElement>) => { set(k, e.target.value); setEdited(true); };

  return (
    <EmployerShell>
      <div className="max-w-3xl mx-auto">
        <button onClick={() => navigate({ to: '/employer/recruitment/jobs' })} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-navy mb-3 cursor-pointer"><ArrowLeft size={15} /> All jobs</button>
        <h1 className="text-3xl font-display font-bold text-navy">{jobId ? 'Edit job' : 'Create Job'}</h1>
        <p className="text-sm text-gray-500 mt-1 mb-6">{existing.data?.jobCode ? `Job ID ${existing.data.jobCode}. ` : 'The Job ID is created when you save. '}Enter the role and let AI write the description for you.</p>

        {loading ? (
          <div className="space-y-4"><Skeleton className="h-64 w-full" /><Skeleton className="h-64 w-full" /></div>
        ) : existing.isError ? (
          <Alert v="error">Could not load this job.</Alert>
        ) : (
          <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void submit(isLive); }} noValidate>
            {formError && <Alert v="error">{formError}</Alert>}

            {/* 1. Describe the role */}
            <Card>
              <h2 className="flex items-center gap-2 text-xl font-display font-bold text-navy"><Sparkles size={20} />AI Job Post Generator</h2>
              <p className="text-sm text-gray-500 mt-1">Enter the job title, category, experience and skills. AI writes the job description, roles and responsibilities and qualifications.</p>
              <div className="space-y-5 mt-5">
                {field('title', 'Job title *', { placeholder: 'e.g. Senior Backend Engineer', autoFocus: !jobId })}
                {field('category', 'Job category', { placeholder: 'e.g. Software Development' })}
                <Select label="Experience level" value={form.experienceLevel} placeholder="Not specified" onChange={(v) => set('experienceLevel', v as ExperienceLevel)} options={(Object.keys(LEVEL_LABEL) as ExperienceLevel[]).map((v) => ({ value: v, label: LEVEL_LABEL[v] }))} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {field('minExperience', 'Minimum experience (years)', { type: 'number', min: 0, step: 0.5 })}
                  {field('maxExperience', 'Maximum experience (years)', { type: 'number', min: 0, step: 0.5 })}
                </div>
                <SkillInput label="Required skills *" value={form.requiredSkills} onChange={(v) => set('requiredSkills', v)} error={errors.requiredSkills} hint="Shown to candidates, and used to write the job and its AI interview." />
                <SkillInput label="Preferred skills" value={form.preferredSkills} onChange={(v) => set('preferredSkills', v)} />
                <Btn type="button" v="primary" sz="lg" block loading={writing} disabled={!canGenerate} icon={<Sparkles size={15} />} onClick={() => void write(true)}>
                  {writing ? 'Writing…' : draft ? 'Regenerate with AI' : 'Generate job description'}
                </Btn>
                {!canGenerate && <p className="text-xs text-gray-400 -mt-3 text-center">Type a job title and the description fills in automatically.</p>}
              </div>
            </Card>

            {/* 2. The generated text (editable) */}
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display font-bold text-navy text-lg">Job content</h2>
                {writing ? (
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-green" role="status"><Loader2 size={14} className="animate-spin" />AI is writing…</span>
                ) : draft ? (
                  <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', draft.source === 'ai' ? 'bg-green-xlt text-green-dk' : 'bg-amber-lt text-amber')}>
                    {draft.source === 'ai' ? <><Sparkles size={12} />AI-generated draft</> : 'Basic draft (AI unavailable)'}
                  </span>
                ) : null}
              </div>

              {draft?.source === 'template' && (
                <div className="mt-3"><Alert v="warning">The AI service could not be used: {draft.notice ?? 'it is unavailable'}. We built a basic draft from your inputs instead. Edit it, or click Regenerate once AI is available.</Alert></div>
              )}
              {stale && !writing && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue/20 bg-blue-lt px-3 py-2.5 text-xs text-blue">
                  <span>You changed the role details{edited ? ' after editing the text' : ''}. {edited ? 'Regenerate to update it (your edits will be replaced).' : 'The text will update automatically.'}</span>
                  {edited && <button type="button" onClick={() => void write(true)} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"><RefreshCw size={12} />Regenerate</button>}
                </div>
              )}

              <div className="space-y-4 mt-4">
                <div className={cn('relative', writing && 'opacity-60')} aria-busy={writing}>
                  <Textarea label="Job description *" rows={7} value={form.description} error={errors.description} onChange={aiText('description')} disabled={writing} placeholder="Filled in by AI once you enter the job title, or write your own." />
                </div>
                <div className={cn(writing && 'opacity-60')}>
                  <Textarea label="Roles and responsibilities" rows={7} value={form.responsibilities} onChange={aiText('responsibilities')} disabled={writing} placeholder="One responsibility per line" />
                </div>
                <div className={cn(writing && 'opacity-60')}>
                  <Textarea label="Educational qualifications" rows={4} value={form.qualifications} onChange={aiText('qualifications')} disabled={writing} />
                </div>
              </div>
              <p className="text-xs text-gray-400 mt-3">AI drafts can contain mistakes. Review and edit before you publish.</p>
            </Card>

            {/* 3. Details */}
            <Card>
              <h2 className="font-display font-bold text-navy text-lg mb-4">Job details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {field('companyName', 'Company name', { placeholder: 'Defaults to your company profile' })}
                {field('department', 'Department', { placeholder: 'e.g. Engineering' })}
                <Select label="Employment type" value={form.employmentType} onChange={(v) => set('employmentType', v as EmploymentType)} options={(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'] as EmploymentType[]).map((v) => ({ value: v, label: EMPLOYMENT_LABEL[v] }))} />
                <Select label="Work mode" value={form.workMode} placeholder="Select work mode" onChange={(v) => set('workMode', v as WorkMode)} options={(Object.keys(WORK_MODE_LABEL) as WorkMode[]).map((v) => ({ value: v, label: WORK_MODE_LABEL[v] }))} />
                {field('location', 'Job location', { placeholder: 'e.g. Bengaluru, India' })}
                {field('openings', 'Number of openings', { type: 'number', min: 1 })}
                <Select label="Currency" value={form.salaryCurrency} onChange={(v) => set('salaryCurrency', v)} options={['USD', 'INR', 'EUR', 'GBP'].map((v) => ({ value: v, label: v }))} />
                <Select label="Salary period" value={form.salaryPeriod} onChange={(v) => set('salaryPeriod', v)} options={[{ value: 'YEAR', label: 'Per year' }, { value: 'MONTH', label: 'Per month' }, { value: 'HOUR', label: 'Per hour' }]} />
                {field('rateFrom', 'Salary from', { type: 'number', min: 0 })}
                {field('rateTo', 'Salary to', { type: 'number', min: 0 })}
                <div className="sm:col-span-2">{field('deadline', 'Application deadline', { type: 'date' })}</div>
              </div>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-3 sticky bottom-0 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-gray-50/90 backdrop-blur">
              <p className="text-xs text-gray-400 max-w-sm">{isLive ? 'This job is live. Saving updates it on the job board immediately.' : 'A draft is private. Publishing puts the job on the job board and prepares its AI interview.'}</p>
              <div className="flex gap-2">
                {isLive ? (
                  <Btn type="submit" icon={<Save size={15} />} loading={save.isPending}>Save changes</Btn>
                ) : (
                  <>
                    <Btn type="button" v="outline" icon={<Save size={15} />} disabled={save.isPending || writing} onClick={() => void submit(false)}>Save as draft</Btn>
                    <Btn type="button" icon={<Send size={15} />} loading={save.isPending} disabled={writing} onClick={() => void submit(true)}>Publish job</Btn>
                  </>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </EmployerShell>
  );
}
