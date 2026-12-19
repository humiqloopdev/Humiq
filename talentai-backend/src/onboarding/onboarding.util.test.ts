import { describe, expect, it } from 'vitest';
import { hashToken, newReference, newToken, rateLimit, sniffType } from './onboarding.util';

describe('onboarding utilities', () => {
  it('creates long, unique, URL-safe tokens and hashes them', () => {
    const a = newToken();
    expect(a).toMatch(/^[\w-]{40,}$/);
    expect(newToken()).not.toBe(a);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toContain(a);
  });

  it('builds readable reference numbers', () => {
    expect(newReference('ONB')).toMatch(/^ONB-\d{4}-[A-Z2-9]{6}$/);
  });

  it('recognises files by their real content, not their name', () => {
    expect(sniffType(Buffer.from('%PDF-1.7 test'))?.ext).toBe('pdf');
    expect(sniffType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))?.ext).toBe('jpg');
    expect(sniffType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))?.ext).toBe('png');
    expect(sniffType(Buffer.from('MZ executable'))).toBeNull();
    expect(sniffType(Buffer.alloc(0))).toBeNull();
  });

  it('limits repeated attempts', () => {
    const key = `t:${Math.random()}`;
    for (let i = 0; i < 3; i++) rateLimit(key, 3, 60_000);
    expect(() => rateLimit(key, 3, 60_000)).toThrow(/Too many/);
  });
});
