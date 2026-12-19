import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

/** The form sections a candidate can fill in and HR can send back for correction. */
export const SECTIONS = ['personal', 'family', 'address', 'experience', 'documents', 'joining'] as const;
export type Section = (typeof SECTIONS)[number];
export const isSection = (v: unknown): v is Section => typeof v === 'string' && (SECTIONS as readonly string[]).includes(v);

/** Everything tunable lives in environment variables so each deployment can set its own rules. */
export const settings = () => ({
  inviteExpiryDays: num('ONBOARDING_INVITE_EXPIRY_DAYS', 7),
  resumeDays: num('ONBOARDING_RESUME_DAYS', 14),
  sessionHours: num('ONBOARDING_SESSION_HOURS', 24),
  maxFileMb: num('ONBOARDING_MAX_FILE_MB', 5),
  minJoiningDays: num('ONBOARDING_MIN_JOINING_DAYS', 7),
  // Comma-separated YYYY-MM-DD dates the candidate cannot choose (company holidays).
  restrictedDates: (process.env.ONBOARDING_RESTRICTED_DATES ?? '').split(',').map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
  // Comma-separated YYYY-MM-DD dates; when set, only these can be chosen.
  availableDates: (process.env.ONBOARDING_AVAILABLE_DATES ?? '').split(',').map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
  allowedTypes: (process.env.ONBOARDING_ALLOWED_TYPES ?? 'pdf,jpg,jpeg,png').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
});

function num(name: string, fallback: number) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/* ── Tokens: only a hash is stored, the raw value exists only in the email and the candidate's browser ── */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newReference(prefix: string): string {
  const bytes = randomBytes(6);
  const code = Array.from(bytes, (b) => REF_CHARS[b % REF_CHARS.length]).join('');
  return `${prefix}-${new Date().getFullYear()}-${code}`;
}

/* ── A small in-memory limiter for the public endpoints (one API process). Behind several instances, move to Redis. ── */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpException('Too many attempts. Please wait a moment and try again.', HttpStatus.TOO_MANY_REQUESTS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
}

/* ── Validation ── */
export type FieldErrors = Record<string, string>;
export function fail(errors: FieldErrors, message = 'Please correct the highlighted fields.'): never {
  throw new BadRequestException({ message, errors });
}
export const str = (v: unknown, max = 200): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};
export function date(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const PHONE = /^\+?[\d\s\-()]{7,20}$/;

/** File signature check: the content must really be a PDF, JPEG or PNG, whatever the filename claims. */
export function sniffType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length > 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  return null;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
