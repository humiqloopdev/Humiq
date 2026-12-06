import { describe, expect, it } from 'vitest';
import { DUPLICATE_PARTICIPATION_MESSAGE, isValidEmail, normalizeEmail } from './participation';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Asha.Rao@Mail.COM  ')).toBe('asha.rao@mail.com');
  });
  it('treats differently-cased/spaced inputs as the same person', () => {
    expect(normalizeEmail('A@B.co')).toBe(normalizeEmail(' a@b.CO '));
  });
  it('returns empty for non-strings', () => {
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail(null)).toBe('');
    expect(normalizeEmail(42)).toBe('');
  });
});

describe('isValidEmail', () => {
  it.each(['a@b.co', 'first.last+tag@sub.example.com', '  Spaces@Around.com  ', 'x@y.io'])('accepts %s', (e) => {
    expect(isValidEmail(e)).toBe(true);
  });
  it.each(['', '   ', 'plain', 'a@b', '@b.com', 'a@', 'a b@c.com', 'a@b..com', 'a@.com', 'a@@b.com', 'a@b.c om'])('rejects %j', (e) => {
    expect(isValidEmail(e)).toBe(false);
  });
  it('rejects non-strings and over-long addresses', () => {
    expect(isValidEmail(undefined)).toBe(false);
    expect(isValidEmail(`${'a'.repeat(250)}@b.com`)).toBe(false);
  });
});

it('uses the exact duplicate message from the spec', () => {
  expect(DUPLICATE_PARTICIPATION_MESSAGE).toBe('You already taken the interview');
});
