// src/components/ui/onboarding/hr-review.tsx
// HR's view of one onboarding: everything the candidate submitted, document verification, corrections and approval.
import { ReactNode, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Check, Download, Eye, Send, UserRound } from 'lucide-react';
import { Alert, Btn, Card, Input, LoadingState, Modal, Tabs, Textarea } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { apiErrorMessage, cn } from '@/lib/utils';
import {
  HrOnboardingAPI, SECTIONS, fieldErrors, fmtDate, fmtDateTime, fmtSize, STATUS_LABEL,
  type OnboardingDoc, type OnboardingView, type Section,
} from '@/api/onboarding/onboardingApi';
import { DocumentPreview, Fact, OnbStatusBadge } from './onboarding-parts';

const REVIEWABLE = ['SUBMITTED', 'RESUBMITTED', 'UNDER_HR_REVIEW'];
const DOC_LABEL: Record<string, string> = { EXPERIENCE_CERTIFICATE: 'Experience certificate', PAYSLIP: 'Payslip', RELIEVING_LETTER: 'Relieving letter', SUPPORTING: 'Supporting document' };
const docName = (d: OnboardingDoc) => (d.category === 'PAYSLIP' ? `Payslip – month ${d.slot}` : d.category === 'SUPPORTING' ? `Supporting document ${d.slot}` : DOC_LABEL[d.category]);

const Panel = ({ title, children }: { title?: string; children: ReactNode }) => <Card flat className="mb-4">{title && <h3 className="text-sm font-bold text-navy mb-3">{title}</h3>}{children}</Card>;
const Grid3 = ({ children }: { children: ReactNode }) => <div className="grid sm:grid-cols-3 gap-4">{children}</div>;
const line = (a: { line1: string; line2: string; city: string; state: string; country: string; postalCode: string }) => [a.line1, a.line2, a.city, a.state, a.country, a.postalCode].filter(Boolean).join(', ');

/** The read-only content of one tab, for live data and for old submitted versions alike. */
function SectionView({ section, v }: { section: Section; v: OnboardingView }) {
  const p = v.personal;
  const j = v.joining;
  if (section === 'personal') return (
    <Panel><Grid3>
      <Fact label="First name" value={p.firstName} /><Fact label="Last name" value={p.lastName} /><Fact label="Email" value={p.email} />
      <Fact label="Mobile" value={p.mobile} /><Fact label="Alternative mobile" value={p.altMobile} /><Fact label="Date of birth" value={fmtDate(p.dateOfBirth)} />
      <Fact label="Gender" value={p.gender} /><Fact label="Nationality" value={p.nationality} /><Fact label="Marital status" value={p.maritalStatus} />
    </Grid3></Panel>
  );
  if (section === 'family') return v.family.length === 0 ? <Panel><p className="text-sm text-gray-400">No family members were added.</p></Panel> : (
    <>{v.family.map((m, i) => <Panel key={i}><Grid3><Fact label="Name" value={m.fullName} /><Fact label="Relationship" value={m.relationship} /><Fact label="Date of birth" value={fmtDate(m.dateOfBirth)} /><Fact label="Contact" value={m.contact} /><Fact label="Occupation" value={m.occupation} /></Grid3></Panel>)}</>
  );
  if (section === 'address') return (
    <><Panel title="Present address"><p className="text-sm text-navy">{line(v.address.present) || '—'}</p></Panel>
      <Panel title="Permanent address"><p className="text-sm text-navy">{v.address.permanent.sameAsPresent ? 'Same as present address' : line(v.address.permanent) || '—'}</p></Panel></>
  );
  if (section === 'experience') return v.isFresher ? <Panel><p className="text-sm text-gray-500">The candidate marked themselves as a fresher (no previous employment).</p></Panel> : (
    <>{v.experience.length === 0 && <Panel><p className="text-sm text-gray-400">No employment added.</p></Panel>}{v.experience.map((x, i) => (
      <Panel key={i} title={`${x.jobTitle} at ${x.companyName}`}><Grid3>
        <Fact label="Employment type" value={x.employmentType} /><Fact label="Department" value={x.department} /><Fact label="Location" value={x.workLocation} />
        <Fact label="Start date" value={fmtDate(x.startDate)} /><Fact label="End date" value={x.endDate ? fmtDate(x.endDate) : 'Present'} /><Fact label="Last drawn salary" value={x.lastSalary} />
        <Fact label="Reason for leaving" value={x.reasonForLeaving} /><Fact label="Reporting manager" value={x.managerName} /><Fact label="Manager contact" value={x.managerContact} />
      </Grid3></Panel>
    ))}</>
  );
  if (section === 'joining') return (
    <Panel><Grid3>
      <Fact label="Proposed joining date" value={fmtDate(j.proposedJoiningDate)} /><Fact label="Preferred joining date" value={fmtDate(j.preferredJoiningDate)} />
      <Fact label="Confirmed joining date (HR)" value={v.confirmedJoiningDate ? <b className="text-green">{fmtDate(v.confirmedJoiningDate)}</b> : 'Not confirmed yet'} />
      <Fact label="Notice period" value={j.noticePeriod} /><Fact label="Employment status" value={j.employmentStatus} /><Fact label="Notice buyout" value={j.noticeBuyout} />
      <Fact label="Relocation required" value={j.relocationRequired === null ? '' : j.relocationRequired ? 'Yes' : 'No'} /><Fact label="Preferred location" value={j.preferredLocation} />
      <div className="sm:col-span-3"><Fact label="Comments" value={j.comments} /></div>
    </Grid3></Panel>
  );
  return null;
}

function DocRow({ id, d, canReview, onChanged, onError }: { id: string; d: OnboardingDoc; canReview: boolean; onChanged: () => void; onError: (m: string) => void }) {
  const [preview, setPreview] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const review = async (status: 'APPROVED' | 'REPLACEMENT_REQUESTED') => {
    setBusy(true);
    try { await HrOnboardingAPI.reviewDoc(id, d.id, { status, note: status === 'REPLACEMENT_REQUESTED' ? note : undefined }); setAsking(false); setNote(''); onChanged(); }
    catch (e) { onError(fieldErrors(e).note ?? apiErrorMessage(e)); } finally { setBusy(false); }
  };
  const download = async () => { const u = await HrOnboardingAPI.fileUrl(`/onboarding/${id}/documents/${d.id}/file?download=1`); const a = document.createElement('a'); a.href = u; a.download = d.fileName; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  const tone = d.status === 'APPROVED' ? 'bg-green-xlt text-green-dk' : d.status === 'REPLACEMENT_REQUESTED' ? 'bg-amber-lt text-amber' : 'bg-gray-100 text-gray-600';
  return (
    <div className="rounded-2xl border border-gray-200 p-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><b className="text-sm text-navy">{docName(d)}</b><div className="text-xs text-gray-400 truncate">{d.fileName} · {fmtSize(d.sizeBytes)} · {fmtDateTime(d.uploadedAt)}</div></div>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', tone)}>{d.status === 'APPROVED' ? 'Verified' : d.status === 'REPLACEMENT_REQUESTED' ? 'Replacement requested' : 'Awaiting review'}</span>
      </div>
      {d.reviewNote && <p className="mt-2 text-xs text-amber bg-amber-lt rounded-lg px-3 py-2">Note to candidate: {d.reviewNote}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn v="outline" sz="sm" icon={<Eye size={13} />} onClick={() => setPreview(true)}>Preview</Btn>
        <Btn v="outline" sz="sm" icon={<Download size={13} />} onClick={() => void download()}>Download</Btn>
        {canReview && d.status !== 'APPROVED' && <Btn v="primary" sz="sm" icon={<Check size={13} />} loading={busy} onClick={() => void review('APPROVED')}>Approve</Btn>}
        {canReview && !asking && <Btn v="ghost" sz="sm" onClick={() => setAsking(true)}>Request replacement</Btn>}
      </div>
      {asking && (
        <div className="mt-3 flex flex-col gap-2">
          <Textarea rows={2} placeholder="What is wrong with this document?" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2"><Btn v="navy" sz="sm" loading={busy} disabled={!note.trim()} onClick={() => void review('REPLACEMENT_REQUESTED')}>Send request</Btn><Btn v="ghost" sz="sm" onClick={() => setAsking(false)}>Cancel</Btn></div>
        </div>
      )}
      {preview && <DocumentPreview title={d.fileName} mime={d.mimeType} load={() => HrOnboardingAPI.fileUrl(`/onboarding/${id}/documents/${d.id}/file`)} onClose={() => setPreview(false)} />}
    </div>
  );
}

export function OnboardingReview({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: o, isLoading, isError, error } = useQuery({ queryKey: ['onboarding', 'detail', id], queryFn: () => HrOnboardingAPI.detail(id), retry: false });
  const [tab, setTab] = useState<string>('personal');
  const [modal, setModal] = useState<'approve' | 'corrections' | 'reject' | 'snapshot' | null>(null);
  const [note, setNote] = useState<{ v: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({ date: '', comment: '', reason: '', sections: [] as Section[] });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [snapshot, setSnapshot] = useState<{ ref: string; view: OnboardingView | null } | null>(null);
  const [internal, setInternal] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);

  const reload = () => { void qc.invalidateQueries({ queryKey: ['onboarding'] }); };
  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: reload,
  });
  const run = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setFormErrors({}); setNote(null);
    try { await act.mutateAsync(fn); setNote({ v: 'success', text: done }); setModal(null); after?.(); }
    catch (e) { setFormErrors(fieldErrors(e)); setNote({ v: 'error', text: apiErrorMessage(e) }); }
  };

  const hasPhoto = !!o?.personal.hasPhoto;
  useEffect(() => {
    let url: string | null = null;
    if (hasPhoto) HrOnboardingAPI.fileUrl(`/onboarding/${id}/photo`).then((u) => { url = u; setPhoto(u); }).catch(() => undefined);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [hasPhoto, id]);

  if (isLoading) return <EmployerShell><LoadingState msg="Loading onboarding…" /></EmployerShell>;
  if (isError || !o) return <EmployerShell><Alert v="error">{apiErrorMessage(error, 'Could not load this onboarding.')}</Alert></EmployerShell>;

  const reviewable = REVIEWABLE.includes(o.status);
  const canReviewDocs = reviewable || o.status === 'PENDING_DOCUMENTS';
  const name = `${o.personal.firstName} ${o.personal.lastName}`.trim() || o.candidateEmail;
  const flagged = Object.entries(o.sectionProblems).filter(([, e]) => Object.keys(e).length > 0).map(([s]) => s);

  const tabs = [...SECTIONS.map((s) => ({ key: s.key as string, label: s.label.replace(' Information', '').replace(' Details', '').replace('Document Upload', 'Documents') })), { key: 'history', label: 'History & Notes' }];
  const openSnapshot = async (v: number) => {
    try { const s = await HrOnboardingAPI.snapshot(id, v); setSnapshot({ ref: `${s.referenceNumber} (version ${s.version})`, view: s.data }); setModal('snapshot'); } catch (e) { setNote({ v: 'error', text: apiErrorMessage(e) }); }
  };

  return (
    <EmployerShell>
      <Link to="/employer/employee-onboarding" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-navy mb-4"><ArrowLeft size={14} /> All onboarding</Link>

      <Card className="mb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-14 h-14 rounded-full bg-gray-100 overflow-hidden flex items-center justify-center text-gray-300 shrink-0">{photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : <UserRound size={26} />}</div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold text-navy">{name}</h1>
              <p className="text-sm text-gray-500">{o.position}{o.department ? ` · ${o.department}` : ''} · {o.candidateEmail}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2"><OnbStatusBadge status={o.status} /><span className="text-xs text-gray-400">Reference {o.referenceId}</span></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {reviewable && <Btn v="primary" icon={<Check size={14} />} onClick={() => { setForm({ ...form, date: o.joining.proposedJoiningDate }); setFormErrors({}); setModal('approve'); }}>Approve onboarding</Btn>}
            {(reviewable || o.status === 'PENDING_DOCUMENTS') && <Btn v="outline" onClick={() => { setForm({ ...form, sections: [], comment: '' }); setFormErrors({}); setModal('corrections'); }}>Request corrections</Btn>}
            {!['APPROVED', 'REJECTED'].includes(o.status) && <Btn v="outline" icon={<Send size={14} />} loading={act.isPending} onClick={() => void run(async () => { const r = await HrOnboardingAPI.resend(id); if (!r.emailSent) throw new Error(`Email not sent. Share this link: ${r.inviteLink ?? ''}`); }, 'Invitation resent.')}>Resend invitation</Btn>}
            {!['APPROVED', 'REJECTED', 'HIRE_INITIATED', 'INVITATION_SENT', 'INVITATION_EXPIRED'].includes(o.status) && <Btn v="ghost" onClick={() => { setForm({ ...form, reason: '' }); setFormErrors({}); setModal('reject'); }}>Reject</Btn>}
          </div>
        </div>
        <div className="mt-5 grid sm:grid-cols-4 gap-4 border-t border-gray-100 pt-4">
          <Fact label="Invited" value={fmtDateTime(o.invitedAt)} /><Fact label="Acknowledged" value={o.acknowledgedAt ? fmtDateTime(o.acknowledgedAt) : 'Not yet'} />
          <Fact label="Proposed joining" value={fmtDate(o.joining.proposedJoiningDate)} /><Fact label="Confirmed joining" value={o.confirmedJoiningDate ? <b className="text-green">{fmtDate(o.confirmedJoiningDate)}</b> : 'Not confirmed'} />
        </div>
        {o.inviteEmailStatus !== 'SENT' && <div className="mt-4"><Alert v="warning">The invitation email {o.inviteEmailStatus === 'FAILED' ? 'failed to send' : 'has not been sent (email is not configured)'}{o.inviteEmailError ? `: ${o.inviteEmailError.replace(/\.+$/, '')}` : ''}. Use <b>Resend invitation</b> once email is working.</Alert></div>}
        {o.status === 'REJECTED' && o.rejectedReason && <div className="mt-4"><Alert v="error">Rejected: {o.rejectedReason}</Alert></div>}
      </Card>

      {note && <div className="mb-4"><Alert v={note.v}>{note.text}</Alert></div>}
      {reviewable && flagged.length > 0 && <div className="mb-4"><Alert v="warning">These sections still have missing or invalid information: <b>{flagged.join(', ')}</b>.</Alert></div>}

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'documents' ? (
        <>
          {o.isFresher && <div className="mb-4"><Alert v="info">The candidate is a fresher, so previous-employment documents are not applicable.</Alert></div>}
          <label className="flex items-center gap-2 text-sm text-gray-600 mb-4 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-green" checked={o.documentsExempt} onChange={(e) => void run(() => HrOnboardingAPI.exempt(id, e.target.checked), e.target.checked ? 'Document requirement waived.' : 'Document requirement restored.')} />
            Waive the mandatory-documents requirement for this candidate
          </label>
          <div className="grid gap-3">
            {o.documents.length === 0 && <Panel><p className="text-sm text-gray-400">No documents uploaded.</p></Panel>}
            {o.documents.map((d) => <DocRow key={d.id} id={id} d={d} canReview={canReviewDocs} onChanged={reload} onError={(m) => setNote({ v: 'error', text: m })} />)}
          </div>
          {o.documents.some((d) => d.status === 'REPLACEMENT_REQUESTED') && canReviewDocs && (
            <div className="mt-4"><Btn v="navy" onClick={() => { setForm({ ...form, sections: ['documents'], comment: '' }); setFormErrors({}); setModal('corrections'); }}>Send replacement requests to candidate</Btn></div>
          )}
        </>
      ) : tab === 'history' ? (
        <div className="grid lg:grid-cols-2 gap-5">
          <div>
            <Panel title="Internal notes (visible to HR only)">
              <Textarea rows={2} placeholder="Add a note for your team…" value={internal} onChange={(e) => setInternal(e.target.value)} />
              <div className="mt-2"><Btn v="outline" sz="sm" disabled={!internal.trim()} onClick={() => void run(() => HrOnboardingAPI.comment(id, { comment: internal.trim() }), 'Note added.', () => setInternal(''))}>Add note</Btn></div>
              <div className="mt-4 flex flex-col gap-2">
                {o.comments.length === 0 && <p className="text-xs text-gray-400">No notes yet.</p>}
                {o.comments.map((c) => (
                  <div key={c.id} className={cn('rounded-lg px-3 py-2 text-xs', c.internal ? 'bg-gray-50 text-gray-600' : 'bg-amber-lt text-amber')}>
                    <b>{c.internal ? 'Internal' : 'Sent to candidate'}{c.section && c.section !== 'general' ? ` · ${c.section}` : ''}:</b> {c.comment}<div className="text-gray-400 mt-0.5">{fmtDateTime(c.createdAt)}</div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Submitted versions">
              {o.submissions.length === 0 ? <p className="text-xs text-gray-400">Nothing submitted yet.</p> : o.submissions.map((s) => (
                <div key={s.version} className="flex items-center justify-between py-1.5 text-sm border-t first:border-0 border-gray-100">
                  <span><b className="text-navy">Version {s.version}</b> · {s.referenceNumber}<span className="block text-xs text-gray-400">{fmtDateTime(s.submittedAt)}</span></span>
                  <Btn v="outline" sz="sm" onClick={() => void openSnapshot(s.version)}>View</Btn>
                </div>
              ))}
            </Panel>
          </div>
          <Panel title="Activity">
            <ol className="relative border-l border-gray-200 ml-2 flex flex-col gap-4">
              {o.activity.map((a) => (
                <li key={a.id} className="ml-4">
                  <span className="absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full bg-green" />
                  <div className="text-sm text-navy font-semibold">{a.action}{a.toStatus && <span className="font-normal text-gray-400"> → {STATUS_LABEL[a.toStatus]}</span>}</div>
                  {a.detail && <div className="text-xs text-gray-500">{a.detail}</div>}
                  <div className="text-[11px] text-gray-400">{a.actorType === 'HR' ? 'HR' : a.actorType === 'CANDIDATE' ? 'Candidate' : 'System'} · {fmtDateTime(a.createdAt)}</div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      ) : <SectionView section={tab as Section} v={o} />}

      {/* Approve */}
      <Modal open={modal === 'approve'} onClose={() => setModal(null)} title="Approve onboarding"
        footer={<><Btn v="outline" onClick={() => setModal(null)}>Cancel</Btn><Btn v="primary" loading={act.isPending} disabled={!form.date} onClick={() => void run(() => HrOnboardingAPI.approve(id, form.date), 'Onboarding approved.')}>APPROVE ONBOARDING</Btn></>}>
        <div className="flex flex-col gap-4">
          {note?.v === 'error' && <Alert v="error">{note.text}</Alert>}
          <p className="text-sm text-gray-600">The candidate proposed <b>{fmtDate(o.joining.proposedJoiningDate)}</b>. Set the official joining date. It is recorded separately from their proposal.</p>
          <Input label="Confirmed joining date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} error={formErrors.confirmedJoiningDate} />
        </div>
      </Modal>

      {/* Corrections */}
      <Modal open={modal === 'corrections'} onClose={() => setModal(null)} title="Request corrections"
        footer={<><Btn v="outline" onClick={() => setModal(null)}>Cancel</Btn><Btn v="primary" loading={act.isPending} onClick={() => void run(() => HrOnboardingAPI.corrections(id, { sections: form.sections, comment: form.comment }), 'Corrections requested. The candidate has been emailed.')}>Send to candidate</Btn></>}>
        <div className="flex flex-col gap-4">
          {note?.v === 'error' && <Alert v="error">{note.text}</Alert>}
          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Which sections need correction?</p>
            <div className="grid grid-cols-2 gap-2">
              {SECTIONS.map((s) => (
                <label key={s.key} className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-green" checked={form.sections.includes(s.key)} onChange={(e) => setForm({ ...form, sections: e.target.checked ? [...form.sections, s.key] : form.sections.filter((x) => x !== s.key) })} />{s.label}
                </label>
              ))}
            </div>
            {formErrors.sections && <p className="text-xs text-red-600 mt-1">{formErrors.sections}</p>}
          </div>
          <Textarea label="Comment for the candidate" rows={3} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} error={formErrors.comment} />
          <p className="text-xs text-gray-400">The candidate gets an email with a fresh link and can edit only these sections.</p>
        </div>
      </Modal>

      {/* Reject */}
      <Modal open={modal === 'reject'} onClose={() => setModal(null)} title="Reject onboarding"
        footer={<><Btn v="outline" onClick={() => setModal(null)}>Cancel</Btn><Btn v="navy" loading={act.isPending} onClick={() => void run(() => HrOnboardingAPI.reject(id, form.reason), 'Onboarding rejected.')}>Reject onboarding</Btn></>}>
        <div className="flex flex-col gap-3">
          {note?.v === 'error' && <Alert v="error">{note.text}</Alert>}
          <Textarea label="Reason (shared with the candidate)" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} error={formErrors.reason} />
        </div>
      </Modal>

      {/* Old version */}
      <Modal open={modal === 'snapshot'} onClose={() => setModal(null)} title={snapshot ? `Submission ${snapshot.ref}` : 'Submission'}>
        {snapshot?.view ? (
          <div className="max-h-[65vh] overflow-y-auto pr-1">{SECTIONS.filter((s) => s.key !== 'documents').map((s) => <div key={s.key}><h4 className="text-sm font-bold text-navy mb-2">{s.label}</h4><SectionView section={s.key} v={snapshot.view!} /></div>)}</div>
        ) : <p className="text-sm text-gray-500">This version could not be read.</p>}
      </Modal>
    </EmployerShell>
  );
}
