import { describe, expect, it } from 'vitest';
import {
  buildProctoringReport, cleanClientEvent, DEFAULT_PROCTORING, effectiveConfig, LEGACY_PROCTORING, locationFromHeaders,
  normalizeIp, normalizeProctoringConfig, snapshotSchedule, timeOutsideMs,
} from './proctoring';

const start = new Date('2026-01-01T10:00:00Z');
const at = (min: number) => +new Date(start.getTime() + min * 60_000);
const session = { startedAt: start };
const now = new Date(start.getTime() + 30 * 60_000);

describe('config', () => {
  it('normalizes input and clamps the interval', () => {
    expect(normalizeProctoringConfig({ ip: true, web: 'yes', video: true, snapshotIntervalMinutes: 99 })).toEqual({ ip: true, web: false, speed: false, video: true, session: false, snapshotIntervalMinutes: 10 });
    expect(normalizeProctoringConfig({ snapshotIntervalMinutes: 'abc' })?.snapshotIntervalMinutes).toBe(2);
    expect(normalizeProctoringConfig(null)).toBeNull();
    expect(normalizeProctoringConfig('x')).toBeNull();
  });
  it('runs nothing when anti-cheating is off, and only web logging for legacy interviews', () => {
    expect(effectiveConfig(false, DEFAULT_PROCTORING)).toMatchObject({ ip: false, web: false, speed: false, video: false });
    expect(effectiveConfig(true, null)).toEqual(LEGACY_PROCTORING);
    expect(effectiveConfig(true, { ip: true, web: true, speed: true, video: true, snapshotIntervalMinutes: 3 }).video).toBe(true);
  });
  it('builds the 1,3,5,7,9 schedule by default', () => {
    expect(snapshotSchedule(2, 10)).toEqual([1, 3, 5, 7, 9]);
    expect(snapshotSchedule(5, 20)).toEqual([1, 6, 11, 16]);
    expect(snapshotSchedule(2, null).length).toBeLessThanOrEqual(60);
  });
});

describe('cleanClientEvent', () => {
  const cfg = DEFAULT_PROCTORING;
  it('drops unknown types and server-only types', () => {
    expect(cleanClientEvent({ type: 'IP', at: at(1) }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'SNAPSHOT', at: at(1) }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'NOPE' }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent(null, cfg, session, now)).toBeNull();
  });
  it('drops events whose feature is switched off', () => {
    expect(cleanClientEvent({ type: 'TAB_HIDDEN', at: at(1) }, { ...cfg, web: false }, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'AWAY_START', at: at(1), data: { awayId: 'abcdefgh1' } }, { ...cfg, session: false }, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'CONSENT', at: at(1), data: { items: ['camera'] } }, { ...cfg, web: false, speed: false, video: false }, session, now)).not.toBeNull();
  });
  it('trusts the client time only inside the session window', () => {
    expect(+cleanClientEvent({ type: 'TAB_HIDDEN', at: at(5) }, cfg, session, now)!.occurredAt).toBe(at(5));
    expect(+cleanClientEvent({ type: 'TAB_HIDDEN', at: at(-600) }, cfg, session, now)!.occurredAt).toBe(+now);
    expect(+cleanClientEvent({ type: 'TAB_HIDDEN', at: at(500) }, cfg, session, now)!.occurredAt).toBe(+now);
    expect(+cleanClientEvent({ type: 'TAB_HIDDEN', at: 'x' }, cfg, session, now)!.occurredAt).toBe(+now);
  });
  it('only accepts real speed measurements', () => {
    expect(cleanClientEvent({ type: 'SPEED', at: at(1), data: { kbps: 618, bytes: 262144, ms: 424 } }, cfg, session, now)!.data).toEqual({ kbps: 618, bytes: 262144, ms: 424 });
    expect(cleanClientEvent({ type: 'SPEED', at: at(1), data: { kbps: 0, bytes: 1, ms: 1 } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'SPEED', at: at(1), data: { kbps: 618 } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'SPEED', at: at(1), data: { kbps: 'fast', bytes: 1, ms: 1 } }, cfg, session, now)).toBeNull();
  });
  it('validates camera status and clamps durations', () => {
    expect(cleanClientEvent({ type: 'CAMERA', at: at(1), data: { status: 'HACKED' } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'TAB_VISIBLE', at: at(2), data: { durationMs: -5 } }, cfg, session, now)!.data).toEqual({});
    expect(cleanClientEvent({ type: 'TAB_VISIBLE', at: at(2), data: { durationMs: 1e12 } }, cfg, session, now)!.data).toEqual({ durationMs: 12 * 3600_000 });
  });
});

describe('ip helpers', () => {
  it('normalizes and takes the first forwarded hop', () => {
    expect(normalizeIp('::ffff:14.143.179.162')).toBe('14.143.179.162');
    expect(normalizeIp('1.2.3.4, 10.0.0.1')).toBe('1.2.3.4');
    expect(normalizeIp(undefined)).toBeNull();
  });
  it('labels private addresses and never guesses a location', () => {
    expect(locationFromHeaders({}, '::1')).toBe('Local network');
    expect(locationFromHeaders({}, '14.143.179.162')).toBeNull();
    expect(locationFromHeaders({ 'x-vercel-ip-city': 'Bengaluru', 'x-vercel-ip-country-region': 'KA', 'x-vercel-ip-country': 'IN' }, '14.143.179.162')).toBe('Bengaluru, KA, IN');
    expect(locationFromHeaders({ 'cf-ipcountry': 'XX' }, '14.143.179.162')).toBeNull();
  });
});

describe('timeOutsideMs', () => {
  it('counts overlapping tab and focus spans once', () => {
    const ev = [
      { id: '1', type: 'TAB_VISIBLE', occurredAt: new Date(at(5)), data: { durationMs: 60_000 } },
      { id: '2', type: 'FOCUS_GAINED', occurredAt: new Date(at(5) + 1000), data: { durationMs: 62_000 } },
      { id: '3', type: 'FOCUS_GAINED', occurredAt: new Date(at(10)), data: { durationMs: 30_000 } },
    ];
    expect(timeOutsideMs(ev)).toBe(62_000 + 30_000);
    expect(timeOutsideMs([])).toBe(0);
  });
});

describe('buildProctoringReport', () => {
  const base = { enabled: true, config: DEFAULT_PROCTORING };
  const e = (type: string, min: number, data: any = {}, id = type + min) => ({ id, type, occurredAt: new Date(at(min)), data });

  it('is unavailable when disabled or when nothing was recorded', () => {
    expect(buildProctoringReport({ ...base, enabled: false, events: [], legacy: [] }).status).toBe('UNAVAILABLE');
    expect(buildProctoringReport({ ...base, events: [], legacy: [] }).status).toBe('UNAVAILABLE');
  });
  it('reports no unusual activity for a clean session', () => {
    const r = buildProctoringReport({ ...base, events: [e('IP', 0, { ip: '1.1.1.1' }), e('SPEED', 1, { kbps: 618 }), e('SNAPSHOT', 1, { elapsedSec: 60 })], legacy: [] });
    expect(r.status).toBe('NO_ACTIVITY');
    expect(r.summary).toMatchObject({ tabSwitches: 0, snapshots: 1, ipChanges: 0 });
    expect(r.speeds[0]).toMatchObject({ no: 1, kbps: 618 });
  });
  it('flags activity without calling it cheating, and recommends review for heavier evidence', () => {
    const light = buildProctoringReport({ ...base, events: [e('TAB_HIDDEN', 3), e('TAB_VISIBLE', 3, { durationMs: 4000 }), e('TAB_HIDDEN', 6)], legacy: [] });
    expect(light.status).toBe('ACTIVITY_DETECTED');
    expect(light.summary.tabSwitches).toBe(2);
    const heavy = buildProctoringReport({ ...base, events: [e('IP', 0, { ip: '1.1.1.1' }), e('IP', 9, { ip: '2.2.2.2' })], legacy: [] });
    expect(heavy.summary.ipChanges).toBe(1);
    expect(heavy.status).toBe('REVIEW_RECOMMENDED');
  });
  it('includes tab and focus events from before this feature existed', () => {
    const r = buildProctoringReport({ ...base, config: { ...DEFAULT_PROCTORING, web: true }, events: [], legacy: [{ type: 'tab_switch', timestamp: 1 }, { type: 'focus_lost', timestamp: 2 }, { type: 'paste', timestamp: 3 }] });
    expect(r.summary).toMatchObject({ tabSwitches: 1, focusLosses: 1, pastes: 1 });
    expect(r.status).toBe('ACTIVITY_DETECTED');
  });
  it('counts network interruptions and camera problems', () => {
    const r = buildProctoringReport({ ...base, events: [e('NETWORK_OFFLINE', 2), e('CAMERA', 0, { status: 'DENIED' })], legacy: [] });
    expect(r.summary).toMatchObject({ networkInterruptions: 1, cameraProblems: 1 });
  });
});

describe('session proctoring (screen presence)', () => {
  const base = { enabled: true, config: DEFAULT_PROCTORING };
  const e = (type: string, min: number, data: any = {}, id = type + min + (data.awayId ?? '')) => ({ id, type, occurredAt: new Date(at(min)), data });
  const present = e('PRESENCE', 0, { status: 'ACTIVE' });

  it('accepts away events only with a valid id and only when session proctoring is on', () => {
    const cfg = DEFAULT_PROCTORING;
    expect(cleanClientEvent({ type: 'AWAY_START', at: at(1), data: { awayId: 'away-0001', reason: 'HEAD_TURNED' } }, cfg, session, now)!.data).toEqual({ awayId: 'away-0001', reason: 'HEAD_TURNED' });
    expect(cleanClientEvent({ type: 'AWAY_START', at: at(1), data: { awayId: 'x' } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'AWAY_START', at: at(1), data: { awayId: 'bad id!!!!' } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'AWAY_END', at: at(1), data: { awayId: 'away-0001' } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'AWAY_START', at: at(1), data: { awayId: 'away-0001' } }, { ...cfg, session: false }, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'PRESENCE', at: at(1), data: { status: 'NOPE' } }, cfg, session, now)).toBeNull();
    expect(cleanClientEvent({ type: 'SCREEN', at: at(1), data: { status: 'DENIED' } }, cfg, session, now)!.data).toEqual({ status: 'DENIED' });
  });

  it('is not enabled in legacy or older configs', () => {
    expect(normalizeProctoringConfig({ ip: true, web: true })?.session).toBe(false);
    expect(effectiveConfig(true, null).session).toBe(false);
  });

  it('reports no unusual activity while presence is monitored and nobody left', () => {
    const r = buildProctoringReport({ ...base, events: [present], legacy: [] });
    expect(r.session).toMatchObject({ enabled: true, status: 'NO_UNUSUAL_ACTIVITY', totalAwayEvents: 0, totalAwayMs: 0 });
  });

  it('groups one continuous absence into one episode with its evidence and duration', () => {
    const r = buildProctoringReport({
      ...base,
      events: [
        present,
        e('AWAY_START', 5, { awayId: 'away-0001', reason: 'NO_FACE' }),
        e('AWAY_SHOT', 5, { awayId: 'away-0001', elapsedSec: 300, source: 'CAMERA' }),
        e('AWAY_SHOT', 6, { awayId: 'away-0001', elapsedSec: 360, source: 'SCREEN' }),
        e('AWAY_END', 7, { awayId: 'away-0001', durationMs: 120_000 }),
      ],
      legacy: [],
    });
    expect(r.session.status).toBe('RETURNED');
    expect(r.session.totalAwayEvents).toBe(1);
    expect(r.session.totalAwayMs).toBe(120_000);
    expect(r.session.episodes[0]).toMatchObject({ id: 'away-0001', open: false, durationMs: 120_000 });
    expect(r.session.episodes[0].shots.map((s) => s.source)).toEqual(['CAMERA', 'SCREEN']);
    expect(r.snapshots).toHaveLength(0); // evidence shots do not leak into the Video timeline
  });

  it('lists several absences separately, in time order', () => {
    const r = buildProctoringReport({
      ...base,
      events: [
        present,
        e('AWAY_START', 12, { awayId: 'away-0002' }), e('AWAY_END', 13, { awayId: 'away-0002', durationMs: 60_000 }),
        e('AWAY_START', 4, { awayId: 'away-0001' }), e('AWAY_END', 5, { awayId: 'away-0001', durationMs: 30_000 }),
      ],
      legacy: [],
    });
    expect(r.session.episodes.map((x) => x.id)).toEqual(['away-0001', 'away-0002']);
    expect(r.session.totalAwayMs).toBe(90_000);
  });

  it('marks an absence with no recorded return as open and uses the session end for its length', () => {
    const r = buildProctoringReport({ ...base, events: [present, e('AWAY_START', 5, { awayId: 'away-0001' })], legacy: [], sessionEnd: new Date(at(8)) });
    expect(r.session.status).toBe('MOVED_AWAY');
    expect(r.session.episodes[0]).toMatchObject({ open: true, durationMs: 180_000 });
  });

  it('ignores a duplicated start or end for the same absence when grouping', () => {
    const r = buildProctoringReport({
      ...base,
      events: [present, e('AWAY_START', 5, { awayId: 'away-0001' }, 's1'), e('AWAY_START', 6, { awayId: 'away-0001' }, 's2'), e('AWAY_END', 7, { awayId: 'away-0001', durationMs: 100 }, 'e1'), e('AWAY_END', 8, { awayId: 'away-0001', durationMs: 999 }, 'e2')],
      legacy: [],
    });
    expect(r.session.totalAwayEvents).toBe(1);
    expect(r.session.episodes[0].durationMs).toBe(100);
  });

  it('reports camera unavailable, monitoring unavailable, and disabled correctly', () => {
    expect(buildProctoringReport({ ...base, events: [e('CAMERA', 0, { status: 'DENIED' })], legacy: [] }).session.status).toBe('CAMERA_UNAVAILABLE');
    expect(buildProctoringReport({ ...base, events: [e('PRESENCE', 0, { status: 'UNAVAILABLE' }), e('TAB_HIDDEN', 1)], legacy: [] }).session.status).toBe('UNAVAILABLE');
    expect(buildProctoringReport({ ...base, config: { ...DEFAULT_PROCTORING, session: false }, events: [present], legacy: [] }).session.enabled).toBe(false);
  });

  it('records screen sharing consent only as granted, denied or not shared', () => {
    expect(buildProctoringReport({ ...base, events: [present, e('SCREEN', 1, { status: 'DENIED' })], legacy: [] }).session.screenSharing).toBe('DENIED');
    expect(buildProctoringReport({ ...base, events: [present, e('SCREEN', 1, { status: 'GRANTED' })], legacy: [] }).session.screenSharing).toBe('GRANTED');
    expect(buildProctoringReport({ ...base, events: [present], legacy: [] }).session.screenSharing).toBe('NOT_SHARED');
  });

  it('recommends review after repeated or long absences', () => {
    const many = [1, 3, 5].flatMap((m) => [e('AWAY_START', m, { awayId: `away-000${m}` }), e('AWAY_END', m, { awayId: `away-000${m}`, durationMs: 10_000 })]);
    expect(buildProctoringReport({ ...base, events: [present, ...many], legacy: [] }).status).toBe('REVIEW_RECOMMENDED');
    const one = [e('AWAY_START', 1, { awayId: 'away-0001' }), e('AWAY_END', 1, { awayId: 'away-0001', durationMs: 5000 })];
    expect(buildProctoringReport({ ...base, events: [present, ...one], legacy: [] }).status).toBe('ACTIVITY_DETECTED');
  });
});
