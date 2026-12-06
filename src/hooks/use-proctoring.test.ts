import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const api = { postProctoringEvents: vi.fn(), uploadProctoringSnapshot: vi.fn(), measureSpeed: vi.fn() };
vi.mock('@/api/aiInterviews/aiInterviewsApi', () => ({
  postProctoringEvents: (...a: unknown[]) => api.postProctoringEvents(...a),
  uploadProctoringSnapshot: (...a: unknown[]) => api.uploadProctoringSnapshot(...a),
  measureSpeed: (...a: unknown[]) => api.measureSpeed(...a),
}));

const face = { reading: { faces: 1, turned: false }, bright: 120, fail: false, closed: false };
vi.mock('@/lib/face-presence', () => ({
  DARK_BELOW: 22,
  frameBrightness: () => face.bright,
  createFaceDetector: async () => {
    if (face.fail) throw new Error('model failed to load');
    return { detect: () => face.reading, close: () => { face.closed = true; } };
  },
}));

import { snapshotDueMinutes, useProctoring } from './use-proctoring';

const ALL = { ip: true, web: true, speed: true, video: true, snapshotIntervalMinutes: 2 };
const sent = () => api.postProctoringEvents.mock.calls.flatMap((c) => c[1] as { type: string; data?: any }[]);
const types = () => sent().map((e) => e.type);

const setVisibility = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  api.postProctoringEvents.mockReset().mockResolvedValue({ accepted: 1 });
  api.uploadProctoringSnapshot.mockReset().mockResolvedValue({ id: 'e1' });
  api.measureSpeed.mockReset().mockResolvedValue({ kbps: 618, bytes: 262144, ms: 424 });
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
  setVisibility(false);
});
afterEach(() => { vi.useRealTimers(); });

describe('snapshotDueMinutes', () => {
  it('starts at 1 minute and steps by the interval (1, 3, 5, 7, 9 by default)', () => {
    expect(snapshotDueMinutes(2, 5)).toEqual([1, 3, 5, 7, 9]);
    expect(snapshotDueMinutes(5, 3)).toEqual([1, 6, 11]);
  });
});

describe('useProctoring', () => {
  it('does nothing when disabled', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: false, config: ALL }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(api.postProctoringEvents).not.toHaveBeenCalled();
    expect(api.measureSpeed).not.toHaveBeenCalled();
  });

  it('records consent and makes the first call so the server can capture the IP', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(types()).toContain('CONSENT');
  });

  it('records a tab switch with how long the candidate was away', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    api.postProctoringEvents.mockClear();
    await act(async () => { setVisibility(true); await vi.advanceTimersByTimeAsync(3000); setVisibility(false); await vi.advanceTimersByTimeAsync(100); });
    const ev = sent();
    expect(ev.map((e) => e.type)).toEqual(expect.arrayContaining(['TAB_HIDDEN', 'TAB_VISIBLE']));
    const back = ev.find((e) => e.type === 'TAB_VISIBLE');
    expect(back!.data.durationMs).toBeGreaterThanOrEqual(3000);
  });

  it('ignores tab and focus changes when web monitoring is off', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, web: false, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    api.postProctoringEvents.mockClear();
    await act(async () => { setVisibility(true); window.dispatchEvent(new Event('blur')); setVisibility(false); await vi.advanceTimersByTimeAsync(6000); });
    expect(types()).not.toContain('TAB_HIDDEN');
    expect(types()).not.toContain('FOCUS_LOST');
  });

  it('reports only real speed measurements', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(sent().find((e) => e.type === 'SPEED')?.data).toEqual({ kbps: 618, bytes: 262144, ms: 424 });
  });

  it('records nothing for speed when the measurement fails', async () => {
    api.measureSpeed.mockRejectedValue(new Error('network'));
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(types()).not.toContain('SPEED');
  });

  it('records offline and online with the interruption length, and keeps events until they are delivered', async () => {
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...ALL, video: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    api.postProctoringEvents.mockClear().mockRejectedValue(new Error('offline'));
    await act(async () => { window.dispatchEvent(new Event('offline')); await vi.advanceTimersByTimeAsync(6000); });
    expect(JSON.parse(sessionStorage.getItem('proctoring:q:s1') || '[]').map((e: any) => e.type)).toContain('NETWORK_OFFLINE');
    api.postProctoringEvents.mockReset().mockResolvedValue({ accepted: 2 });
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(200); });
    expect(types()).toEqual(expect.arrayContaining(['NETWORK_OFFLINE', 'NETWORK_ONLINE']));
    expect(JSON.parse(sessionStorage.getItem('proctoring:q:s1') || '[]')).toEqual([]);
  });

  it('records a denied camera and carries on without crashing', async () => {
    const err = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(err) } });
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: ALL }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(result.current.camera).toBe('denied');
    expect(sent().find((e) => e.type === 'CAMERA')?.data).toEqual({ status: 'DENIED' });
    expect(api.uploadProctoringSnapshot).not.toHaveBeenCalled();
  });

  it('records an unavailable camera when none exists', async () => {
    const err = Object.assign(new Error('none'), { name: 'NotFoundError' });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(err) } });
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: ALL }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(result.current.camera).toBe('unavailable');
  });

  it('removes its listeners and stops the camera on unmount', async () => {
    const stop = vi.fn();
    const track = Object.assign(new EventTarget(), { stop });
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { unmount } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: ALL }));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    unmount();
    expect(stop).toHaveBeenCalled();
    api.postProctoringEvents.mockClear();
    setVisibility(true);
    window.dispatchEvent(new Event('blur'));
    await vi.advanceTimersByTimeAsync(6000);
    expect(types()).not.toContain('TAB_HIDDEN');
  });
});

describe('useProctoring: session proctoring', () => {
  const SESSION = { ip: false, web: false, speed: false, video: false, session: true, snapshotIntervalMinutes: 2 };
  const track = () => Object.assign(new EventTarget(), { stop: vi.fn(), readyState: 'live' });
  const cameraOk = () => {
    const t = track();
    const stream = { active: true, getTracks: () => [t], getVideoTracks: () => [t] };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream), getDisplayMedia: vi.fn() } });
    return t;
  };
  const run = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  beforeEach(() => {
    face.reading = { faces: 1, turned: false }; face.bright = 120; face.fail = false; face.closed = false;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {} } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(new Blob(['jpg'], { type: 'image/jpeg' })));
  });

  it('starts presence monitoring and says so, without any alert while the candidate is visible', async () => {
    cameraOk();
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(8000);
    expect(sent().find((e) => e.type === 'PRESENCE')?.data).toEqual({ status: 'ACTIVE' });
    expect(types()).not.toContain('AWAY_START');
    expect(result.current.presence).toBe('present');
  });

  it('records one absence with evidence, no repeats while away, then the return', async () => {
    cameraOk();
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(3000);
    face.reading = { faces: 0, turned: false };
    await run(12_000); // well past the 5 second threshold
    const starts = () => sent().filter((e) => e.type === 'AWAY_START');
    expect(starts()).toHaveLength(1);
    expect(starts()[0].data.reason).toBe('NO_FACE');
    expect(result.current.presence).toBe('away');
    const awayId = starts()[0].data.awayId as string;
    expect(api.uploadProctoringSnapshot).toHaveBeenCalledWith('s1', expect.any(Blob), expect.any(Number), { awayId, source: 'CAMERA' });
    const firstUploads = api.uploadProctoringSnapshot.mock.calls.length;

    await run(20_000); // still away: still exactly one event
    expect(starts()).toHaveLength(1);
    expect(types().filter((t) => t === 'AWAY_END')).toHaveLength(0);

    face.reading = { faces: 1, turned: false };
    await run(8000);
    const end = sent().find((e) => e.type === 'AWAY_END');
    expect(end?.data.awayId).toBe(awayId);
    expect(end?.data.durationMs).toBeGreaterThan(10_000);
    expect(result.current.presence).toBe('present');
    expect(api.uploadProctoringSnapshot.mock.calls.length).toBe(firstUploads); // no evidence spam during a short absence
  });

  it('records a second absence as its own event', async () => {
    cameraOk();
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(2000);
    for (let i = 0; i < 2; i += 1) {
      face.reading = { faces: 0, turned: false }; await run(8000);
      face.reading = { faces: 1, turned: false }; await run(5000);
    }
    const ids = sent().filter((e) => e.type === 'AWAY_START').map((e) => e.data.awayId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(types().filter((t) => t === 'AWAY_END')).toHaveLength(2);
  });

  it('labels a turned head', async () => {
    cameraOk();
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(2000);
    face.reading = { faces: 1, turned: true };
    await run(8000);
    expect(sent().find((e) => e.type === 'AWAY_START')?.data.reason).toBe('HEAD_TURNED');
  });

  it('does not treat a dark frame as an absence, and says detection paused', async () => {
    cameraOk();
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(2000);
    face.bright = 3; face.reading = { faces: 0, turned: false };
    await run(30_000);
    expect(types()).not.toContain('AWAY_START');
    expect(sent().some((e) => e.type === 'PRESENCE' && e.data.status === 'LOW_LIGHT')).toBe(true);
    expect(result.current.presence).toBe('low-light');
  });

  it('reports monitoring unavailable when the face model cannot load, and the interview carries on', async () => {
    cameraOk();
    face.fail = true;
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(8000);
    expect(sent().find((e) => e.type === 'PRESENCE')?.data).toEqual({ status: 'UNAVAILABLE' });
    expect(result.current.presence).toBe('unavailable');
    expect(types()).not.toContain('AWAY_START');
  });

  it('records a denied camera without trying to detect anyone', async () => {
    const err = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(err), getDisplayMedia: vi.fn() } });
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(8000);
    expect(result.current.camera).toBe('denied');
    expect(sent().find((e) => e.type === 'CAMERA')?.data).toEqual({ status: 'DENIED' });
    expect(types()).not.toContain('PRESENCE');
  });

  it('stops presence checks and records the loss when the camera disappears mid-interview', async () => {
    const t = cameraOk();
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(3000);
    t.readyState = 'ended';
    await act(async () => { t.dispatchEvent(new Event('ended')); });
    face.reading = { faces: 0, turned: false };
    await run(15_000);
    expect(sent().some((e) => e.type === 'CAMERA' && e.data.status === 'LOST')).toBe(true);
    expect(types()).not.toContain('AWAY_START'); // a missing camera is not an absence
    expect(result.current.camera).toBe('unavailable');
  });

  it('never asks for the screen on its own', async () => {
    cameraOk();
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(10_000);
    expect((navigator.mediaDevices as any).getDisplayMedia).not.toHaveBeenCalled();
  });

  it('records a declined screen share and carries on', async () => {
    cameraOk();
    (navigator.mediaDevices as any).getDisplayMedia.mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(3000);
    await act(async () => { await result.current.shareScreen(); });
    await run(6000);
    expect(sent().find((e) => e.type === 'SCREEN')?.data).toEqual({ status: 'DENIED' });
    expect(result.current.screen).toBe('denied');
    expect(result.current.presence).toBe('present');
  });

  it('adds a screen image to the evidence only after the candidate agreed to share', async () => {
    cameraOk();
    const st = track();
    const screenStream = { active: true, getTracks: () => [st], getVideoTracks: () => [st] };
    (navigator.mediaDevices as any).getDisplayMedia.mockResolvedValue(screenStream);
    const { result } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(3000);
    await act(async () => { await result.current.shareScreen(); });
    expect(result.current.screen).toBe('on');
    face.reading = { faces: 0, turned: false };
    await run(12_000);
    expect(sent().find((e) => e.type === 'SCREEN')?.data).toEqual({ status: 'GRANTED' });
    const sources = api.uploadProctoringSnapshot.mock.calls.map((c) => c[3]?.source);
    expect(sources).toEqual(expect.arrayContaining(['CAMERA', 'SCREEN']));
  });

  it('is off when session proctoring is not enabled', async () => {
    cameraOk();
    renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: { ...SESSION, session: false, web: true } }));
    await run(8000);
    expect(types()).not.toContain('PRESENCE');
    expect((navigator.mediaDevices as any).getUserMedia).not.toHaveBeenCalled();
  });

  it('closes the detector and the camera on unmount', async () => {
    const t = cameraOk();
    const { unmount } = renderHook(() => useProctoring({ sessionId: 's1', enabled: true, config: SESSION }));
    await run(3000);
    unmount();
    expect(face.closed).toBe(true);
    expect(t.stop).toHaveBeenCalled();
  });
});
