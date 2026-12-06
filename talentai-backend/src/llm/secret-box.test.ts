import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, last4, looksLikeGeminiKey } from './secret-box';

describe('secret box', () => {
  it('round-trips and never stores the key in the clear', () => {
    const blob = encryptSecret('AIzaSyExampleKey1234567890abcd', 'server-secret');
    expect(blob).not.toContain('AIza');
    expect(decryptSecret(blob, 'server-secret')).toBe('AIzaSyExampleKey1234567890abcd');
  });
  it('uses a fresh IV each time', () => {
    expect(encryptSecret('k'.repeat(30), 's')).not.toBe(encryptSecret('k'.repeat(30), 's'));
  });
  it('returns null for the wrong secret, tampering or garbage instead of throwing', () => {
    const blob = encryptSecret('AIzaSyExampleKey1234567890abcd', 'a');
    expect(decryptSecret(blob, 'b')).toBeNull();
    expect(decryptSecret(blob.slice(0, -4) + 'AAAA', 'a')).toBeNull();
    expect(decryptSecret('nonsense', 'a')).toBeNull();
    expect(decryptSecret('', 'a')).toBeNull();
  });
  it('shows only the last four characters', () => {
    expect(last4('AIzaSyExampleKey1234567890abcd')).toBe('abcd');
  });
  it('accepts key-shaped values and rejects pasted junk', () => {
    expect(looksLikeGeminiKey('AIzaSyExampleKey1234567890abcd')).toBe(true);
    expect(looksLikeGeminiKey('too short')).toBe(false);
    expect(looksLikeGeminiKey('AIzaSy ExampleKey 1234567890abcd')).toBe(false);
    expect(looksLikeGeminiKey('"AIzaSyExampleKey1234567890abcd"')).toBe(false);
    expect(looksLikeGeminiKey('')).toBe(false);
  });
});
