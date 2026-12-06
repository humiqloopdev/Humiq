// Email handling shared by every way of starting an interview, so "same email, same interview" is always judged the same way.

export const DUPLICATE_PARTICIPATION_MESSAGE = 'You already taken the interview';

// Pragmatic format check (local@domain.tld). Deliverability is the mail provider's job.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** Trim, collapse surrounding whitespace and lower-case, so "  Asha@Mail.COM " and "asha@mail.com" are the same person. */
export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isValidEmail(raw: unknown): boolean {
  const email = normalizeEmail(raw);
  return email.length > 0 && email.length <= 254 && EMAIL_PATTERN.test(email);
}
