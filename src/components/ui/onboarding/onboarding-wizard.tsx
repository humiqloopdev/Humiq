// src/components/ui/onboarding/onboarding-wizard.tsx
// The candidate's seven-step onboarding form, opened after they acknowledge the invitation.
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check, CheckCircle2, Clock, Lock, ShieldCheck } from 'lucide-react';
import { Alert, Btn, Card, LoadingState } from '@/components/ui/common';
import { Brand } from '@/components/ui/layout/public-nav';
import { apiErrorMessage, cn } from '@/lib/utils';
import { CandidateOnboardingAPI, SECTIONS, fieldErrors, fmtDate, inviteToken, onboardingSession, type CandidateOnboarding, type Section } from '@/api/onboarding/onboardingApi';
import { Fact, OnbStatusBadge } from './onboarding-parts';
import { AddressStep, DocumentsStep, ExperienceStep, FamilyStep, JoiningStep, PersonalStep, type StepProps } from './wizard-steps';

const KEY = ['onboarding', 'me'];
const STEP_LABELS = [...SECTIONS.map((s) => s.label), 'Review & Submit'];
const REVIEW = SECTIONS.length; // index of the final step

/** Page chrome for everything a candidate sees before they have an account: no app navigation, just the brand. */
export function OnbPublicLayout({ children, company }: { children: ReactNode; company?: string }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-navy-lt flex flex-col">
      <header className="h-16 bg-white border-b border-gray-100 flex items-center justify-between px-4 sm:px-8">
        <Brand />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-500"><ShieldCheck size={14} className="text-green shrink-0" /><span className="hidden sm:inline">{company ? `${company} · ` : ''}</span>Secure onboarding</span>
      </header>
      <main className="flex-1 px-3 sm:px-4 py-6 sm:py-10">{children}</main>
    </div>
  );
}

function Stepper({ step, data, onGo }: { step: number; data: CandidateOnboarding; onGo: (i: number) => void }) {
  const done = (i: number) => (i < REVIEW ? data.completedSections.includes(SECTIONS[i].key) : false);
  const doneCount = data.completedSections.length;
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between text-xs mb-2">
        <span className="font-semibold text-navy">Step {step + 1} of {STEP_LABELS.length}</span>
        <span className="text-gray-400">{doneCount} of {SECTIONS.length} sections complete</span>
      </div>
      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mb-4"><div className="h-full bg-green transition-all" style={{ width: `${(doneCount / SECTIONS.length) * 100}%` }} /></div>
      <nav aria-label="Onboarding steps" className="flex gap-1.5 overflow-x-auto pb-1">
        {STEP_LABELS.map((label, i) => {
          const locked = i < REVIEW && !data.editableSections.includes(SECTIONS[i].key);
          return (
            <button
              key={label} type="button" onClick={() => onGo(i)} aria-current={i === step ? 'step' : undefined}
              className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all',
                i === step ? 'bg-navy text-white' : done(i) ? 'bg-green text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200')}
            >
              {done(i) && i !== step ? <Check size={12} strokeWidth={3} /> : locked && i !== step ? <Lock size={11} /> : <span className="opacity-70">{i + 1}</span>}
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function ReviewStep({ data, errors, onGo, onPrev, onSubmitted }: { data: CandidateOnboarding; errors: Record<string, string>; onGo: (i: number) => void; onPrev: () => void; onSubmitted: () => void }) {
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>(errors);
  const { personal: p, address: a, joining: j } = data;
  const line = (x: typeof a.present) => [x.line1, x.line2, x.city, x.state, x.country, x.postalCode].filter(Boolean).join(', ');
  const doc = (c: string, slot?: number) => data.documents.find((d) => d.category === c && (slot === undefined || d.slot === slot));
  const sectionOf = (k: string): number => (k === 'declaration' ? REVIEW : /^(mobile|altMobile|dateOfBirth|nationality|maritalStatus)$/.test(k) ? 0 : /^(present|permanent)\./.test(k) ? 2 : /^experience(\.|$)/.test(k) ? 3 : /^(documents|experienceCertificate|payslip)/.test(k) ? 4 : 5);

  const submit = async () => {
    setBusy(true); setError(''); setProblems({});
    try {
      await CandidateOnboardingAPI.submit(declared);
      onSubmitted();
    } catch (e) {
      setProblems(fieldErrors(e));
      setError(apiErrorMessage(e, 'Could not submit. Please try again.'));
    } finally { setBusy(false); }
  };

  const Block = ({ title, i, children }: { title: string; i: number; children: ReactNode }) => (
    <Card flat className="mb-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-navy">{title}</h3>
        <button type="button" onClick={() => onGo(i)} className="text-xs font-semibold text-green hover:underline">{data.editableSections.includes(SECTIONS[i].key) ? 'Edit' : 'View'}</button>
      </div>
      {children}
    </Card>
  );
  const bad = Object.entries(problems).filter(([k]) => k !== 'declaration');

  return (
    <>
      <div className="mb-6"><h2 className="font-display text-xl font-extrabold text-navy">Review & Submit</h2><p className="text-sm text-gray-400 mt-1">Check everything below. You can edit any section before you submit.</p></div>
      {error && <div className="mb-4"><Alert v="error">{error}</Alert></div>}
      {bad.length > 0 && (
        <div className="mb-4"><Alert v="warning">
          <ul className="list-disc pl-4 space-y-0.5">{bad.slice(0, 8).map(([k, m]) => <li key={k}>{m} <button type="button" className="font-semibold underline" onClick={() => onGo(sectionOf(k))}>Fix</button></li>)}</ul>
        </Alert></div>
      )}
      <Block title="Personal information" i={0}><div className="grid sm:grid-cols-3 gap-3">
        <Fact label="Name" value={`${p.firstName} ${p.lastName}`} /><Fact label="Email" value={p.email} /><Fact label="Mobile" value={p.mobile} />
        <Fact label="Alternative mobile" value={p.altMobile} /><Fact label="Date of birth" value={fmtDate(p.dateOfBirth)} /><Fact label="Nationality" value={p.nationality} />
        <Fact label="Marital status" value={p.maritalStatus} /><Fact label="Gender" value={p.gender} />
      </div></Block>
      <Block title="Family details" i={1}>
        {data.family.length === 0 ? <p className="text-sm text-gray-400">No family members added.</p> : data.family.map((m, k) => (
          <div key={k} className="grid sm:grid-cols-3 gap-3 py-2 border-t first:border-0 border-gray-100"><Fact label="Name" value={m.fullName} /><Fact label="Relationship" value={m.relationship} /><Fact label="Contact" value={m.contact} /></div>
        ))}
      </Block>
      <Block title="Address" i={2}><div className="grid sm:grid-cols-2 gap-3"><Fact label="Present address" value={line(a.present)} /><Fact label="Permanent address" value={a.permanent.sameAsPresent ? 'Same as present address' : line(a.permanent)} /></div></Block>
      <Block title="Previous employment" i={3}>
        {data.isFresher ? <p className="text-sm text-gray-500">Fresher / no previous employment.</p> : data.experience.map((x, k) => (
          <div key={k} className="grid sm:grid-cols-3 gap-3 py-2 border-t first:border-0 border-gray-100"><Fact label="Company" value={x.companyName} /><Fact label="Title" value={x.jobTitle} /><Fact label="Period" value={`${fmtDate(x.startDate)} – ${x.endDate ? fmtDate(x.endDate) : 'Present'}`} /></div>
        ))}
      </Block>
      <Block title="Documents" i={4}>
        {data.isFresher ? <p className="text-sm text-gray-500">Not applicable for freshers.</p> : (
          <div className="grid sm:grid-cols-2 gap-3">
            <Fact label="Experience certificate" value={doc('EXPERIENCE_CERTIFICATE')?.fileName ?? 'Missing'} />
            <Fact label="Payslips" value={`${data.documents.filter((d) => d.category === 'PAYSLIP').length} of 6 uploaded`} />
            <Fact label="Relieving letter" value={doc('RELIEVING_LETTER')?.fileName} />
            <Fact label="Supporting documents" value={String(data.documents.filter((d) => d.category === 'SUPPORTING').length)} />
          </div>
        )}
      </Block>
      <Block title="Joining details" i={5}><div className="grid sm:grid-cols-3 gap-3">
        <Fact label="Proposed joining date" value={fmtDate(j.proposedJoiningDate)} /><Fact label="Preferred date" value={fmtDate(j.preferredJoiningDate)} /><Fact label="Notice period" value={j.noticePeriod} />
        <Fact label="Employment status" value={j.employmentStatus} /><Fact label="Relocation" value={j.relocationRequired === null ? '' : j.relocationRequired ? 'Yes' : 'No'} /><Fact label="Preferred location" value={j.preferredLocation} />
      </div></Block>

      <Card flat className="mb-4">
        <label className="flex items-start gap-3 text-sm text-gray-700 cursor-pointer">
          <input type="checkbox" className="mt-0.5 w-4 h-4 accent-green" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
          I confirm that the information and documents provided by me are accurate and complete to the best of my knowledge.
        </label>
        {problems.declaration && <p className="text-xs text-red-600 mt-2">{problems.declaration}</p>}
        <p className="text-xs text-gray-400 mt-4"><b className="text-gray-500">Privacy and consent:</b> {data.companyName} will use these details only for employment and onboarding purposes. They are stored securely, visible only to authorised HR staff, and kept for as long as the law and the company's retention policy require. By submitting you consent to this use.</p>
      </Card>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
        <Btn v="outline" onClick={onPrev} disabled={busy}>← Previous</Btn>
        <Btn v="primary" sz="lg" loading={busy} disabled={!declared} onClick={() => void submit()}>SUBMIT ONBOARDING DETAILS</Btn>
      </div>
    </>
  );
}

/** What the candidate sees once the form is no longer editable. */
function StatusScreen({ data }: { data: CandidateOnboarding }) {
  const s = data.status;
  const cfg = s === 'APPROVED' ? { icon: <CheckCircle2 size={36} />, tone: 'text-green', title: 'Your onboarding is approved', body: `Welcome to ${data.companyName}! Your details have been verified.` }
    : s === 'REJECTED' ? { icon: <Clock size={36} />, tone: 'text-red', title: 'Your onboarding was not approved', body: 'The HR team will contact you with more information.' }
    : { icon: <Clock size={36} />, tone: 'text-blue', title: 'Submitted for HR review', body: 'Thank you. Our HR team is reviewing your details and will contact you about the next steps. We will email you if anything needs to be corrected.' };
  return (
    <Card className="text-center max-w-xl mx-auto">
      <div className={cn('mx-auto mb-3 w-fit', cfg.tone)}>{cfg.icon}</div>
      <h1 className="font-display text-2xl font-extrabold text-navy">{cfg.title}</h1>
      <p className="text-sm text-gray-500 mt-2">{cfg.body}</p>
      <div className="mt-5 flex justify-center"><OnbStatusBadge status={s} /></div>
      <div className="mt-6 grid sm:grid-cols-2 gap-4 text-left">
        {data.submissionReference && <Fact label="Submission reference" value={data.submissionReference} />}
        <Fact label="Position" value={data.position} />
        <Fact label="Proposed joining date" value={fmtDate(data.joining.proposedJoiningDate)} />
        {data.confirmedJoiningDate && <Fact label="Confirmed joining date" value={<b className="text-green">{fmtDate(data.confirmedJoiningDate)}</b>} />}
      </div>
    </Card>
  );
}

export function OnboardingWizard() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hasSession = !!onboardingSession.get() || !!inviteToken.get();
  // Opening the same link elsewhere replaces this session. If that happened, quietly sign back in with the link
  // this tab already holds rather than sending the candidate back to their email.
  const loadMe = async () => {
    try {
      return await CandidateOnboardingAPI.me();
    } catch (e) {
      const link = inviteToken.get();
      if ((e as { response?: { status?: number } })?.response?.status === 401 && link) {
        onboardingSession.set((await CandidateOnboardingAPI.acknowledge(link)).sessionToken);
        return CandidateOnboardingAPI.me();
      }
      throw e;
    }
  };
  const { data, isLoading, error } = useQuery({ queryKey: KEY, queryFn: loadMe, enabled: hasSession, retry: false, refetchOnWindowFocus: false });

  // The link can no longer open the form (expired, replaced by a newer one, or the onboarding is finished):
  // its own page explains why and offers the right next step.
  const backToLink = !!error && !!inviteToken.get();
  useEffect(() => { if (backToLink) void navigate({ to: '/employee-onboarding/$token', params: { token: inviteToken.get()! }, replace: true }); }, [backToLink, navigate]);

  const [step, setStep] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ v: 'error' | 'success'; text: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  // Each step reports its form values here; they are saved as a draft when the candidate moves to another step.
  const live = useRef<{ section: Section; body: unknown } | null>(null);
  const baseline = useRef<Record<string, string>>({});
  const register = useCallback((section: Section, body: unknown) => {
    live.current = { section, body };
    baseline.current[section] ??= JSON.stringify(body);
  }, []);

  const startAt = useMemo(() => {
    if (!data) return 0;
    const next = SECTIONS.findIndex((s) => data.editableSections.includes(s.key) && !data.completedSections.includes(s.key));
    return next === -1 ? REVIEW : next;
  }, [data]);
  const current = step ?? startAt;
  const closed = !!data && data.editableSections.length === 0;

  const refresh = useCallback((next: CandidateOnboarding) => qc.setQueryData(KEY, next), [qc]);

  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      const l = live.current;
      if (l && baseline.current[l.section] !== JSON.stringify(l.body)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const save = useCallback(async (section: Section, body: unknown, draft: boolean): Promise<boolean> => {
    setBusy(true); setErrors({}); setBanner(null);
    try {
      refresh(await CandidateOnboardingAPI.save(section, body, draft));
      baseline.current[section] = JSON.stringify(body);
      if (draft) setBanner({ v: 'success', text: 'Draft saved. You can come back to finish later using your onboarding link.' });
      return true;
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 401) { onboardingSession.clear(); void qc.invalidateQueries({ queryKey: KEY }); }
      setErrors(fieldErrors(e));
      setBanner({ v: 'error', text: apiErrorMessage(e, 'Could not save. Please try again.') });
      return false;
    } finally { setBusy(false); }
  }, [qc, refresh]);

  const scrollTop = () => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /** Moves to another step, saving the current one as a draft first so nothing typed is lost. */
  const go = useCallback(async (i: number) => {
    const l = live.current;
    if (data && l && current < REVIEW && data.editableSections.includes(l.section) && baseline.current[l.section] !== JSON.stringify(l.body)) {
      if (!(await save(l.section, l.body, true))) return;
    }
    live.current = null;
    setErrors({}); setBanner(null);
    setStep(Math.max(0, Math.min(REVIEW, i)));
    scrollTop();
  }, [data, current, save]);

  const onSave = useCallback(async (section: Section, body: unknown, draft: boolean) => {
    const ok = await save(section, body, draft);
    if (ok && !draft) { live.current = null; setStep(Math.min(REVIEW, SECTIONS.findIndex((s) => s.key === section) + 1)); scrollTop(); }
    return ok;
  }, [save]);

  if (!hasSession || !!error) {
    return (
      <OnbPublicLayout>
        <Card className="max-w-xl mx-auto text-center">
          <h1 className="font-display text-xl font-extrabold text-navy">Please open your onboarding link</h1>
          <p className="text-sm text-gray-500 mt-2">For your security, the onboarding form opens from the link in your invitation email. Open that email and click <b>Complete Your Onboarding</b>. Your saved progress will be there.</p>
        </Card>
      </OnbPublicLayout>
    );
  }
  if (isLoading || !data) return <OnbPublicLayout><LoadingState msg="Loading your onboarding…" /></OnbPublicLayout>;

  const stepProps: StepProps = {
    // A changed document makes any earlier "missing document" message out of date.
    data, busy, errors, onSave, onRefresh: (next) => { refresh(next); setErrors({}); setBanner(null); }, register,
    locked: current < REVIEW && !data.editableSections.includes(SECTIONS[current].key),
    onPrev: current > 0 ? () => void go(current - 1) : undefined,
  };

  if (closed && data.status !== 'ACKNOWLEDGED') {
    return <OnbPublicLayout company={data.companyName}><StatusScreen data={data} /></OnbPublicLayout>;
  }

  return (
    <OnbPublicLayout company={data.companyName}>
      <div ref={top} className="max-w-3xl mx-auto scroll-mt-4">
        <div className="mb-5">
          <h1 className="font-display text-2xl font-extrabold text-navy">Employee onboarding</h1>
          <p className="text-sm text-gray-500">{data.position} at {data.companyName} · Reference <b className="text-navy">{data.referenceId}</b></p>
        </div>
        {(data.status === 'CORRECTIONS_REQUIRED' || data.status === 'PENDING_DOCUMENTS') && (
          <div className="mb-5"><Alert v="warning">
            <b>HR asked you to update a few things.</b> Only the sections marked below are open for editing.
            <ul className="mt-1 list-disc pl-4">{data.corrections.map((c, i) => <li key={i}>{c.section ? <b className="capitalize">{c.section}: </b> : null}{c.comment}</li>)}</ul>
          </Alert></div>
        )}
        <Stepper step={current} data={data} onGo={(i) => void go(i)} />
        <Card>
          {banner && <div className="mb-5"><Alert v={banner.v}>{banner.text}</Alert></div>}
          {current === 0 && <PersonalStep key="p" {...stepProps} />}
          {current === 1 && <FamilyStep key="f" {...stepProps} />}
          {current === 2 && <AddressStep key="a" {...stepProps} />}
          {current === 3 && <ExperienceStep key="e" {...stepProps} />}
          {current === 4 && <DocumentsStep key="d" {...stepProps} />}
          {current === 5 && <JoiningStep key="j" {...stepProps} />}
          {current === REVIEW && <ReviewStep key="r" data={data} errors={errors} onGo={(i) => void go(i)} onPrev={() => void go(REVIEW - 1)} onSubmitted={() => { void qc.invalidateQueries({ queryKey: KEY }); scrollTop(); void navigate({ to: '/employee-onboarding/form' }); }} />}
        </Card>
      </div>
    </OnbPublicLayout>
  );
}
