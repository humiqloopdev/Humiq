// src/components/ui/recruitment/recruitment-parts.tsx
// Small shared pieces of the Job Posting & Recruitment module (badges, formatters, pagination, skeletons, confirm dialog).
import { ReactNode, useId, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, X } from 'lucide-react';
import { Badge, Btn, Modal } from '@/components/ui/common';
import { cn } from '@/lib/utils';
import type { BadgeVariant } from '@/types';
import type { EmploymentType, ExperienceLevel, InterviewState, JobStatus, Recommendation, WorkMode } from '@/api/recruitment/recruitmentApi';

/* ── Labels ──────────────────────────────────────────────── */
export const EMPLOYMENT_LABEL: Record<EmploymentType, string> = { FULL_TIME: 'Full-Time', PART_TIME: 'Part-Time', CONTRACT: 'Contract', INTERNSHIP: 'Internship', FREELANCE: 'Freelance' };
export const WORK_MODE_LABEL: Record<WorkMode, string> = { REMOTE: 'Remote', HYBRID: 'Hybrid', ONSITE: 'On-site' };
export const LEVEL_LABEL: Record<ExperienceLevel, string> = { ENTRY: 'Entry level', JUNIOR: 'Junior', MID: 'Mid level', SENIOR: 'Senior', LEAD: 'Lead' };
export const INTERVIEW_LABEL: Record<InterviewState, string> = { NOT_STARTED: 'Not Started', SCHEDULED: 'Scheduled', IN_PROGRESS: 'In Progress', COMPLETED: 'Completed', INTERRUPTED: 'Failed / Interrupted' };
export const RECOMMENDATION_LABEL: Record<Recommendation, string> = {
  STRONGLY_RECOMMENDED: 'Strongly Recommended',
  RECOMMENDED: 'Recommended',
  FURTHER_EVALUATION: 'Further Evaluation Required',
  NOT_RECOMMENDED: 'Not Recommended',
};
export const APP_STATUS_LABEL: Record<string, string> = {
  APPLIED: 'Applied', IN_REVIEW: 'In Review', SHORTLISTED: 'Shortlisted', INTERVIEW_SCHEDULED: 'Interview Scheduled',
  OFFER_RECEIVED: 'Offer', HIRED: 'Hired', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn',
};

const JOB_STATUS_V: Record<JobStatus, BadgeVariant> = { DRAFT: 'gray', PUBLISHED: 'green', CLOSED: 'red' };
const INTERVIEW_V: Record<InterviewState, BadgeVariant> = { NOT_STARTED: 'gray', SCHEDULED: 'blue', IN_PROGRESS: 'amber', COMPLETED: 'green', INTERRUPTED: 'red' };
const RECOMMENDATION_V: Record<Recommendation, BadgeVariant> = { STRONGLY_RECOMMENDED: 'green', RECOMMENDED: 'blue', FURTHER_EVALUATION: 'amber', NOT_RECOMMENDED: 'red' };
const APP_STATUS_V: Record<string, BadgeVariant> = { APPLIED: 'blue', IN_REVIEW: 'amber', SHORTLISTED: 'green', INTERVIEW_SCHEDULED: 'purple', OFFER_RECEIVED: 'green', HIRED: 'green', REJECTED: 'red', WITHDRAWN: 'gray' };

export const JobStatusBadge = ({ status }: { status: JobStatus }) => <Badge v={JOB_STATUS_V[status]}>{status === 'PUBLISHED' ? 'Published' : status === 'DRAFT' ? 'Draft' : 'Closed'}</Badge>;
export const InterviewBadge = ({ state }: { state: InterviewState }) => <Badge v={INTERVIEW_V[state]}>{INTERVIEW_LABEL[state]}</Badge>;
export const AppStatusBadge = ({ status }: { status: string }) => <Badge v={APP_STATUS_V[status] ?? 'gray'}>{APP_STATUS_LABEL[status] ?? status}</Badge>;
export const RecommendationBadge = ({ value }: { value: Recommendation | null | undefined }) => (value ? <Badge v={RECOMMENDATION_V[value]}>{RECOMMENDATION_LABEL[value]}</Badge> : <span className="text-xs text-gray-400">—</span>);

/* ── Formatters ──────────────────────────────────────────── */
const CURRENCY_SYMBOL: Record<string, string> = { USD: '$', INR: '₹', EUR: '€', GBP: '£' };
const compact = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));

export function formatSalary(job: { salaryFrom: number; salaryTo: number; salaryCurrency: string; salaryPeriod: string }) {
  if (!job.salaryFrom && !job.salaryTo) return 'Not disclosed';
  const sym = CURRENCY_SYMBOL[job.salaryCurrency] ?? `${job.salaryCurrency} `;
  const per = job.salaryPeriod === 'HOUR' ? '/hr' : job.salaryPeriod === 'MONTH' ? '/mo' : '/yr';
  return job.salaryFrom === job.salaryTo ? `${sym}${compact(job.salaryTo)}${per}` : `${sym}${compact(job.salaryFrom)} – ${sym}${compact(job.salaryTo)}${per}`;
}

export function formatExperience(min: number | null, max: number | null, level?: ExperienceLevel) {
  if (min != null && max != null) return `${min}–${max} yrs`;
  if (min != null) return `${min}+ yrs`;
  if (max != null) return `Up to ${max} yrs`;
  return level ? LEVEL_LABEL[level] : '—';
}

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export function fmtDuration(seconds: number | null | undefined) {
  if (!seconds) return '—';
  const m = Math.floor(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m > 0 ? `${m}m ${seconds % 60}s` : `${seconds}s`;
}
export const fmtScore = (n: number | null | undefined) => (n == null ? '—' : String(Math.round(n)));

export function scoreColor(n: number | null | undefined) {
  if (n == null) return 'text-gray-400';
  return n >= 80 ? 'text-green' : n >= 65 ? 'text-blue' : n >= 50 ? 'text-amber' : 'text-red';
}

/* ── Chips ───────────────────────────────────────────────── */
export function SkillChips({ skills, max = 4 }: { skills: string[]; max?: number }) {
  if (!skills.length) return <span className="text-xs text-gray-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {skills.slice(0, max).map((s) => <span key={s} className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-xs font-medium">{s}</span>)}
      {skills.length > max && <span className="px-2 py-0.5 rounded-md bg-gray-50 text-gray-400 text-xs font-medium">+{skills.length - max}</span>}
    </div>
  );
}

/** Comma/enter separated skill entry that renders removable chips. */
export function SkillInput({ label, value, onChange, hint, error }: { label: string; value: string[]; onChange: (v: string[]) => void; hint?: string; error?: string }) {
  const [draft, setDraft] = useState('');
  const id = useId();
  const add = (raw: string) => {
    const incoming = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!incoming.length) return;
    const have = new Set(value.map((v) => v.toLowerCase()));
    onChange([...value, ...incoming.filter((s) => !have.has(s.toLowerCase()) && have.add(s.toLowerCase()))]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-gray-700">{label}</label>
      <div className={cn('flex flex-wrap gap-1.5 rounded-xl border bg-white px-3 py-2 focus-within:border-green focus-within:ring-2 focus-within:ring-green/20', error ? 'border-red-400' : 'border-gray-200')}>
        {value.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-green-xlt text-green-dk text-xs font-semibold">
            {s}
            <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(value.filter((v) => v !== s))} className="w-4 h-4 rounded flex items-center justify-center hover:bg-green-lt cursor-pointer"><X size={11} /></button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(draft); }
            else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => add(draft)}
          placeholder={value.length ? '' : 'Type a skill and press Enter'}
          className="flex-1 min-w-[8rem] outline-none text-sm bg-transparent py-0.5"
        />
      </div>
      {error ? <span className="text-xs text-red-600">{error}</span> : hint ? <span className="text-xs text-gray-400">{hint}</span> : null}
    </div>
  );
}

export function Select({ label, value, onChange, options, placeholder, className }: { label?: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string; className?: string }) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && <label htmlFor={id} className="text-sm font-semibold text-gray-700">{label}</label>}
      <select
        id={id}
        aria-label={label ? undefined : placeholder ?? 'Select'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-green focus:ring-2 focus:ring-green/20 cursor-pointer"
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/* ── Layout helpers ──────────────────────────────────────── */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-display font-bold text-navy">{title}</h1>
        {subtitle && <p className="text-sm text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-gray-100', className)} />;
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-white rounded-2xl shadow-card p-4 space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl shadow-card p-5 space-y-3">
          <Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-8 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 pt-4 text-sm text-gray-500">
      <span>{from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className="w-8 h-8 rounded-lg border border-gray-200 bg-white flex items-center justify-center hover:border-green disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"><ChevronLeft size={16} /></button>
        <span className="px-2 font-semibold text-gray-700">{page} / {pages}</span>
        <button aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} className="w-8 h-8 rounded-lg border border-gray-200 bg-white flex items-center justify-center hover:border-green disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

/** Confirmation dialog used before closing, rejecting, deleting and similar actions. */
export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', danger, loading, onConfirm, onClose }: {
  open: boolean; title: string; body: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Btn v="outline" onClick={onClose}>Cancel</Btn>
          <Btn v={danger ? 'navy' : 'primary'} loading={loading} onClick={onConfirm} className={danger ? '!bg-red hover:!bg-red' : ''}>{confirmLabel}</Btn>
        </>
      }
    >
      <div className="text-sm text-gray-600">{body}</div>
    </Modal>
  );
}

/** Shown wherever an AI scorecard appears: it is an automated evaluation, not a verified hiring decision. */
export function AiDisclaimer({ className }: { className?: string }) {
  return (
    <div role="note" className={cn('flex items-start gap-2 rounded-xl border border-blue/20 bg-blue-lt px-3 py-2.5 text-xs text-blue', className)}>
      <Info size={15} className="mt-0.5 flex-shrink-0" />
      <span><strong>AI-generated evaluation.</strong> This scorecard was produced automatically from the interview transcript. It is not an independently verified hiring decision; a person should review it before acting on it.</span>
    </div>
  );
}
