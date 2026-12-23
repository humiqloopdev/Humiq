import { describe, expect, it } from 'vitest';
import { isPasswordResetControllerRequest } from './auth.middleware';

describe('isPasswordResetControllerRequest', () => {
  it('passes reset endpoints to Nest, including URLs with a query string', () => {
    expect(isPasswordResetControllerRequest('POST', '/api/auth/password/reset')).toBe(true);
    expect(isPasswordResetControllerRequest('POST', '/api/auth/password/reset/confirm?token=x')).toBe(true);
  });

  it('does not pass unrelated Auth.js requests to Nest', () => {
    expect(isPasswordResetControllerRequest('GET', '/api/auth/password/reset')).toBe(false);
    expect(isPasswordResetControllerRequest('POST', '/api/auth/session')).toBe(false);
    expect(isPasswordResetControllerRequest('POST', '/api/auth/password/reset/other')).toBe(false);
  });
});
