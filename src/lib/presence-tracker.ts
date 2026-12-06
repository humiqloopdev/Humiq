// Turns a stream of once-a-second face samples into "candidate left" / "candidate returned" events.
// It is deliberately slow to call an absence: a blink, a glance down or one failed detection must not count.

export interface PresenceSample {
  /** Sample time in ms. */
  t: number;
  /** A face was found in the frame. */
  face: boolean;
  /** A face was found but the head is turned well away from the screen. */
  turned?: boolean;
  /** The frame is too dark to judge (poor light, covered lens). Such samples say nothing either way. */
  dark?: boolean;
}

export type PresenceEvent =
  | { type: 'away_start'; t: number; reason: 'NO_FACE' | 'HEAD_TURNED' }
  | { type: 'away_end'; t: number; durationMs: number };

export interface TrackerOptions {
  /** Consecutive absent samples before an absence is reported (default 5, so about 5 seconds). */
  awayAfter?: number;
  /** Consecutive present samples before the candidate counts as back (default 2). */
  returnAfter?: number;
}

export function createPresenceTracker({ awayAfter = 5, returnAfter = 2 }: TrackerOptions = {}) {
  let away = false;
  let absentRun: PresenceSample[] = [];
  let presentRun = 0;
  let awayStart = 0;

  return {
    get isAway() { return away; },
    /** Feeds one sample; returns an event only when the state actually changes, so one long absence yields one event. */
    push(s: PresenceSample): PresenceEvent | null {
      if (s.dark) return null; // unknown: neither confirms nor resets anything

      const absent = !s.face || !!s.turned;
      if (!away) {
        if (!absent) { absentRun = []; return null; }
        absentRun.push(s);
        if (absentRun.length < awayAfter) return null;
        away = true;
        presentRun = 0;
        awayStart = absentRun[0].t; // the absence began with the first missed sample, not the fifth
        const turnedOnly = absentRun.every((x) => x.face && x.turned);
        absentRun = [];
        return { type: 'away_start', t: awayStart, reason: turnedOnly ? 'HEAD_TURNED' : 'NO_FACE' };
      }

      if (absent) { presentRun = 0; return null; }
      presentRun += 1;
      if (presentRun < returnAfter) return null;
      away = false;
      presentRun = 0;
      absentRun = [];
      return { type: 'away_end', t: s.t, durationMs: Math.max(0, s.t - awayStart) };
    },
    reset() { away = false; absentRun = []; presentRun = 0; },
  };
}
