// Recruiter-facing options shown under the Anti-Cheating switch (create screen and interview settings).
import { Camera, Gauge, Globe, MousePointerClick, ScanFace } from 'lucide-react';
import type { ProctoringConfig } from '@/api/aiInterviews/aiInterviewsApi';

export const DEFAULT_PROCTORING: ProctoringConfig = { ip: true, web: true, speed: true, video: true, session: true, snapshotIntervalMinutes: 2 };

/** The schedule the candidate's browser follows: 1 minute in, then every `interval` minutes. */
export const snapshotMinutes = (interval: number, upTo = 9) => {
  const out: number[] = [];
  for (let m = 1; m <= upTo; m += Math.max(1, interval)) out.push(m);
  return out;
};

const ITEMS: { key: 'ip' | 'web' | 'speed' | 'video' | 'session'; icon: React.ReactNode; title: string; sub: string }[] = [
  { key: 'ip', icon: <Globe size={15} />, title: 'IP address monitoring', sub: "Records the candidate's IP address and location when available" },
  { key: 'web', icon: <MousePointerClick size={15} />, title: 'Web activity monitoring', sub: 'Tab switches, window focus loss and time outside the interview window' },
  { key: 'speed', icon: <Gauge size={15} />, title: 'Internet speed monitoring', sub: 'Measured connection speed and network interruptions' },
  { key: 'video', icon: <Camera size={15} />, title: 'Video monitoring', sub: 'Periodic webcam snapshots, shown in the results timeline' },
  { key: 'session', icon: <ScanFace size={15} />, title: 'Session proctoring', sub: 'Detects when the candidate leaves the camera frame and keeps timestamped evidence screenshots' },
];

export function ProctoringOptions({ value, onChange }: { value: ProctoringConfig; onChange: (v: ProctoringConfig) => void }) {
  return (
    <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50/60 px-3 py-2" data-testid="proctoring-options">
      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Monitoring</div>
      <div className="divide-y divide-gray-100">
        {ITEMS.map((it) => (
          <label key={it.key} className="flex cursor-pointer items-start gap-3 py-2">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-green"
              checked={!!value[it.key]}
              onChange={(e) => onChange({ ...value, [it.key]: e.target.checked })}
              aria-label={it.title}
            />
            <span className="mt-0.5 text-gray-400">{it.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-navy">{it.title}</span>
              <span className="block text-xs text-gray-400">{it.sub}</span>
            </span>
          </label>
        ))}
      </div>
      {value.video && (
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 py-2 text-xs text-gray-600">
          <label htmlFor="snapshot-interval" className="font-semibold">Snapshot interval</label>
          <select
            id="snapshot-interval"
            className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs"
            value={value.snapshotIntervalMinutes}
            onChange={(e) => onChange({ ...value, snapshotIntervalMinutes: Number(e.target.value) })}
          >
            {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>Every {n} min</option>)}
          </select>
          <span className="text-gray-400">At {snapshotMinutes(value.snapshotIntervalMinutes).join(', ')}… min</span>
        </div>
      )}
      <p className="border-t border-gray-100 pt-2 text-[11px] text-gray-400">
        Candidates are told what is monitored and must allow camera access. Evidence is visible only to you and is deleted automatically after the retention period.
      </p>
    </div>
  );
}
