// src/lib/interview-intro.ts
// "How it works" tour shown the first time a candidate starts an AI interview. Remembered per user in this browser.

const key = (userId: string | number) => `humiq.interviewIntroSeen.${userId}`;

export function hasSeenInterviewIntro(userId: string | number | undefined | null): boolean {
  if (userId == null || userId === '') return true; // no user: never block anything
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return true; // storage blocked: do not trap the candidate in the tour
  }
}

export function markInterviewIntroSeen(userId: string | number | undefined | null): void {
  if (userId == null || userId === '') return;
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    /* storage blocked: the tour may show again, which is harmless */
  }
}

/** Only same-site paths are allowed as the place to continue to after the tour. */
export function safeNextPath(next: unknown, fallback = '/candidate/recruitment/applications'): string {
  return typeof next === 'string' && /^\/(?!\/)/.test(next) ? next : fallback;
}

/** URL of the tour that returns to `next` when the candidate finishes (or skips) it. */
export const introUrl = (next: string) => `/candidate/how-it-works?next=${encodeURIComponent(next)}`;
