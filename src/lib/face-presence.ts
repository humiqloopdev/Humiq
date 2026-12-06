// Face detection for Session Proctoring. Runs entirely in the candidate's browser with MediaPipe's BlazeFace model,
// served from this app (public/mediapipe), so no camera frame is sent to a third party for analysis.

export interface FaceReading {
  faces: number;
  /** True when the head is turned well away from the screen. */
  turned: boolean;
}

export interface FaceDetectorHandle {
  detect(video: HTMLVideoElement, nowMs: number): FaceReading;
  close(): void;
}

/** Nose offset from the midpoint of the eyes, as a fraction of the eye distance. Facing the screen is near 0. */
export const TURN_RATIO = 0.6;

export function isHeadTurned(k: { x: number; y: number }[] | undefined): boolean {
  // BlazeFace keypoints: right eye, left eye, nose tip, mouth, right ear, left ear.
  if (!k || k.length < 3) return false;
  const [a, b, nose] = k;
  const span = Math.abs(b.x - a.x);
  if (span < 1e-3) return false;
  return Math.abs(nose.x - (a.x + b.x) / 2) / span > TURN_RATIO;
}

const BASE = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');

export async function createFaceDetector(): Promise<FaceDetectorHandle> {
  const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
  const detector = await FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: `${BASE}mediapipe/blaze_face_short_range.tflite`, delegate: 'CPU' },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.5,
  });
  let lastTs = 0;
  return {
    detect(video, nowMs) {
      lastTs = Math.max(lastTs + 1, Math.round(nowMs)); // MediaPipe needs strictly increasing timestamps
      const res = detector.detectForVideo(video, lastTs);
      const faces = res.detections ?? [];
      const keypoints = faces[0]?.keypoints?.map((p) => ({ x: p.x, y: p.y }));
      return { faces: faces.length, turned: faces.length > 0 && isHeadTurned(keypoints) };
    },
    close() { try { detector.close(); } catch { /* already closed */ } },
  };
}

/** Average brightness (0-255) of a small copy of the frame. Very low values mean poor light or a covered lens. */
export function frameBrightness(video: HTMLVideoElement): number | null {
  try {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 24;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    return sum / (px.length / 4);
  } catch {
    return null;
  }
}

export const DARK_BELOW = 22;
