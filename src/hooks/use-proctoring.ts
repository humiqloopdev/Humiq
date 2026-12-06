// src/hooks/use-proctoring.ts
// Candidate-side monitoring for interviews with anti-cheating on. Only what the recruiter enabled runs, and it only
// observes this page: tab visibility, window focus, connection speed, and (with permission) the webcam.
// Session proctoring watches whether the candidate stays in front of the screen. It never captures the desktop
// unless the candidate presses "Share screen" and agrees in the browser's own prompt.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  measureSpeed, postProctoringEvents, uploadProctoringSnapshot, type ProctoringConfig, type ProctoringEvent,
} from '@/api/aiInterviews/aiInterviewsApi';
import { createPresenceTracker } from '@/lib/presence-tracker';
import { createFaceDetector, DARK_BELOW, frameBrightness, type FaceDetectorHandle } from '@/lib/face-presence';

export type CameraState = 'off' | 'pending' | 'on' | 'denied' | 'unavailable';
export type ScreenState = 'off' | 'on' | 'denied';
export type PresenceState = 'off' | 'starting' | 'present' | 'away' | 'low-light' | 'unavailable';

const FLUSH_MS = 5000;
const SPEED_EVERY_MS = 3 * 60_000;
const SNAPSHOT_TICK_MS = 10_000;
const PRESENCE_TICK_MS = 1000;
const AWAY_REPEAT_SHOT_MS = 60_000;
const MAX_REPEAT_SHOTS = 4;
const MAX_QUEUE = 500;
const MAX_SNAPSHOTS = 60;
const MAX_UPLOAD_FAILURES = 3;

const read = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* storage unavailable: monitoring still works for this page load */ } };
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40).padEnd(8, '0');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minutes (from interview start) at which a snapshot is due: 1, then every `interval`. */
export const snapshotDueMinutes = (interval: number, count = MAX_SNAPSHOTS) =>
  Array.from({ length: count }, (_, i) => 1 + i * Math.max(1, interval));

interface Options {
  sessionId: string;
  enabled: boolean;
  config: ProctoringConfig | null | undefined;
}

export function useProctoring({ sessionId, enabled, config }: Options) {
  const [camera, setCamera] = useState<CameraState>('off');
  const [screen, setScreen] = useState<ScreenState>('off');
  const [presence, setPresence] = useState<PresenceState>('off');
  const shareRef = useRef<(() => Promise<void>) | null>(null);
  const web = !!config?.web, speed = !!config?.speed, video = !!config?.video, ip = !!config?.ip, sessionOn = !!config?.session;
  const interval = config?.snapshotIntervalMinutes ?? 2;
  const featuresRef = useRef(config);
  featuresRef.current = config;

  const shareScreen = useCallback(async () => { await shareRef.current?.(); }, []);

  useEffect(() => {
    if (!enabled || !sessionId) return;
    const qKey = `proctoring:q:${sessionId}`;
    const startKey = `proctoring:start:${sessionId}`;
    const doneKey = `proctoring:snap:${sessionId}`;
    if (!read(startKey)) write(startKey, String(Date.now()));
    const startedAt = Number(read(startKey)) || Date.now();

    let queue: ProctoringEvent[] = [];
    try { queue = JSON.parse(read(qKey) || '[]'); } catch { queue = []; }
    let flushing = false;
    let stopped = false;
    const persist = () => write(qKey, JSON.stringify(queue.slice(-MAX_QUEUE)));
    const push = (type: ProctoringEvent['type'], data?: Record<string, unknown>, at = Date.now()) => {
      queue.push({ type, at, ...(data ? { data } : {}) });
      if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
      persist();
    };

    // Events are sent in small batches and kept until the server confirms them, so a refresh or a dropped connection loses nothing.
    const flush = async (force = false) => {
      if (flushing || stopped) return;
      if (!queue.length && !(force && ip)) return;
      flushing = true;
      const batch = queue.slice(0, 50);
      let ok = false;
      try {
        await postProctoringEvents(sessionId, batch);
        queue = queue.slice(batch.length);
        persist();
        ok = true;
      } catch { /* offline or server busy: the timer retries; nothing is dropped */ }
      flushing = false;
      if (ok && queue.length > 0) void flush(); // a backlog drains in batches, but a failure never loops
    };
    const flushOnLeave = () => {
      if (!queue.length) return;
      const batch = queue.slice(0, 50);
      void postProctoringEvents(sessionId, batch, true).then(() => { queue = queue.slice(batch.length); persist(); }).catch(() => undefined);
    };

    // The first call also lets the server record the candidate's IP address.
    if (!read(`proctoring:consent:${sessionId}`)) {
      write(`proctoring:consent:${sessionId}`, '1');
      push('CONSENT', { items: ['web', 'speed', 'video', 'session', 'ip'].filter((k) => featuresRef.current?.[k as 'web']) });
    }
    void flush(true);
    const flushTimer = window.setInterval(() => void flush(), FLUSH_MS);

    /* Web activity */
    let hiddenAt: number | null = null;
    let blurAt: number | null = null;
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); push('TAB_HIDDEN'); flushOnLeave(); }
      else if (hiddenAt) { push('TAB_VISIBLE', { durationMs: Date.now() - hiddenAt }); hiddenAt = null; void flush(); }
    };
    const onBlur = () => { if (blurAt === null) { blurAt = Date.now(); push('FOCUS_LOST'); } };
    const onFocus = () => { if (blurAt !== null) { push('FOCUS_GAINED', { durationMs: Date.now() - blurAt }); blurAt = null; } };
    if (web) {
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('blur', onBlur);
      window.addEventListener('focus', onFocus);
    }

    /* Network */
    let offlineAt: number | null = null;
    const onOffline = () => { if (offlineAt === null) { offlineAt = Date.now(); push('NETWORK_OFFLINE'); } };
    const onOnline = () => {
      if (offlineAt !== null) { push('NETWORK_ONLINE', { durationMs: Date.now() - offlineAt }); offlineAt = null; }
      void flush();
    };
    if (speed) {
      window.addEventListener('offline', onOffline);
      window.addEventListener('online', onOnline);
      if (!navigator.onLine) onOffline();
    }
    const runSpeed = async () => {
      if (!navigator.onLine || stopped) return;
      try { const m = await measureSpeed(); if (!stopped) push('SPEED', m); } catch { /* no measurement: nothing is recorded rather than an estimate */ }
    };
    let speedTimer: number | undefined;
    if (speed) { void runSpeed(); speedTimer = window.setInterval(() => void runSpeed(), SPEED_EVERY_MS); }

    /* Webcam: scheduled snapshots and presence detection share one stream */
    let stream: MediaStream | null = null;
    let screenStream: MediaStream | null = null;
    let screenVideo: HTMLVideoElement | null = null;
    let snapTimer: number | undefined;
    let presenceTimer: number | undefined;
    let detector: FaceDetectorHandle | null = null;
    let failures = 0;
    const taken = new Set<number>(((): number[] => { try { return JSON.parse(read(doneKey) || '[]'); } catch { return []; } })());
    const markTaken = (i: number) => { taken.add(i); write(doneKey, JSON.stringify([...taken])); };

    const grab = async (el: HTMLVideoElement, maxWidth = 480): Promise<Blob | null> => {
      const w = el.videoWidth || 640, h = el.videoHeight || 480;
      const scale = Math.min(1, maxWidth / w);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      return new Promise((res) => canvas.toBlob((b) => res(b), 'image/jpeg', 0.7));
    };

    const makeVideo = (s: MediaStream) => {
      const el = document.createElement('video');
      el.muted = true; el.playsInline = true; el.srcObject = s;
      return el;
    };

    /* Session proctoring: one episode per continuous absence */
    const tracker = createPresenceTracker();
    let currentAway: { id: string; timer: number | undefined; shots: number } | null = null;

    /** Uploads one piece of evidence. The server needs the AWAY_START event first, so a rejection is retried briefly. */
    const uploadEvidence = async (awayId: string, blob: Blob, source: 'CAMERA' | 'SCREEN') => {
      for (let attempt = 0; attempt < 3 && !stopped; attempt += 1) {
        try { await uploadProctoringSnapshot(sessionId, blob, Math.round((Date.now() - startedAt) / 1000), { awayId, source }); return; }
        catch { await sleep(1500); }
      }
    };
    const captureEvidence = async (awayId: string, cam: HTMLVideoElement) => {
      const photo = await grab(cam);
      if (photo) void uploadEvidence(awayId, photo, 'CAMERA');
      // Screen evidence exists only when the candidate chose to share their screen.
      if (screenVideo && screenStream?.active) {
        const shot = await grab(screenVideo, 960);
        if (shot) void uploadEvidence(awayId, shot, 'SCREEN');
      }
    };

    const startPresence = async (cam: HTMLVideoElement) => {
      setPresence('starting');
      try {
        detector = await createFaceDetector();
      } catch {
        push('PRESENCE', { status: 'UNAVAILABLE' });
        setPresence('unavailable');
        return;
      }
      if (stopped) { detector.close(); return; }
      push('PRESENCE', { status: 'ACTIVE' });
      setPresence('present');
      let darkReported = false;

      presenceTimer = window.setInterval(() => {
        if (stopped || !detector || cam.readyState < 2) return;
        const track = stream?.getVideoTracks()[0];
        if (!track || track.readyState !== 'live') return;
        try {
          const now = Date.now();
          const bright = frameBrightness(cam);
          const dark = bright !== null && bright < DARK_BELOW;
          if (dark && !darkReported) { darkReported = true; push('PRESENCE', { status: 'LOW_LIGHT' }); setPresence('low-light'); }
          if (!dark && darkReported) { darkReported = false; setPresence(tracker.isAway ? 'away' : 'present'); }
          const r = detector.detect(cam, now);
          const ev = tracker.push({ t: now, face: r.faces > 0, turned: r.turned, dark });
          if (!ev) return;
          if (ev.type === 'away_start') {
            const id = newId();
            const away = { id, shots: 0, timer: undefined as number | undefined };
            currentAway = away;
            push('AWAY_START', { awayId: id, reason: ev.reason }, ev.t);
            setPresence('away');
            void flush();
            void captureEvidence(id, cam);
            // While the absence continues, add an image every minute (a few at most) instead of repeating the alert.
            away.timer = window.setInterval(() => {
              if (away.shots >= MAX_REPEAT_SHOTS) { window.clearInterval(away.timer); return; }
              away.shots += 1;
              void captureEvidence(away.id, cam);
            }, AWAY_REPEAT_SHOT_MS);
          } else if (currentAway) {
            window.clearInterval(currentAway.timer);
            push('AWAY_END', { awayId: currentAway.id, durationMs: ev.durationMs }, ev.t);
            currentAway = null;
            setPresence('present');
            void flush();
          }
        } catch { /* a failed read is a missing sample, never an absence by itself */ }
      }, PRESENCE_TICK_MS);
    };

    const startCamera = async () => {
      setCamera('pending');
      if (!navigator.mediaDevices?.getUserMedia) { push('CAMERA', { status: 'UNAVAILABLE' }); setCamera('unavailable'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      } catch (e) {
        const name = (e as DOMException)?.name;
        const denied = name === 'NotAllowedError' || name === 'SecurityError';
        push('CAMERA', { status: denied ? 'DENIED' : 'UNAVAILABLE' });
        setCamera(denied ? 'denied' : 'unavailable');
        return; // the interview carries on without the camera
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      push('CAMERA', { status: 'GRANTED' });
      setCamera('on');
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        push('CAMERA', { status: 'LOST' });
        setCamera('unavailable');
        window.clearInterval(snapTimer);
        window.clearInterval(presenceTimer);
        if (currentAway) window.clearInterval(currentAway.timer);
        if (sessionOn) setPresence('unavailable');
      });

      const cam = makeVideo(stream);
      await cam.play().catch(() => undefined);

      if (video) {
        const due = snapshotDueMinutes(interval);
        snapTimer = window.setInterval(async () => {
          if (stopped || failures >= MAX_UPLOAD_FAILURES) return;
          const elapsedMin = (Date.now() - startedAt) / 60_000;
          // After a refresh several snapshots may be overdue: take one now and skip the rest.
          const overdue = due.map((m, i) => ({ m, i })).filter(({ m, i }) => m <= elapsedMin && !taken.has(i));
          if (!overdue.length) return;
          try {
            if (cam.readyState < 2) return;
            const blob = await grab(cam);
            if (!blob) return;
            await uploadProctoringSnapshot(sessionId, blob, Math.round((Date.now() - startedAt) / 1000));
            overdue.forEach(({ i }) => markTaken(i));
            failures = 0;
          } catch { failures += 1; }
        }, SNAPSHOT_TICK_MS);
      }

      if (sessionOn) void startPresence(cam);
    };
    if (video || sessionOn) void startCamera();

    /* Optional screen evidence: only after the candidate presses the button and accepts the browser prompt */
    shareRef.current = async () => {
      if (!sessionOn || stopped || screenStream?.active) return;
      if (!navigator.mediaDevices?.getDisplayMedia) { push('SCREEN', { status: 'DENIED' }); setScreen('denied'); return; }
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      } catch {
        push('SCREEN', { status: 'DENIED' });
        setScreen('denied');
        return;
      }
      if (stopped) { screenStream.getTracks().forEach((t) => t.stop()); return; }
      screenVideo = makeVideo(screenStream);
      await screenVideo.play().catch(() => undefined);
      push('SCREEN', { status: 'GRANTED' });
      setScreen('on');
      screenStream.getVideoTracks()[0]?.addEventListener('ended', () => { push('SCREEN', { status: 'ENDED' }); setScreen('off'); screenVideo = null; });
    };

    window.addEventListener('pagehide', flushOnLeave);

    return () => {
      stopped = true;
      shareRef.current = null;
      window.clearInterval(flushTimer);
      window.clearInterval(speedTimer);
      window.clearInterval(snapTimer);
      window.clearInterval(presenceTimer);
      if (currentAway) window.clearInterval(currentAway.timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', flushOnLeave);
      detector?.close();
      stream?.getTracks().forEach((t) => t.stop());
      screenStream?.getTracks().forEach((t) => t.stop());
      flushOnLeave();
      setCamera('off');
      setScreen('off');
      setPresence('off');
    };
  }, [enabled, sessionId, web, speed, video, ip, sessionOn, interval]);

  return { camera, screen, presence, shareScreen };
}
