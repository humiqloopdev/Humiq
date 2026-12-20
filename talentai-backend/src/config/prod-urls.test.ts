import { describe, expect, it } from 'vitest';
import { findProdUrlProblems } from './prod-urls';

const good = { FRONTEND_URL: 'https://35-244-47-229.sslip.io', CORS_ORIGINS: 'https://35-244-47-229.sslip.io', AUTH_URL: 'https://35-244-47-229.sslip.io/api/auth' };

describe('production URL mapping', () => {
  it('accepts the production host', () => expect(findProdUrlProblems(good)).toEqual([]));

  it('accepts several CORS origins', () => expect(findProdUrlProblems({ ...good, CORS_ORIGINS: 'https://a.example.com, https://b.example.com' })).toEqual([]));

  it('rejects unset values', () => {
    expect(findProdUrlProblems({})).toHaveLength(3);
    expect(findProdUrlProblems({ ...good, AUTH_URL: '  ' })).toEqual(['AUTH_URL is not set']);
  });

  it('rejects localhost in every spelling', () => {
    for (const bad of ['http://localhost:5174', 'https://localhost', 'https://127.0.0.1:4000/api/auth', 'https://0.0.0.0', 'https://[::1]:4000']) {
      expect(findProdUrlProblems({ ...good, FRONTEND_URL: bad }).length, bad).toBeGreaterThan(0);
    }
  });

  it('does not confuse a real host that merely contains the word', () => {
    expect(findProdUrlProblems({ ...good, FRONTEND_URL: 'https://localhost-tools.example.com' })).toEqual([]);
  });

  it('rejects plain http and flags a local origin hidden in a list', () => {
    expect(findProdUrlProblems({ ...good, FRONTEND_URL: 'http://35-244-47-229.sslip.io' })).toEqual(['FRONTEND_URL must start with https:// (http://35-244-47-229.sslip.io)']);
    expect(findProdUrlProblems({ ...good, CORS_ORIGINS: 'https://35-244-47-229.sslip.io,http://localhost:5174' })).toEqual(['CORS_ORIGINS points at this machine (http://localhost:5174)']);
  });
});
