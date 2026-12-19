// src/components/ui/onboarding/onboarding-parts.tsx
// Small pieces shared by the candidate wizard and the HR screens.
import { ReactNode, useEffect, useId, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Btn, LoadingState, Modal } from '@/components/ui/common';
import { cn } from '@/lib/utils';
import { STATUS_LABEL, type OnboardingStatus } from '@/api/onboarding/onboardingApi';

const STATUS_COLOR: Record<OnboardingStatus, 'gray' | 'blue' | 'amber' | 'purple' | 'green' | 'red'> = {
  HIRE_INITIATED: 'gray', INVITATION_SENT: 'blue', ACKNOWLEDGED: 'blue', IN_PROGRESS: 'amber', SUBMITTED: 'purple', PENDING_DOCUMENTS: 'amber',
  CORRECTIONS_REQUIRED: 'red', RESUBMITTED: 'purple', UNDER_HR_REVIEW: 'purple', APPROVED: 'green', REJECTED: 'red', INVITATION_EXPIRED: 'gray',
};

export const OnbStatusBadge = ({ status }: { status: OnboardingStatus }) => <Badge v={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</Badge>;

/** A native select that looks like the rest of the form fields. */
export function SelectField({ label, error, children, id, ...p }: { label: string; error?: string; children: ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-sm font-semibold text-gray-700">{label}</label>
      <select id={selectId} {...p} className={cn('w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-gray-800 outline-none transition-all focus:border-green focus:ring-2 focus:ring-green/20 disabled:bg-gray-50 disabled:text-gray-500', error ? 'border-red-400' : 'border-gray-200')}>
        {children}
      </select>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/**
 * Month calendar for picking a date. Days before `min`, restricted days (holidays) and, when a list of available
 * days is set, every other day are shown disabled, with a legend so the candidate knows why.
 */
export function DatePicker({ value, onChange, min, restricted = [], available = [], disabled, error, label }: {
  value: string; onChange: (v: string) => void; min: string; restricted?: string[]; available?: string[]; disabled?: boolean; error?: string; label: string;
}) {
  const start = value ? new Date(value) : new Date(min);
  const [view, setView] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const first = new Date(view.y, view.m, 1);
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const blanks = first.getDay();
  const reason = (d: string) => (d < min ? 'early' : restricted.includes(d) ? 'holiday' : available.length && !available.includes(d) ? 'unavailable' : null);
  const go = (delta: number) => setView((v) => { const d = new Date(v.y, v.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-gray-700">{label}</span>
      <div className={cn('rounded-2xl border bg-white p-4 max-w-sm', error ? 'border-red-400' : 'border-gray-200', disabled && 'opacity-60')}>
        <div className="flex items-center justify-between mb-3">
          <button type="button" aria-label="Previous month" onClick={() => go(-1)} className="p-1.5 rounded-lg hover:bg-gray-100"><ChevronLeft size={16} /></button>
          <b className="text-sm text-navy">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
          <button type="button" aria-label="Next month" onClick={() => go(1)} className="p-1.5 rounded-lg hover:bg-gray-100"><ChevronRight size={16} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-gray-400 mb-1">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: days }, (_, i) => {
            const d = iso(view.y, view.m, i + 1);
            const why = reason(d);
            const selected = d === value;
            return (
              <button
                key={d} type="button" disabled={disabled || !!why} onClick={() => onChange(d)} aria-pressed={selected}
                title={why === 'holiday' ? 'Company holiday' : why === 'early' ? 'Too soon' : why === 'unavailable' ? 'Not available' : undefined}
                className={cn('h-9 rounded-lg text-sm transition-colors',
                  selected ? 'bg-green text-white font-bold' : why === 'holiday' ? 'bg-red-lt text-red line-through cursor-not-allowed' : why ? 'text-gray-300 cursor-not-allowed' : 'text-gray-700 hover:bg-green-xlt')}
              >{i + 1}</button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-400">
          <span>Earliest: <b className="text-gray-600">{new Date(min).toLocaleDateString()}</b></span>
          {restricted.length > 0 && <span><span className="inline-block w-2 h-2 rounded-sm bg-red-lt border border-red mr-1" />Holiday</span>}
          {available.length > 0 && <span>Only listed dates can be chosen</span>}
        </div>
      </div>
      {value && <span className="text-xs text-gray-500">Selected: <b className="text-navy">{new Date(value).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b></span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/** Opens a document inside the page. `load` fetches it with the right credentials as a blob URL. */
export function DocumentPreview({ title, mime, load, onClose }: { title: string; mime: string; load: () => Promise<string>; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let made: string | null = null;
    load().then((u) => { made = u; setUrl(u); }).catch(() => setError('Could not open this document.'));
    return () => { if (made) URL.revokeObjectURL(made); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Modal open onClose={onClose} title={title} footer={url ? <a href={url} download={title}><Btn v="outline" sz="sm">Download</Btn></a> : undefined}>
      {error ? <p className="text-sm text-red-600">{error}</p> : !url ? <LoadingState msg="Opening…" />
        : mime.startsWith('image/') ? <img src={url} alt={title} className="max-h-[60vh] mx-auto rounded-lg" />
        : <iframe src={url} title={title} className="w-full h-[60vh] rounded-lg border border-gray-200" />}
    </Modal>
  );
}

/** A labelled value for read-only summaries. */
export function Fact({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="text-sm font-medium text-navy break-words">{value || <span className="text-gray-300">—</span>}</div>
    </div>
  );
}
