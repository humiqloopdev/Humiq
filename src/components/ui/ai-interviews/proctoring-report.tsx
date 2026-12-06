// Anti-Cheating & Proctoring Report, shown on the recruiter's session report when the interview had anti-cheating on.
// It presents recorded evidence only: it never labels a candidate as cheating.
import { useEffect, useState } from 'react';
import { AlertTriangle, Camera, Gauge, Globe, MousePointerClick, ScanFace, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import { Alert, Badge, Card, Modal } from '@/components/ui/common';
import { cn } from '@/lib/utils';
import { getProctoringSnapshot, type ProctoringReport as Report, type ProctoringStatus, type SessionProctoringStatus } from '@/api/aiInterviews/aiInterviewsApi';
import { useProctoringReport } from '@/api/aiInterviews/useAiInterviews';

const STATUS: Record<ProctoringStatus, { label: string; v: 'green' | 'amber' | 'red' | 'gray'; hint: string }> = {
  NO_ACTIVITY: { label: 'No unusual activity detected', v: 'green', hint: 'Nothing flagged in the recorded monitoring data.' },
  ACTIVITY_DETECTED: { label: 'Activity detected', v: 'amber', hint: 'Some events were recorded. Look at the details below.' },
  REVIEW_RECOMMENDED: { label: 'Review recommended', v: 'red', hint: 'The recorded evidence is worth a closer look. It is not proof of misconduct.' },
  UNAVAILABLE: { label: 'Monitoring unavailable', v: 'gray', hint: 'No monitoring data was recorded for this session.' },
};

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

/** "0 minute", "3 minutes", or seconds when under a minute and non-zero. */
export function fmtOutside(ms: number) {
  if (ms <= 0) return '0 minute';
  if (ms < 60_000) return `${Math.round(ms / 1000)} seconds`;
  const m = Math.round(ms / 60_000);
  return `${m} minute${m === 1 ? '' : 's'}`;
}
const fmtElapsed = (sec: number | null) => (sec === null ? '' : sec < 90 ? `${Math.max(1, Math.round(sec / 60))} min` : `${Math.round(sec / 60)} mins`);
const fmtSpeed = (kbps: number) => (kbps >= 1024 ? `${(kbps / 1024).toFixed(1)} MBps` : `${Math.round(kbps)} KBps`);

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'amber' }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5" data-testid="proctor-stat">
      <div className={cn('text-xl font-bold text-navy', tone === 'amber' && 'text-amber')}>{value}</div>
      <div className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{label}</div>
    </div>
  );
}

function Heading({ children, icon }: { children: React.ReactNode; icon: React.ReactNode }) {
  return <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-navy"><span className="text-gray-400">{icon}</span>{children}</h3>;
}

function Table({ head, children, label }: { head: string[]; children: React.ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[460px] text-left text-sm" aria-label={label}>
        <thead><tr className="border-b border-gray-200 text-gray-700">{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-100 text-gray-700">{children}</tbody>
      </table>
    </div>
  );
}

/** Fetches a snapshot through the authenticated API and shows it from a temporary object URL. */
function useSnapshotUrl(sessionId: string, eventId: string) {
  const [state, setState] = useState<{ url?: string; error?: boolean }>({});
  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    getProctoringSnapshot(sessionId, eventId)
      .then((blob) => { if (cancelled) return; url = URL.createObjectURL(blob); setState({ url }); })
      .catch(() => { if (!cancelled) setState({ error: true }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [sessionId, eventId]);
  return state;
}

function Thumb({ sessionId, snap, onOpen, label: given, caption }: { sessionId: string; snap: Report['snapshots'][number]; onOpen: (url: string, label: string) => void; label?: string; caption?: string }) {
  const { url, error } = useSnapshotUrl(sessionId, snap.id);
  const label = given ?? (snap.elapsedSec !== null ? fmtElapsed(snap.elapsedSec) : new Date(snap.at).toLocaleTimeString());
  return (
    <button
      type="button"
      disabled={!url}
      onClick={() => url && onOpen(url, `${label} · ${fmtDateTime(snap.at)}`)}
      className="relative h-[110px] w-[150px] flex-shrink-0 snap-start overflow-hidden rounded-lg border border-gray-200 bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-green"
      aria-label={`Open webcam snapshot from ${label}`}
    >
      <span className="absolute left-1 top-1 z-10 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-gray-700">{label}</span>
      {caption && <span className="absolute bottom-1 left-1 z-10 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{caption}</span>}
      {url ? <img src={url} alt={`Webcam snapshot at ${label}`} className="h-full w-full object-cover" /> :
        error ? <span className="flex h-full items-center justify-center px-2 text-center text-[11px] text-gray-400">Image unavailable</span> :
        <span className="block h-full w-full animate-pulse bg-gray-200" aria-hidden />}
    </button>
  );
}


const SESSION_STATUS: Record<SessionProctoringStatus, { label: string; v: 'green' | 'amber' | 'red' | 'gray' }> = {
  NO_UNUSUAL_ACTIVITY: { label: 'No unusual activity detected', v: 'green' },
  MOVED_AWAY: { label: 'Candidate moved away from screen', v: 'red' },
  RETURNED: { label: 'Candidate returned to screen', v: 'amber' },
  CAMERA_UNAVAILABLE: { label: 'Camera unavailable', v: 'gray' },
  UNAVAILABLE: { label: 'Monitoring unavailable', v: 'gray' },
};
const REASON: Record<string, string> = { NO_FACE: 'Face not visible', HEAD_TURNED: 'Head turned away' };
/** "0 min", "5 mins": whole minutes from the start of the interview. */
const fmtAtMin = (sec: number | null) => (sec === null ? '' : `${Math.floor(sec / 60)} min${Math.floor(sec / 60) > 1 ? 's' : ''}`);
const fmtAway = (ms: number | null) => (ms === null ? 'Not recorded' : ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} sec` : fmtOutside(ms));

function SessionProctoring({ sessionId, report, onOpen }: { sessionId: string; report: Report; onOpen: (url: string, label: string) => void }) {
  const ses = report.session;
  const st = SESSION_STATUS[ses.status];
  // Evidence from every episode in time order, numbered "Screenshot 1, 2, 3" like the reference.
  const shots = ses.episodes.flatMap((ep, ei) => ep.shots.map((sh) => ({ ...sh, episode: ei + 1 })));
  return (
    <section aria-label="Session proctoring">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Heading icon={<ScanFace size={15} />}>Session proctoring</Heading>
        <Badge v={st.v}>{st.label}</Badge>
      </div>

      {ses.totalAwayEvents > 0 && (
        <div role="alert" data-testid="away-warning" className="mb-4 flex items-start gap-3 rounded-xl border-2 border-red bg-red-lt/40 px-4 py-3">
          <AlertTriangle size={20} className="mt-0.5 flex-shrink-0 text-red" aria-hidden />
          <div>
            <div className="text-sm font-bold text-red">Candidate moved away from the screen during the test</div>
            <ul className="mt-1 list-inside list-disc text-sm text-gray-700"><li>Please review the screenshots.</li></ul>
          </div>
        </div>
      )}

      {ses.status === 'CAMERA_UNAVAILABLE' && <div className="mb-3"><Alert v="warning">The camera was not available, so screen presence could not be monitored. The interview continued normally.</Alert></div>}
      {ses.status === 'UNAVAILABLE' && <p className="mb-3 px-3 text-sm text-gray-500">No screen presence data was recorded for this session.</p>}
      {ses.lowLight && <p className="mb-3 px-3 text-xs text-gray-500">The camera image was very dark at some point, so face detection was paused for that time rather than counting it as an absence.</p>}

      {shots.length > 0 && (
        <div className="mb-4">
          <div className="flex snap-x gap-3 overflow-x-auto pb-3" data-testid="session-timeline">
            {shots.map((sh, i) => (
              <Thumb key={sh.id} sessionId={sessionId} snap={sh} onOpen={onOpen}
                label={`Screenshot ${i + 1}`} caption={`${fmtAtMin(sh.elapsedSec)}${sh.source === 'SCREEN' ? ' · screen' : ''}`} />
            ))}
          </div>
          <Table label="Screenshots" head={['Screenshot', 'Event']}>
            {shots.map((sh, i) => <tr key={sh.id}><td className="px-3 py-1.5">Screenshot {i + 1}</td><td className="px-3 py-1.5">{fmtAtMin(sh.elapsedSec)}{sh.source === 'SCREEN' ? ' (screen)' : ''}</td></tr>)}
          </Table>
        </div>
      )}

      {ses.episodes.length > 0 && (
        <div className="mb-3">
          <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Screen-away events" value={ses.totalAwayEvents} tone="amber" />
            <Stat label="Total time away" value={fmtAway(ses.totalAwayMs)} />
            <Stat label="Screen sharing" value={ses.screenSharing === 'GRANTED' ? 'Shared' : ses.screenSharing === 'DENIED' ? 'Declined' : 'Not shared'} />
          </div>
          <Table label="Screen-away events" head={['No.', 'Left screen', 'Returned', 'Duration', 'Reason']}>
            {ses.episodes.map((ep, i) => (
              <tr key={ep.id}>
                <td className="px-3 py-2">{i + 1}</td>
                <td className="px-3 py-2">{fmtDateTime(ep.startAt)}</td>
                <td className="px-3 py-2">{ep.endAt ? fmtDateTime(ep.endAt) : <span className="text-gray-500">Did not return on record</span>}</td>
                <td className="px-3 py-2">{fmtAway(ep.durationMs)}{ep.open && ep.durationMs !== null ? ' (until session end)' : ''}</td>
                <td className="px-3 py-2">{REASON[ep.reason] ?? ep.reason}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}

      {ses.totalAwayEvents === 0 && ses.status === 'NO_UNUSUAL_ACTIVITY' && (
        <p className="px-3 text-sm text-gray-600">The candidate stayed in front of the camera for the whole session.</p>
      )}
      <p className="mt-2 px-3 text-[11px] text-gray-400">Face detection can miss a face in poor light or at an angle. Treat these events as a prompt to review, not as proof.</p>
    </section>
  );
}

export function ProctoringReportView({ sessionId, report }: { sessionId: string; report: Report }) {
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);
  const { summary: s, config } = report;
  const st = STATUS[report.status];
  const cameraProblem = report.camera.find((c) => c.status !== 'GRANTED');

  return (
    <Card className="break-inside-avoid" >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-display font-bold text-navy">
          {report.status === 'NO_ACTIVITY' ? <ShieldCheck size={18} className="text-green" /> : <ShieldAlert size={18} className="text-amber" />}
          Anti-Cheating &amp; Proctoring Report
        </h2>
        <Badge v={st.v}>{st.label}</Badge>
      </div>
      <p className="mb-4 text-xs text-gray-500">{st.hint} This report shows recorded evidence for you to review. A single event does not mean a candidate cheated.</p>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total tab switches" value={s.tabSwitches} tone={s.tabSwitches > 3 ? 'amber' : undefined} />
        <Stat label="Time outside interview" value={fmtOutside(s.timeOutsideMs)} />
        <Stat label="IP changes" value={s.ipChanges} tone={s.ipChanges > 0 ? 'amber' : undefined} />
        <Stat label="Network interruptions" value={s.networkInterruptions} />
        <Stat label="Webcam snapshots" value={s.snapshots} />
        <Stat label="Monitoring events" value={s.monitoringEvents} />
      </div>

      <div className="space-y-7">
        {config.ip && (
          <section aria-label="IP proctoring">
            <Heading icon={<Globe size={15} />}>IP proctoring</Heading>
            {report.ips.length === 0 ? <p className="px-3 text-sm text-gray-500">No IP address was recorded.</p> : (
              <Table label="IP proctoring" head={['No.', 'IP address', 'Location', 'Timestamp']}>
                {report.ips.map((r) => (
                  <tr key={r.no}><td className="px-3 py-2">{r.no}</td><td className="px-3 py-2 font-mono text-[13px]">{r.ip}</td><td className="px-3 py-2">{r.location ?? 'Not available'}</td><td className="px-3 py-2">{fmtDateTime(r.at)}</td></tr>
                ))}
              </Table>
            )}
          </section>
        )}

        {(config.web || s.tabSwitches > 0 || s.focusLosses > 0) && (
          <section aria-label="Web proctoring">
            <Heading icon={<MousePointerClick size={15} />}>Web proctoring</Heading>
            <div className="space-y-1 px-3 text-sm text-gray-700">
              <div>Number of tab switches during the test: <b>{s.tabSwitches}</b></div>
              <div>Time spent outside test window: <b>{fmtOutside(s.timeOutsideMs)}</b></div>
              <div>Browser focus-loss events: <b>{s.focusLosses}</b></div>
              {s.pastes > 0 && <div>Paste events: <b>{s.pastes}</b></div>}
              <div>Recorded monitoring events: <b>{s.monitoringEvents}</b></div>
            </div>
          </section>
        )}

        {config.speed && (
          <section aria-label="Speed proctoring">
            <Heading icon={<Gauge size={15} />}>Speed proctoring</Heading>
            {report.speeds.length === 0 ? <p className="px-3 text-sm text-gray-500">No network speed measurement was completed.</p> : (
              <Table label="Speed proctoring" head={['No.', 'Speed', 'Timestamp']}>
                {report.speeds.map((r) => <tr key={r.no}><td className="px-3 py-2">{r.no}</td><td className="px-3 py-2">{fmtSpeed(r.kbps)}</td><td className="px-3 py-2">{fmtDateTime(r.at)}</td></tr>)}
              </Table>
            )}
            <p className="mt-2 flex items-center gap-1.5 px-3 text-xs text-gray-500">
              <WifiOff size={12} />Connection interruptions: <b className="text-gray-700">{s.networkInterruptions}</b>
            </p>
          </section>
        )}

        {config.video && (
          <section aria-label="Video proctoring">
            <Heading icon={<Camera size={15} />}>Video proctoring</Heading>
            {cameraProblem && (
              <div className="mb-3"><Alert v="warning">
                {cameraProblem.status === 'DENIED' ? 'The candidate did not allow camera access.' : 'The camera was unavailable or stopped during the interview.'} The interview continued without snapshots from that point.
              </Alert></div>
            )}
            {report.snapshots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 px-4 py-8 text-center text-sm text-gray-500" data-testid="no-snapshots">
                <Camera size={22} className="mx-auto mb-2 text-gray-300" />No webcam snapshots were captured for this session.
              </div>
            ) : (
              <div className="flex snap-x gap-3 overflow-x-auto pb-3" data-testid="snapshot-timeline">
                {report.snapshots.map((snap) => <Thumb key={snap.id} sessionId={sessionId} snap={snap} onOpen={(url, label) => setPreview({ url, label })} />)}
              </div>
            )}
          </section>
        )}

        {report.session?.enabled && <SessionProctoring sessionId={sessionId} report={report} onOpen={(url, label) => setPreview({ url, label })} />}
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.label ?? 'Snapshot'}>
        {preview && <img src={preview.url} alt={`Enlarged webcam snapshot, ${preview.label}`} className="w-full rounded-lg" />}
      </Modal>
    </Card>
  );
}

/** Loads the report and shows skeleton, error or content. Renders nothing for interviews without anti-cheating and no history. */
export function ProctoringReportSection({ sessionId }: { sessionId: string }) {
  const q = useProctoringReport(sessionId);
  if (q.isLoading) {
    return <Card><div className="space-y-3" aria-busy="true" aria-label="Loading proctoring report"><div className="h-6 w-64 animate-pulse rounded bg-gray-100" /><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-gray-100" />)}</div></div></Card>;
  }
  if (q.error) return <Alert v="error">Could not load the anti-cheating report.</Alert>;
  if (!q.data || !q.data.enabled) return null;
  return <ProctoringReportView sessionId={sessionId} report={q.data} />;
}
