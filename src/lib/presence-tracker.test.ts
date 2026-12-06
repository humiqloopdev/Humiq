import { describe, expect, it } from 'vitest';
import { createPresenceTracker, type PresenceEvent, type PresenceSample } from './presence-tracker';
import { isHeadTurned } from './face-presence';

/** Runs one sample per second, collecting every event. */
function run(samples: Omit<PresenceSample, 't'>[], opts?: Parameters<typeof createPresenceTracker>[0]) {
  const tr = createPresenceTracker(opts);
  const out: PresenceEvent[] = [];
  samples.forEach((s, i) => { const e = tr.push({ ...s, t: 1000 * (i + 1) }); if (e) out.push(e); });
  return out;
}
const face = (n: number) => Array.from({ length: n }, () => ({ face: true }));
const gone = (n: number) => Array.from({ length: n }, () => ({ face: false }));

describe('createPresenceTracker', () => {
  it('stays quiet while the candidate is visible', () => {
    expect(run(face(60))).toEqual([]);
  });

  it('ignores a brief absence (a blink or one failed detection)', () => {
    expect(run([...face(5), ...gone(3), ...face(5)])).toEqual([]);
  });

  it('reports an absence after five continuous missed samples, dated from the first miss', () => {
    const ev = run([...face(3), ...gone(5)]);
    expect(ev).toEqual([{ type: 'away_start', t: 4000, reason: 'NO_FACE' }]);
  });

  it('reports one event for one long absence, however long it lasts', () => {
    const ev = run([...face(2), ...gone(300)]);
    expect(ev.filter((e) => e.type === 'away_start')).toHaveLength(1);
  });

  it('reports the return with the duration, only after two present samples', () => {
    const ev = run([...face(2), ...gone(10), ...face(1)]);
    expect(ev.filter((e) => e.type === 'away_end')).toHaveLength(0); // one sample is not enough
    const ev2 = run([...face(2), ...gone(10), ...face(2)]);
    expect(ev2.map((e) => e.type)).toEqual(['away_start', 'away_end']);
    const end = ev2[1] as Extract<PresenceEvent, { type: 'away_end' }>;
    expect(end.durationMs).toBe(end.t - 3000);
  });

  it('does not end the absence on a single flicker of presence', () => {
    const ev = run([...face(2), ...gone(6), { face: true }, ...gone(3), ...face(2)]);
    expect(ev.map((e) => e.type)).toEqual(['away_start', 'away_end']);
  });

  it('records separate absences separately', () => {
    const ev = run([...face(2), ...gone(6), ...face(3), ...gone(6), ...face(3)]);
    expect(ev.map((e) => e.type)).toEqual(['away_start', 'away_end', 'away_start', 'away_end']);
  });

  it('treats a turned head like an absence, and labels it', () => {
    const turned = Array.from({ length: 6 }, () => ({ face: true, turned: true }));
    expect(run([...face(2), ...turned])).toEqual([{ type: 'away_start', t: 3000, reason: 'HEAD_TURNED' }]);
    expect(run([...face(2), ...turned.slice(0, 3), ...gone(3)])[0]).toMatchObject({ reason: 'NO_FACE' });
  });

  it('never calls an absence from dark frames (poor light or a covered lens)', () => {
    const dark = Array.from({ length: 30 }, () => ({ face: false, dark: true }));
    expect(run([...face(2), ...dark, ...face(2)])).toEqual([]);
  });

  it('does not let dark frames end an absence or reset its count', () => {
    const dark = Array.from({ length: 5 }, () => ({ face: false, dark: true }));
    const ev = run([...gone(3), ...dark, ...gone(2)]);
    expect(ev.map((e) => e.type)).toEqual(['away_start']);
  });

  it('can be tuned', () => {
    expect(run(gone(2), { awayAfter: 2 })).toHaveLength(1);
  });
});

describe('isHeadTurned', () => {
  const kp = (noseX: number) => [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: noseX, y: 0.5 }];
  it('is false when facing the screen and true when the nose is far off-centre', () => {
    expect(isHeadTurned(kp(0.5))).toBe(false);
    expect(isHeadTurned(kp(0.55))).toBe(false);
    expect(isHeadTurned(kp(0.7))).toBe(true);
    expect(isHeadTurned(kp(0.3))).toBe(true);
  });
  it('is false when keypoints are missing', () => {
    expect(isHeadTurned(undefined)).toBe(false);
    expect(isHeadTurned([])).toBe(false);
  });
});
