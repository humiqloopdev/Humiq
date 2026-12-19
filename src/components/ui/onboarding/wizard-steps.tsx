// src/components/ui/onboarding/wizard-steps.tsx
// The form steps of the candidate onboarding wizard. Every step keeps its own draft in local state; the wizard
// owns saving, navigation and the error messages the API sends back.
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Camera, Eye, FileText, Lock, Plus, RefreshCw, Trash2, Upload, UserRound } from 'lucide-react';
import { Alert, Btn, Input, Seg, Textarea } from '@/components/ui/common';
import { cn } from '@/lib/utils';
import {
  CandidateOnboardingAPI, fmtSize,
  type CandidateOnboarding, type DocCategory, type Employment, type FamilyMember, type Joining, type OnboardingDoc, type Personal, type Section,
} from '@/api/onboarding/onboardingApi';
import { DatePicker, DocumentPreview, SelectField } from './onboarding-parts';

export interface StepProps {
  data: CandidateOnboarding;
  locked: boolean;
  busy: boolean;
  errors: Record<string, string>;
  /** Saves the step. Resolves true when the save went through. */
  onSave: (section: Section, body: unknown, draft: boolean) => Promise<boolean>;
  onPrev?: () => void;
  onRefresh: (next: CandidateOnboarding) => void;
  /** Reports the step's current form values so the wizard can save a draft when the candidate navigates away. */
  register: (section: Section, body: unknown) => void;
}

export function StepFooter({ onPrev, onDraft, onNext, busy, locked, nextLabel = 'Save & Continue' }: { onPrev?: () => void; onDraft?: () => void; onNext: () => void; busy: boolean; locked: boolean; nextLabel?: string }) {
  return (
    <div className="mt-8 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 pt-5">
      <div>{onPrev && <Btn v="outline" onClick={onPrev} disabled={busy}>← Previous</Btn>}</div>
      <div className="flex flex-col sm:flex-row gap-3">
        {!locked && onDraft && <Btn v="ghost" onClick={onDraft} disabled={busy}>Save as Draft</Btn>}
        <Btn v="primary" loading={busy} onClick={onNext}>{locked ? 'Next →' : `${nextLabel} →`}</Btn>
      </div>
    </div>
  );
}

const Title = ({ title, sub }: { title: string; sub: string }) => (
  <div className="mb-6"><h2 className="font-display text-xl font-extrabold text-navy">{title}</h2><p className="text-sm text-gray-400 mt-1">{sub}</p></div>
);
const LockedNote = ({ show }: { show: boolean }) => show ? <div className="mb-5"><Alert v="info"><span className="inline-flex items-center gap-2"><Lock size={14} /> This section is not open for editing right now.</span></Alert></div> : null;
const Grid = ({ children }: { children: ReactNode }) => <div className="grid sm:grid-cols-2 gap-4">{children}</div>;
const today = () => new Date().toISOString().slice(0, 10);

/* ── 1. Personal ── */
export function PersonalStep({ data, locked, busy, errors, onSave, onRefresh, register }: StepProps) {
  const [f, setF] = useState<Personal>(data.personal);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof Personal) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const body = { mobile: f.mobile, altMobile: f.altMobile, dateOfBirth: f.dateOfBirth, gender: f.gender, nationality: f.nationality, maritalStatus: f.maritalStatus };
  register('personal', body);

  useEffect(() => {
    let url: string | null = null;
    if (data.personal.hasPhoto) CandidateOnboardingAPI.fileUrl('/me/photo').then((u) => { url = u; setPhotoUrl(u); }).catch(() => setPhotoUrl(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [data.personal.hasPhoto]);

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    setPhotoError('');
    if (file.size > 2 * 1024 * 1024) return setPhotoError('The photograph must be 2 MB or smaller.');
    try { onRefresh(await CandidateOnboardingAPI.uploadPhoto(file)); } catch { setPhotoError('Upload a JPG or PNG image.'); }
  };

  return (
    <>
      <Title title="Personal Information" sub="Your name and email come from your application, so you do not need to enter them again." />
      <LockedNote show={locked} />
      <div className="flex items-center gap-4 mb-6">
        <div className="w-20 h-20 rounded-full bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center text-gray-300">
          {photoUrl ? <img src={photoUrl} alt="Your profile" className="w-full h-full object-cover" /> : <UserRound size={34} />}
        </div>
        <div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          <Btn v="outline" sz="sm" icon={<Camera size={14} />} disabled={locked} onClick={() => fileRef.current?.click()}>{photoUrl ? 'Change photograph' : 'Add photograph (optional)'}</Btn>
          <p className="text-xs text-gray-400 mt-1">JPG or PNG, up to 2 MB.</p>
          {photoError && <p className="text-xs text-red-600 mt-1">{photoError}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <Grid>
          <Input label="First name" value={f.firstName} disabled hint="Taken from your candidate record" />
          <Input label="Last name" value={f.lastName} disabled />
        </Grid>
        <Input label="Email ID" value={f.email} disabled hint="Your sign-in email cannot be changed" />
        <Grid>
          <Input label="Mobile number" type="tel" required value={f.mobile} onChange={set('mobile')} error={errors.mobile} disabled={locked} placeholder="+91 98765 43210" />
          <Input label="Alternative mobile number" type="tel" value={f.altMobile} onChange={set('altMobile')} error={errors.altMobile} disabled={locked} />
        </Grid>
        <Grid>
          <Input label="Date of birth" type="date" required max={today()} value={f.dateOfBirth} onChange={set('dateOfBirth')} error={errors.dateOfBirth} disabled={locked} />
          <SelectField label="Gender (optional)" value={f.gender} onChange={set('gender')} disabled={locked}>
            <option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Other</option>
          </SelectField>
        </Grid>
        <Grid>
          <Input label="Nationality" required value={f.nationality} onChange={set('nationality')} error={errors.nationality} disabled={locked} />
          <SelectField label="Marital status" value={f.maritalStatus} onChange={set('maritalStatus')} error={errors.maritalStatus} disabled={locked}>
            <option value="">Select…</option><option>Single</option><option>Married</option><option>Divorced</option><option>Widowed</option><option>Prefer not to say</option>
          </SelectField>
        </Grid>
      </div>
      <StepFooter busy={busy} locked={locked} onDraft={() => void onSave('personal', body, true)} onNext={() => void onSave('personal', body, false)} />
    </>
  );
}

/* ── 2. Family ── */
const RELATIONS = ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other'];
const blankMember = (): FamilyMember => ({ fullName: '', relationship: '', dateOfBirth: '', contact: '', occupation: '' });

export function FamilyStep({ data, locked, busy, errors, onSave, onPrev, register }: StepProps) {
  const [list, setList] = useState<FamilyMember[]>(data.family);
  register('family', { members: list });
  const update = (i: number, patch: Partial<FamilyMember>) => setList(list.map((m, x) => (x === i ? { ...m, ...patch } : m)));
  return (
    <>
      <Title title="Family Details" sub="Add the family members you want to list. You can add as many as you need." />
      <LockedNote show={locked} />
      {list.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 text-center text-sm text-gray-500 mb-4">
          No family members added yet. Use the button below to add one.
        </div>
      )}
      <div className="flex flex-col gap-4">
        {list.map((m, i) => (
          <div key={i} className="rounded-2xl border border-gray-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <b className="text-sm text-navy">Family member {i + 1}</b>
              {!locked && <button type="button" onClick={() => setList(list.filter((_, x) => x !== i))} className="flex items-center gap-1 text-xs font-semibold text-red hover:underline"><Trash2 size={13} /> Remove</button>}
            </div>
            <Grid>
              <Input label="Full name" value={m.fullName} onChange={(e) => update(i, { fullName: e.target.value })} error={errors[`family.${i}.fullName`]} disabled={locked} />
              <SelectField label="Relationship" value={m.relationship} onChange={(e) => update(i, { relationship: e.target.value })} error={errors[`family.${i}.relationship`]} disabled={locked}>
                <option value="">Select…</option>{RELATIONS.map((r) => <option key={r}>{r}</option>)}
              </SelectField>
              <Input label="Date of birth" type="date" max={today()} value={m.dateOfBirth} onChange={(e) => update(i, { dateOfBirth: e.target.value })} error={errors[`family.${i}.dateOfBirth`]} disabled={locked} />
              <Input label="Contact number (if applicable)" type="tel" value={m.contact} onChange={(e) => update(i, { contact: e.target.value })} error={errors[`family.${i}.contact`]} disabled={locked} />
              <Input label="Occupation (optional)" value={m.occupation} onChange={(e) => update(i, { occupation: e.target.value })} disabled={locked} />
            </Grid>
          </div>
        ))}
      </div>
      {!locked && <div className="mt-4"><Btn v="outline" icon={<Plus size={15} />} onClick={() => setList([...list, blankMember()])}>Add Family Member</Btn></div>}
      <StepFooter onPrev={onPrev} busy={busy} locked={locked} onDraft={() => void onSave('family', { members: list }, true)} onNext={() => void onSave('family', { members: list }, false)} />
    </>
  );
}

/* ── 3. Address ── */
type Addr = CandidateOnboarding['address']['present'];
function AddressFields({ prefix, v, onChange, errors, disabled }: { prefix: string; v: Addr; onChange: (a: Addr) => void; errors: Record<string, string>; disabled: boolean }) {
  const set = (k: keyof Addr) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...v, [k]: e.target.value });
  return (
    <div className="flex flex-col gap-4">
      <Input label="Address line 1" value={v.line1} onChange={set('line1')} error={errors[`${prefix}.line1`]} disabled={disabled} />
      <Input label="Address line 2 (optional)" value={v.line2} onChange={set('line2')} disabled={disabled} />
      <Grid>
        <Input label="City" value={v.city} onChange={set('city')} error={errors[`${prefix}.city`]} disabled={disabled} />
        <Input label="State" value={v.state} onChange={set('state')} error={errors[`${prefix}.state`]} disabled={disabled} />
        <Input label="Country" value={v.country} onChange={set('country')} error={errors[`${prefix}.country`]} disabled={disabled} />
        <Input label="Postal / ZIP code" value={v.postalCode} onChange={set('postalCode')} error={errors[`${prefix}.postalCode`]} disabled={disabled} />
      </Grid>
    </div>
  );
}

export function AddressStep({ data, locked, busy, errors, onSave, onPrev, register }: StepProps) {
  const [present, setPresent] = useState(data.address.present);
  const [permanent, setPermanent] = useState<Addr>(data.address.permanent);
  const [same, setSame] = useState(data.address.permanent.sameAsPresent);
  const body = { present, permanent: same ? { sameAsPresent: true } : { ...permanent, sameAsPresent: false } };
  register('address', body);
  return (
    <>
      <Title title="Address Information" sub="Where you live now, and your permanent address." />
      <LockedNote show={locked} />
      <h3 className="text-sm font-bold text-navy mb-3">Present address</h3>
      <AddressFields prefix="present" v={present} onChange={setPresent} errors={errors} disabled={locked} />
      <div className="flex items-center justify-between mt-8 mb-3">
        <h3 className="text-sm font-bold text-navy">Permanent address</h3>
        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-green" checked={same} disabled={locked} onChange={(e) => setSame(e.target.checked)} />
          Same as present address
        </label>
      </div>
      <AddressFields prefix="permanent" v={same ? present : permanent} onChange={setPermanent} errors={errors} disabled={locked || same} />
      <StepFooter onPrev={onPrev} busy={busy} locked={locked} onDraft={() => void onSave('address', body, true)} onNext={() => void onSave('address', body, false)} />
    </>
  );
}

/* ── 4. Experience ── */
const blankJob = (): Employment => ({ companyName: '', jobTitle: '', employmentType: '', department: '', workLocation: '', startDate: '', endDate: '', lastSalary: '', reasonForLeaving: '', managerName: '', managerContact: '' });

export function ExperienceStep({ data, locked, busy, errors, onSave, onPrev, register }: StepProps) {
  const [fresher, setFresher] = useState(data.isFresher);
  const [items, setItems] = useState<Employment[]>(data.experience);
  const update = (i: number, patch: Partial<Employment>) => setItems(items.map((m, x) => (x === i ? { ...m, ...patch } : m)));
  const body = { isFresher: fresher, items };
  register('experience', body);
  return (
    <>
      <Title title="Experience Details" sub="Your previous employment, most recent first." />
      <LockedNote show={locked} />
      <label className="flex items-center gap-2 text-sm font-semibold text-navy cursor-pointer mb-5">
        <input type="checkbox" className="w-4 h-4 accent-green" checked={fresher} disabled={locked} onChange={(e) => setFresher(e.target.checked)} />
        I am a Fresher / No Previous Employment
      </label>
      {errors.experience && <div className="mb-4"><Alert v="error">{errors.experience}</Alert></div>}
      {fresher ? (
        <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 text-center text-sm text-gray-500">Previous employment details and documents are not required for freshers.</div>
      ) : (
        <>
          <div className="flex flex-col gap-4">
            {items.map((m, i) => {
              const e = (k: string) => errors[`experience.${i}.${k}`];
              return (
                <div key={i} className="rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <b className="text-sm text-navy">Employment {i + 1}</b>
                    {!locked && <button type="button" onClick={() => setItems(items.filter((_, x) => x !== i))} className="flex items-center gap-1 text-xs font-semibold text-red hover:underline"><Trash2 size={13} /> Remove</button>}
                  </div>
                  <Grid>
                    <Input label="Company name" value={m.companyName} onChange={(x) => update(i, { companyName: x.target.value })} error={e('companyName')} disabled={locked} />
                    <Input label="Job title / designation" value={m.jobTitle} onChange={(x) => update(i, { jobTitle: x.target.value })} error={e('jobTitle')} disabled={locked} />
                    <SelectField label="Employment type" value={m.employmentType} onChange={(x) => update(i, { employmentType: x.target.value })} disabled={locked}>
                      <option value="">Select…</option><option>Full-time</option><option>Part-time</option><option>Contract</option><option>Internship</option><option>Freelance</option>
                    </SelectField>
                    <Input label="Department" value={m.department} onChange={(x) => update(i, { department: x.target.value })} disabled={locked} />
                    <Input label="Work location" value={m.workLocation} onChange={(x) => update(i, { workLocation: x.target.value })} disabled={locked} />
                    <Input label="Last drawn salary (annual)" inputMode="decimal" value={m.lastSalary} onChange={(x) => update(i, { lastSalary: x.target.value })} error={e('lastSalary')} disabled={locked} hint="Stored encrypted" />
                    <Input label="Start date" type="date" max={today()} value={m.startDate} onChange={(x) => update(i, { startDate: x.target.value })} error={e('startDate')} disabled={locked} />
                    <Input label="End date" type="date" max={today()} value={m.endDate} onChange={(x) => update(i, { endDate: x.target.value })} error={e('endDate')} disabled={locked} hint="Leave empty if this is your current job" />
                  </Grid>
                  <div className="mt-4"><Input label="Reason for leaving" value={m.reasonForLeaving} onChange={(x) => update(i, { reasonForLeaving: x.target.value })} disabled={locked} /></div>
                  <div className="mt-4"><Grid>
                    <Input label="Reporting manager name (optional)" value={m.managerName} onChange={(x) => update(i, { managerName: x.target.value })} disabled={locked} />
                    <Input label="Reporting manager contact (optional)" value={m.managerContact} onChange={(x) => update(i, { managerContact: x.target.value })} disabled={locked} />
                  </Grid></div>
                </div>
              );
            })}
          </div>
          {!locked && <div className="mt-4"><Btn v="outline" icon={<Plus size={15} />} onClick={() => setItems([...items, blankJob()])}>Add Previous Employment</Btn></div>}
        </>
      )}
      <StepFooter onPrev={onPrev} busy={busy} locked={locked} onDraft={() => void onSave('experience', body, true)} onNext={() => void onSave('experience', body, false)} />
    </>
  );
}

/* ── 5. Documents ── */
function UploadCard({ title, hint, doc, required, disabled, error, onUpload, onRemove, onPreview, note }: {
  title: string; hint?: string; doc?: OnboardingDoc; required?: boolean; disabled: boolean; error?: string; note?: string;
  onUpload: (f: File, progress: (p: number) => void) => Promise<void>; onRemove: () => Promise<void>; onPreview: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [failed, setFailed] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    setFailed('');
    setPct(0);
    try { await onUpload(file, setPct); } catch (e) { setFailed((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Upload failed. Please try again.'); } finally { setPct(null); }
  };
  const replacing = doc?.status === 'REPLACEMENT_REQUESTED';
  const state = failed ? 'failed' : pct !== null ? 'uploading' : replacing ? 'replace' : doc ? 'uploaded' : 'pending';
  const badge = { failed: ['Upload Failed', 'bg-red-lt text-red'], uploading: ['Uploading…', 'bg-blue-lt text-blue'], replace: ['Replacement needed', 'bg-amber-lt text-amber'], uploaded: [doc?.status === 'APPROVED' ? 'Verified' : 'Uploaded', 'bg-green-xlt text-green-dk'], pending: ['Pending', 'bg-gray-100 text-gray-500'] }[state];
  return (
    <div className={cn('rounded-2xl border p-4 bg-white', state === 'replace' || state === 'failed' || error ? 'border-red-300' : 'border-gray-200')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><b className="text-sm text-navy">{title}{required && <span className="text-red"> *</span>}</b>{hint && <p className="text-xs text-gray-400 mt-0.5">{hint}</p>}</div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', badge[1])}>{badge[0]}</span>
      </div>
      {note && <p className="text-xs text-gray-400 mt-2">{note}</p>}
      {doc && (
        <div className="mt-3 flex items-center gap-2 text-sm text-gray-600 min-w-0">
          <FileText size={16} className="text-gray-400 shrink-0" />
          <span className="truncate">{doc.fileName}</span><span className="text-xs text-gray-400 shrink-0">{fmtSize(doc.sizeBytes)}</span>
        </div>
      )}
      {replacing && doc?.reviewNote && <p className="mt-2 rounded-lg bg-amber-lt px-3 py-2 text-xs text-amber">HR: {doc.reviewNote}</p>}
      {pct !== null && <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-green transition-all" style={{ width: `${pct}%` }} /></div>}
      {(failed || error) && <p className="mt-2 text-xs text-red-600">{failed || error}</p>}
      <input ref={ref} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="mt-3 flex flex-wrap gap-2">
        {doc ? (
          <>
            <Btn v="outline" sz="sm" icon={<Eye size={13} />} onClick={onPreview}>Preview</Btn>
            {!disabled && <Btn v="outline" sz="sm" icon={<RefreshCw size={13} />} onClick={() => ref.current?.click()}>Replace</Btn>}
            {!disabled && <Btn v="ghost" sz="sm" icon={<Trash2 size={13} />} onClick={() => void onRemove()}>Remove</Btn>}
          </>
        ) : <Btn v="primary" sz="sm" icon={<Upload size={13} />} disabled={disabled} onClick={() => ref.current?.click()}>Upload</Btn>}
      </div>
    </div>
  );
}

export function DocumentsStep({ data, locked, busy, errors, onSave, onPrev, onRefresh }: StepProps) {
  const [preview, setPreview] = useState<OnboardingDoc | null>(null);
  const max = data.config.maxFileMb;
  const find = (c: DocCategory, slot = 1) => data.documents.find((d) => d.category === c && d.slot === slot);
  const supporting = data.documents.filter((d) => d.category === 'SUPPORTING');
  const na = data.isFresher;

  const upload = (category: DocCategory, slot?: number) => async (file: File, progress: (p: number) => void) => {
    if (file.size > max * 1024 * 1024) throw { response: { data: { message: `The file is too large. The limit is ${max} MB.` } } };
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) throw { response: { data: { message: 'Upload a PDF, JPG or PNG file.' } } };
    onRefresh(await CandidateOnboardingAPI.upload(category, slot, file, progress));
  };
  const remove = (d?: OnboardingDoc) => async () => { if (d) onRefresh(await CandidateOnboardingAPI.removeDoc(d.id)); };
  const card = (title: string, c: DocCategory, slot = 1, opts: { hint?: string; required?: boolean; error?: string; note?: string } = {}) => {
    const d = find(c, slot);
    return <UploadCard key={`${c}${slot}`} title={title} doc={d} disabled={locked} {...opts} onUpload={upload(c, slot)} onRemove={remove(d)} onPreview={() => d && setPreview(d)} />;
  };

  return (
    <>
      <Title title="Document Upload" sub={`PDF, JPG or PNG, up to ${max} MB each.`} />
      <LockedNote show={locked} />
      {errors.documents && <div className="mb-4"><Alert v="error">{errors.documents}</Alert></div>}
      {data.documentsExempt && <div className="mb-4"><Alert v="info">HR has waived the mandatory documents for you. Uploading them is still welcome.</Alert></div>}
      {na && <div className="mb-4"><Alert v="info">Previous-employment documents are not applicable because you marked yourself as a fresher.</Alert></div>}

      {!na && (
        <>
          <h3 className="text-sm font-bold text-navy mb-3">Experience certificate</h3>
          {card('Experience Certificate', 'EXPERIENCE_CERTIFICATE', 1, { required: !data.documentsExempt, error: errors.experienceCertificate })}

          <h3 className="text-sm font-bold text-navy mt-8 mb-1">Last six months' payslips</h3>
          <p className="text-xs text-gray-400 mb-3">Upload one payslip for each of your last six months.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {[1, 2, 3, 4, 5, 6].map((m) => card(`Month ${m} – Payslip`, 'PAYSLIP', m, { required: !data.documentsExempt, error: errors[`payslip.${m}`] }))}
          </div>

          <h3 className="text-sm font-bold text-navy mt-8 mb-3">Relieving letter</h3>
          {card('Previous Employment Relieving Letter', 'RELIEVING_LETTER', 1, { hint: 'If applicable' })}
        </>
      )}

      <h3 className="text-sm font-bold text-navy mt-8 mb-1">Additional supporting documents</h3>
      <p className="text-xs text-gray-400 mb-3">Anything else that supports your application (optional, up to 10).</p>
      <div className="grid sm:grid-cols-2 gap-4">
        {supporting.map((d) => <UploadCard key={d.id} title={`Supporting document ${d.slot}`} doc={d} disabled={locked} onUpload={upload('SUPPORTING', d.slot)} onRemove={remove(d)} onPreview={() => setPreview(d)} />)}
        {supporting.length < 10 && !locked && (
          <UploadCard key={`new${supporting.length}`} title="Add a supporting document" disabled={locked} onUpload={upload('SUPPORTING')} onRemove={async () => undefined} onPreview={() => undefined} />
        )}
      </div>

      {preview && <DocumentPreview title={preview.fileName} mime={preview.mimeType} load={() => CandidateOnboardingAPI.fileUrl(`/me/documents/${preview.id}/file`)} onClose={() => setPreview(null)} />}
      <StepFooter onPrev={onPrev} busy={busy} locked={locked} onDraft={() => void onSave('documents', {}, true)} onNext={() => void onSave('documents', {}, false)} />
    </>
  );
}

/* ── 6. Joining ── */
export function JoiningStep({ data, locked, busy, errors, onSave, onPrev, register }: StepProps) {
  const [f, setF] = useState<Joining>(data.joining);
  register('joining', f);
  const set = (k: keyof Joining) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const cfg = data.config;
  return (
    <>
      <Title title="Joining Details" sub="Tell us when you can join and a little about your notice period." />
      <LockedNote show={locked} />
      <div className="mb-5"><Alert v="info">The date you choose is a <b>proposed</b> date. HR will review it and confirm your official joining date.</Alert></div>
      <div className="flex flex-col gap-5">
        <DatePicker label="Proposed joining date *" value={f.proposedJoiningDate} onChange={(v) => setF({ ...f, proposedJoiningDate: v })} min={cfg.minJoiningDate} restricted={cfg.restrictedDates} available={cfg.availableDates} disabled={locked} error={errors.proposedJoiningDate} />
        <Input label="Preferred joining date (if different)" type="date" min={cfg.minJoiningDate} value={f.preferredJoiningDate} onChange={set('preferredJoiningDate')} error={errors.preferredJoiningDate} disabled={locked} />
        <Grid>
          <SelectField label="Notice period" value={f.noticePeriod} onChange={set('noticePeriod')} disabled={locked}>
            <option value="">Select…</option><option>Immediate</option><option>15 days</option><option>30 days</option><option>45 days</option><option>60 days</option><option>90 days</option>
          </SelectField>
          <SelectField label="Current employment status" value={f.employmentStatus} onChange={set('employmentStatus')} disabled={locked}>
            <option value="">Select…</option><option>Employed</option><option>Serving notice period</option><option>Not currently employed</option><option>Student / Fresher</option>
          </SelectField>
          <SelectField label="Notice period buyout (optional)" value={f.noticeBuyout} onChange={set('noticeBuyout')} disabled={locked}>
            <option value="">Select…</option><option>Not applicable</option><option>Yes, possible</option><option>No</option><option>To be discussed</option>
          </SelectField>
          <Input label="Preferred work location" value={f.preferredLocation} onChange={set('preferredLocation')} disabled={locked} />
        </Grid>
        <div>
          <label className="text-sm font-semibold text-gray-700 block mb-2">Relocation required?</label>
          <Seg options={[['Yes', 'yes'], ['No', 'no']]} value={f.relocationRequired === null ? '' : f.relocationRequired ? 'yes' : 'no'} onChange={(v) => !locked && setF({ ...f, relocationRequired: v === 'yes' })} />
        </div>
        <Textarea label="Additional comments" rows={3} value={f.comments} onChange={set('comments')} disabled={locked} />
      </div>
      <StepFooter onPrev={onPrev} busy={busy} locked={locked} onDraft={() => void onSave('joining', f, true)} onNext={() => void onSave('joining', f, false)} />
    </>
  );
}

