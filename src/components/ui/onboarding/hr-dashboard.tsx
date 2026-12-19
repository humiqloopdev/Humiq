// src/components/ui/onboarding/hr-dashboard.tsx
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, FileWarning, MailCheck, MailOpen, Send, Users } from 'lucide-react';
import { Alert, Btn, Card, DataTable, EmptyState, LoadingState, MetricCard, SearchBar } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { apiErrorMessage } from '@/lib/utils';
import { HrOnboardingAPI, STATUS_LABEL, fmtDate, type OnboardingRow, type OnboardingStatus } from '@/api/onboarding/onboardingApi';
import { OnbStatusBadge } from './onboarding-parts';

const FILTER = 'border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-gray-700 outline-none focus:border-green';
const STATUSES = Object.keys(STATUS_LABEL) as OnboardingStatus[];

export function OnboardingDashboard() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [note, setNote] = useState<{ v: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const params = Object.fromEntries(Object.entries({ ...f, q: search }).filter(([, v]) => v));
  const { data, isLoading, isError } = useQuery({ queryKey: ['onboarding', 'list', params], queryFn: () => HrOnboardingAPI.list(params), refetchInterval: 30_000 });
  const resend = useMutation({
    mutationFn: (id: string) => HrOnboardingAPI.resend(id),
    onSuccess: (r) => { setNote(r.emailSent ? { v: 'success', text: 'Invitation resent.' } : { v: 'warning', text: `The email could not be sent. Share this link yourself: ${r.inviteLink ?? ''}` }); void qc.invalidateQueries({ queryKey: ['onboarding'] }); },
    onError: (e) => setNote({ v: 'error', text: apiErrorMessage(e) }),
  });
  const k = data?.kpis;
  const set = (key: string) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => setF({ ...f, [key]: e.target.value });
  const open = (id: string) => void navigate({ to: '/employer/employee-onboarding/$id', params: { id } });

  return (
    <EmployerShell>
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-navy">Employee Onboarding</h1>
        <p className="text-sm text-gray-400 mt-0.5">Track every hire from invitation to approval</p>
      </div>
      {note && <div className="mb-4"><Alert v={note.v}>{note.text}</Alert></div>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard icon={<Users size={20} />} value={k?.total ?? '—'} label="Total Onboarding" accent="blue" />
        <MetricCard icon={<Send size={20} />} value={k?.invitationSent ?? '—'} label="Invitation Sent" accent="gray" />
        <MetricCard icon={<MailOpen size={20} />} value={k?.acknowledged ?? '—'} label="Acknowledged" accent="blue" />
        <MetricCard icon={<Clock size={20} />} value={k?.inProgress ?? '—'} label="In Progress" accent="amber" />
        <MetricCard icon={<ClipboardCheck size={20} />} value={k?.submittedForReview ?? '—'} label="Submitted for Review" accent="purple" />
        <MetricCard icon={<FileWarning size={20} />} value={k?.pendingDocuments ?? '—'} label="Pending Documents" accent="amber" />
        <MetricCard icon={<CheckCircle2 size={20} />} value={k?.approved ?? '—'} label="Approved" accent="green" />
        <MetricCard icon={<AlertTriangle size={20} />} value={k?.rejectedOrCorrections ?? '—'} label="Rejected / Corrections" accent="red" />
      </div>

      <Card>
        <div className="flex flex-wrap gap-3 mb-5 items-end">
          <div className="flex-1 min-w-52"><SearchBar value={search} onChange={setSearch} placeholder="Search name, email, position or reference…" /></div>
          <select aria-label="Status" className={FILTER} value={f.status ?? ''} onChange={set('status')}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
          <select aria-label="Department" className={FILTER} value={f.department ?? ''} onChange={set('department')}><option value="">All departments</option>{data?.filters.departments.map((d) => <option key={d}>{d}</option>)}</select>
          <select aria-label="Position" className={FILTER} value={f.position ?? ''} onChange={set('position')}><option value="">All positions</option>{data?.filters.positions.map((d) => <option key={d}>{d}</option>)}</select>
          <select aria-label="HR owner" className={FILTER} value={f.hrOwnerId ?? ''} onChange={set('hrOwnerId')}><option value="">All HR owners</option>{data?.filters.hrOwners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-4 mb-5 text-xs text-gray-500">
          <label className="flex items-center gap-2">Invited from <input type="date" className={FILTER} value={f.invitedFrom ?? ''} onChange={set('invitedFrom')} /></label>
          <label className="flex items-center gap-2">to <input type="date" className={FILTER} value={f.invitedTo ?? ''} onChange={set('invitedTo')} /></label>
          <label className="flex items-center gap-2">Joining from <input type="date" className={FILTER} value={f.joiningFrom ?? ''} onChange={set('joiningFrom')} /></label>
          <label className="flex items-center gap-2">to <input type="date" className={FILTER} value={f.joiningTo ?? ''} onChange={set('joiningTo')} /></label>
          {(Object.values(f).some(Boolean) || search) && <button type="button" className="font-semibold text-green hover:underline" onClick={() => { setF({}); setSearch(''); }}>Clear filters</button>}
        </div>

        {isLoading ? <LoadingState /> : isError ? <Alert v="error">Could not load onboarding records.</Alert> : !data?.items.length ? (
          <EmptyState title={Object.keys(params).length ? 'No matching records' : 'No onboarding yet'} body={Object.keys(params).length ? 'Try clearing a filter.' : 'When you click Hire on a shortlisted candidate in the pipeline, their onboarding appears here.'} />
        ) : (
          <DataTable<OnboardingRow>
            rows={data.items}
            onRow={(r) => open(r.id)}
            cols={[
              { key: 'name', label: 'Employee', render: (v, r) => <div className="whitespace-nowrap"><div className="font-semibold text-navy">{v}</div><div className="text-xs text-gray-400">{r.referenceId}</div></div> },
              { key: 'email', label: 'Email', render: (v) => <span className="text-gray-600 whitespace-nowrap">{v}</span> },
              { key: 'position', label: 'Position', render: (v, r) => <div className="whitespace-nowrap">{v}{r.department && <div className="text-xs text-gray-400">{r.department}</div>}</div> },
              { key: 'invitedAt', label: 'Invited', render: (v, r) => <div className="whitespace-nowrap">{fmtDate(v)}{r.inviteEmailStatus !== 'SENT' && <div className="text-xs text-amber">Email {r.inviteEmailStatus === 'FAILED' ? 'failed' : 'not sent'}</div>}</div> },
              { key: 'acknowledged', label: 'Acknowledged', render: (v, r) => v ? <span className="inline-flex items-center gap-1 text-green text-xs font-semibold whitespace-nowrap"><MailCheck size={13} />{fmtDate(r.acknowledgedAt)}</span> : <span className="text-gray-400 text-xs">Not yet</span> },
              { key: 'progress', label: 'Progress', render: (v) => <div className="w-24"><div className="h-1.5 rounded-full bg-gray-100"><div className="h-full rounded-full bg-green" style={{ width: `${v}%` }} /></div><div className="text-[11px] text-gray-400 mt-0.5">{v}%</div></div> },
              { key: 'proposedJoiningDate', label: 'Joining', render: (v, r) => r.confirmedJoiningDate ? <div className="text-green font-semibold whitespace-nowrap">{fmtDate(r.confirmedJoiningDate)}<div className="text-[11px] font-normal text-gray-400">Confirmed</div></div> : <div className="whitespace-nowrap">{fmtDate(v)}{v && <div className="text-[11px] text-gray-400">Proposed</div>}</div> },
              { key: 'hrOwner', label: 'HR owner', render: (v) => <span className="whitespace-nowrap">{v ?? '—'}</span> },
              { key: 'status', label: 'Status', render: (v) => <OnbStatusBadge status={v} /> },
              {
                key: 'id', label: 'Action', render: (_v, r) => (
                  <div className="flex gap-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <Btn v="outline" sz="sm" onClick={() => open(r.id)}>{['SUBMITTED', 'RESUBMITTED', 'UNDER_HR_REVIEW'].includes(r.status) ? 'Review' : 'View'}</Btn>
                    {!['APPROVED', 'REJECTED'].includes(r.status) && <Btn v="ghost" sz="sm" loading={resend.isPending && resend.variables === r.id} onClick={() => resend.mutate(r.id)}>Resend</Btn>}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>
    </EmployerShell>
  );
}
