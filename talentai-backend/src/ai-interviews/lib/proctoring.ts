// Pure helpers for the anti-cheating / proctoring feature: config rules, event validation and the report summary.
// Nothing here touches the database, so it is unit-tested directly (proctoring.test.ts).

export interface ProctoringConfig {
  ip: boolean;
  web: boolean;
  speed: boolean;
  video: boolean;
  /** Session proctoring: face presence monitoring with evidence screenshots when the candidate leaves the frame. */
  session: boolean;
  /** Webcam snapshots are taken at 1 min, then every N minutes (1, 1+N, 1+2N, ...). The default of 2 gives 1, 3, 5, 7, 9. */
  snapshotIntervalMinutes: number;
}

export const MIN_SNAPSHOT_INTERVAL = 1;
export const MAX_SNAPSHOT_INTERVAL = 10;
export const MAX_SNAPSHOTS_PER_SESSION = 60;
export const MAX_EVENTS_PER_SESSION = 3000;
export const MAX_EVENTS_PER_REQUEST = 50;
export const MAX_SNAPSHOT_BYTES = 400 * 1024;

export const DEFAULT_PROCTORING: ProctoringConfig = { ip: true, web: true, speed: true, video: true, session: true, snapshotIntervalMinutes: 2 };
/** What an interview with anti-cheating on but no stored config has always done: tab, focus and paste logging only. */
export const LEGACY_PROCTORING: ProctoringConfig = { ip: false, web: true, speed: false, video: false, session: false, snapshotIntervalMinutes: 2 };
export const NO_PROCTORING: ProctoringConfig = { ip: false, web: false, speed: false, video: false, session: false, snapshotIntervalMinutes: 2 };

/** Cleans whatever the client sent. Returns null for "no value" so the column can be cleared. */
export function normalizeProctoringConfig(input: unknown): ProctoringConfig | null {
  if (input === null || input === undefined || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  const n = Number(r.snapshotIntervalMinutes);
  const interval = Number.isFinite(n) ? Math.min(MAX_SNAPSHOT_INTERVAL, Math.max(MIN_SNAPSHOT_INTERVAL, Math.round(n))) : DEFAULT_PROCTORING.snapshotIntervalMinutes;
  return { ip: r.ip === true, web: r.web === true, speed: r.speed === true, video: r.video === true, session: r.session === true, snapshotIntervalMinutes: interval };
}

/** The features that actually run for an interview. Disabled interviews run nothing, whatever is stored. */
export function effectiveConfig(antiCheatingEnabled: boolean, stored: unknown): ProctoringConfig {
  if (!antiCheatingEnabled) return NO_PROCTORING;
  return normalizeProctoringConfig(stored) ?? LEGACY_PROCTORING;
}

/** Minutes (from session start) at which a snapshot is due. */
export function snapshotSchedule(intervalMinutes: number, limitMinutes?: number | null): number[] {
  const step = Math.max(MIN_SNAPSHOT_INTERVAL, intervalMinutes);
  const end = Math.min(limitMinutes && limitMinutes > 0 ? limitMinutes : 180, 180);
  const out: number[] = [];
  for (let m = 1; m <= end && out.length < MAX_SNAPSHOTS_PER_SESSION; m += step) out.push(m);
  return out;
}

/* ── Events ─────────────────────────────────────────────── */

/** Types a candidate's browser may report. IP and SNAPSHOT are created by the server only. */
export const CLIENT_EVENT_TYPES = [
  'TAB_HIDDEN', 'TAB_VISIBLE', 'FOCUS_LOST', 'FOCUS_GAINED', 'NETWORK_OFFLINE', 'NETWORK_ONLINE', 'SPEED', 'CAMERA', 'CONSENT',
  'AWAY_START', 'AWAY_END', 'PRESENCE', 'SCREEN',
] as const;
export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

/** Which config switch a client event type belongs to. */
const FEATURE_OF: Record<ClientEventType, keyof Pick<ProctoringConfig, 'web' | 'speed' | 'video' | 'session'> | 'always'> = {
  TAB_HIDDEN: 'web', TAB_VISIBLE: 'web', FOCUS_LOST: 'web', FOCUS_GAINED: 'web',
  NETWORK_OFFLINE: 'speed', NETWORK_ONLINE: 'speed', SPEED: 'speed',
  CAMERA: 'always', CONSENT: 'always',
  AWAY_START: 'session', AWAY_END: 'session', PRESENCE: 'session', SCREEN: 'session',
};

export { cleanId };
export interface CleanEvent { type: ClientEventType; occurredAt: Date; data: Record<string, unknown> | null }

const CAMERA_STATUS = ['GRANTED', 'DENIED', 'UNAVAILABLE', 'LOST'];
const PRESENCE_STATUS = ['ACTIVE', 'UNAVAILABLE', 'LOW_LIGHT'];
const SCREEN_STATUS = ['GRANTED', 'DENIED', 'ENDED'];
const AWAY_REASONS = ['NO_FACE', 'HEAD_TURNED'];
const cleanId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : undefined);
const clampInt = (v: unknown, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : undefined;
};

/**
 * Validates one reported event. Returns null when it should be dropped (unknown type, feature switched off, bad payload).
 * The client's timestamp is only trusted when it falls between the session start and a minute from now.
 */
export function cleanClientEvent(raw: any, config: ProctoringConfig, session: { startedAt: Date }, now = new Date()): CleanEvent | null {
  if (!raw || typeof raw !== 'object' || !CLIENT_EVENT_TYPES.includes(raw.type)) return null;
  const type = raw.type as ClientEventType;
  const feature = FEATURE_OF[type];
  if (feature !== 'always' && !config[feature]) return null;

  const claimed = new Date(Number(raw.at));
  const ok = !Number.isNaN(+claimed) && +claimed >= +session.startedAt - 60_000 && +claimed <= +now + 60_000;
  const occurredAt = ok ? claimed : now;

  const d = raw.data && typeof raw.data === 'object' ? raw.data : {};
  let data: Record<string, unknown> | null = null;
  switch (type) {
    case 'TAB_VISIBLE': case 'FOCUS_GAINED': case 'NETWORK_ONLINE': {
      const durationMs = clampInt(d.durationMs, 12 * 3600_000);
      data = durationMs === undefined ? {} : { durationMs };
      break;
    }
    case 'SPEED': {
      const kbps = Number(d.kbps), bytes = clampInt(d.bytes, 50_000_000), ms = clampInt(d.ms, 600_000);
      if (!Number.isFinite(kbps) || kbps <= 0 || kbps > 10_000_000 || bytes === undefined || ms === undefined) return null; // only real measurements
      data = { kbps: Math.round(kbps * 10) / 10, bytes, ms };
      break;
    }
    case 'CAMERA': {
      if (!CAMERA_STATUS.includes(d.status)) return null;
      data = { status: d.status };
      break;
    }
    case 'AWAY_START': {
      const awayId = cleanId(d.awayId);
      if (!awayId) return null;
      data = { awayId, reason: AWAY_REASONS.includes(d.reason) ? d.reason : 'NO_FACE' };
      break;
    }
    case 'AWAY_END': {
      const awayId = cleanId(d.awayId);
      const durationMs = clampInt(d.durationMs, 12 * 3600_000);
      if (!awayId || durationMs === undefined) return null;
      data = { awayId, durationMs };
      break;
    }
    case 'PRESENCE': {
      if (!PRESENCE_STATUS.includes(d.status)) return null;
      data = { status: d.status };
      break;
    }
    case 'SCREEN': {
      if (!SCREEN_STATUS.includes(d.status)) return null;
      data = { status: d.status };
      break;
    }
    case 'CONSENT': {
      data = { items: Array.isArray(d.items) ? d.items.filter((x: unknown) => typeof x === 'string').slice(0, 10).map((x: string) => x.slice(0, 40)) : [] };
      break;
    }
    default:
      data = null;
  }
  return { type, occurredAt, data };
}

/* ── IP ─────────────────────────────────────────────────── */

export function normalizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let ip = raw.split(',')[0].trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip.slice(0, 64) || null;
}

export function isPrivateIp(ip: string): boolean {
  return ip === '::1' || ip === '127.0.0.1' || /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || /^f[cd][0-9a-f]{2}:/i.test(ip) || ip.startsWith('fe80:');
}

/** City / state / country supplied by a trusted CDN or proxy header. Nothing is looked up from a third-party service. */
export function locationFromHeaders(headers: Record<string, string | string[] | undefined>, ip: string): string | null {
  if (isPrivateIp(ip)) return 'Local network';
  const h = (k: string) => {
    const v = headers[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (!s) return '';
    try { return decodeURIComponent(s).trim(); } catch { return s.trim(); }
  };
  const parts = [h('x-vercel-ip-city'), h('x-vercel-ip-country-region'), h('x-vercel-ip-country') || h('cf-ipcountry') || h('x-country-code')]
    .filter((p) => p && p !== 'XX' && p !== 'T1');
  return parts.length ? parts.join(', ').slice(0, 120) : null;
}

/* ── Report ─────────────────────────────────────────────── */

export interface StoredEvent { id: string; type: string; occurredAt: Date | string; data: any }
export interface LegacyViolation { type: string; timestamp: number; detail?: string }

export type ProctoringStatus = 'NO_ACTIVITY' | 'ACTIVITY_DETECTED' | 'REVIEW_RECOMMENDED' | 'UNAVAILABLE';
export type SessionStatus = 'NO_UNUSUAL_ACTIVITY' | 'MOVED_AWAY' | 'RETURNED' | 'CAMERA_UNAVAILABLE' | 'UNAVAILABLE';

export interface AwayEpisode {
  id: string;
  reason: string;
  startAt: Date | string;
  endAt: Date | string | null;
  /** Null only when the candidate never came back on record and the session end is unknown. */
  durationMs: number | null;
  /** True when no return was recorded (page closed or refreshed while away, or the session ended). */
  open: boolean;
  shots: { id: string; at: Date | string; elapsedSec: number | null; source: string }[];
}

/** Groups AWAY_START / AWAY_END / AWAY_SHOT rows into one episode per continuous absence. */
export function buildAwayEpisodes(events: StoredEvent[], sessionEnd: Date | string | null): AwayEpisode[] {
  const byId = new Map<string, AwayEpisode>();
  const order: string[] = [];
  const get = (id: string) => {
    let ep = byId.get(id);
    if (!ep) { ep = { id, reason: 'NO_FACE', startAt: '', endAt: null, durationMs: null, open: true, shots: [] }; byId.set(id, ep); order.push(id); }
    return ep;
  };
  for (const e of events) {
    const id = e.data?.awayId as string | undefined;
    if (!id) continue;
    if (e.type === 'AWAY_START') { const ep = get(id); if (!ep.startAt) { ep.startAt = e.occurredAt; ep.reason = e.data?.reason ?? 'NO_FACE'; } }
    else if (e.type === 'AWAY_END') { const ep = get(id); if (!ep.endAt) { ep.endAt = e.occurredAt; ep.open = false; ep.durationMs = Number.isFinite(e.data?.durationMs) ? e.data.durationMs : null; } }
    else if (e.type === 'AWAY_SHOT') get(id).shots.push({ id: e.id, at: e.occurredAt, elapsedSec: Number.isFinite(e.data?.elapsedSec) ? e.data.elapsedSec : null, source: e.data?.source === 'SCREEN' ? 'SCREEN' : 'CAMERA' });
  }
  return order.map((id) => byId.get(id)!).filter((ep) => ep.startAt).sort((a, b) => ts(a.startAt) - ts(b.startAt)).map((ep) => {
    if (ep.open && ep.durationMs === null && sessionEnd) ep.durationMs = Math.max(0, ts(sessionEnd) - ts(ep.startAt));
    if (ep.durationMs === null && ep.endAt) ep.durationMs = Math.max(0, ts(ep.endAt) - ts(ep.startAt));
    return ep;
  });
}

const ts = (d: Date | string) => +new Date(d);

/** Total time the candidate was away, counting overlapping tab / focus intervals once. */
export function timeOutsideMs(events: StoredEvent[]): number {
  const spans = events
    .filter((e) => (e.type === 'TAB_VISIBLE' || e.type === 'FOCUS_GAINED') && Number.isFinite(e.data?.durationMs))
    .map((e) => [ts(e.occurredAt) - e.data.durationMs, ts(e.occurredAt)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  let total = 0, curStart = 0, curEnd = 0;
  for (const [s, e] of spans) {
    if (!curEnd || s > curEnd) { total += curEnd - curStart; curStart = s; curEnd = e; } else curEnd = Math.max(curEnd, e);
  }
  return total + (curEnd - curStart);
}

export function buildProctoringReport(input: {
  enabled: boolean;
  config: ProctoringConfig;
  events: StoredEvent[];
  legacy: LegacyViolation[];
  sessionEnd?: Date | string | null;
}) {
  const { enabled, config, events, legacy } = input;
  const by = (t: string) => events.filter((e) => e.type === t);

  const ips: { no: number; ip: string; location: string | null; at: Date | string }[] = by('IP').map((e, i) => ({ no: i + 1, ip: e.data?.ip ?? '', location: e.data?.location ?? null, at: e.occurredAt }));
  const speeds = by('SPEED').map((e, i) => ({ no: i + 1, kbps: e.data?.kbps as number, at: e.occurredAt }));
  const snapshots = by('SNAPSHOT').map((e) => ({ id: e.id, at: e.occurredAt, elapsedSec: Number.isFinite(e.data?.elapsedSec) ? (e.data.elapsedSec as number) : null }));
  const camera = by('CAMERA').map((e) => ({ status: e.data?.status as string, at: e.occurredAt }));

  const episodes = buildAwayEpisodes(events, input.sessionEnd ?? null);
  const presence = by('PRESENCE').map((e) => e.data?.status as string);
  const screen = by('SCREEN').map((e) => e.data?.status as string);
  const cameraBad = camera.some((c) => c.status === 'DENIED' || c.status === 'UNAVAILABLE' || c.status === 'LOST');
  const totalAwayMs = episodes.reduce((n, e) => n + (e.durationMs ?? 0), 0);
  let sessionStatus: SessionStatus;
  if (!enabled || !config.session) sessionStatus = 'UNAVAILABLE';
  else if (episodes.length) sessionStatus = episodes.some((e) => e.open) ? 'MOVED_AWAY' : 'RETURNED';
  else if (cameraBad && !presence.includes('ACTIVE')) sessionStatus = 'CAMERA_UNAVAILABLE';
  else if (presence.includes('ACTIVE')) sessionStatus = 'NO_UNUSUAL_ACTIVITY';
  else sessionStatus = 'UNAVAILABLE';

  // Sessions recorded before this feature kept tab / focus loss in antiCheatingLog; fold those in so history still reads correctly.
  const legacyTab = legacy.filter((v) => v.type === 'tab_switch').length;
  const legacyFocus = legacy.filter((v) => v.type === 'focus_lost').length;
  const paste = legacy.filter((v) => v.type === 'paste').length;

  const tabSwitches = by('TAB_HIDDEN').length + legacyTab;
  const focusLosses = by('FOCUS_LOST').length + legacyFocus;
  const outsideMs = timeOutsideMs(events);
  const ipChanges = Math.max(0, new Set(ips.map((i) => i.ip)).size - 1);
  const interruptions = by('NETWORK_OFFLINE').length;
  const cameraProblems = camera.filter((c) => c.status !== 'GRANTED').length;
  const monitoringEvents = events.filter((e) => !['SNAPSHOT', 'AWAY_SHOT', 'SPEED', 'IP', 'CONSENT', 'PRESENCE'].includes(e.type)).length + legacy.length;

  let status: ProctoringStatus;
  if (!enabled) status = 'UNAVAILABLE';
  else if (events.length === 0 && legacy.length === 0) status = 'UNAVAILABLE';
  else if (tabSwitches + focusLosses + paste === 0 && ipChanges === 0 && interruptions === 0 && cameraProblems === 0 && episodes.length === 0) status = 'NO_ACTIVITY';
  else if (tabSwitches > 3 || outsideMs > 60_000 || ipChanges > 0 || paste > 2 || episodes.length >= 3 || totalAwayMs > 60_000) status = 'REVIEW_RECOMMENDED';
  else status = 'ACTIVITY_DETECTED';

  return {
    enabled,
    config,
    status,
    summary: {
      tabSwitches, focusLosses, timeOutsideMs: outsideMs, ipChanges, networkInterruptions: interruptions,
      snapshots: snapshots.length, monitoringEvents, pastes: paste, cameraProblems,
    },
    ips, speeds, snapshots, camera,
    session: {
      enabled: enabled && config.session,
      status: sessionStatus,
      totalAwayEvents: episodes.length,
      totalAwayMs,
      lowLight: presence.includes('LOW_LIGHT'),
      screenSharing: screen.includes('GRANTED') ? 'GRANTED' : screen.includes('DENIED') ? 'DENIED' : 'NOT_SHARED',
      episodes,
    },
  };
}
