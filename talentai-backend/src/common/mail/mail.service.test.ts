import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MailService } from './mail.service';

const KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
const saved: Record<string, string | undefined> = {};

beforeEach(() => { for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const message = { to: 'a@b.co', subject: 'S', text: 'T' };

describe('MailService', () => {
  it('reports "not configured" instead of throwing when SMTP_HOST is missing', async () => {
    const mail = new MailService();
    expect(mail.isConfigured()).toBe(false);
    const r = await mail.send(message);
    expect(r.sent).toBe(false);
    expect(r.error).toMatch(/not configured/i);
  });

  it('treats a blank SMTP_HOST as not configured', () => {
    process.env.SMTP_HOST = '   ';
    expect(new MailService().isConfigured()).toBe(false);
  });

  it('asks for a sender address when host is set but SMTP_FROM / SMTP_USER are not', async () => {
    process.env.SMTP_HOST = '127.0.0.1';
    const r = await new MailService().send(message);
    expect(r.sent).toBe(false);
    expect(r.error).toMatch(/SMTP_FROM/);
  });

  it('returns a delivery error (not an exception) when the server is unreachable', async () => {
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '1'; // nothing listens here
    process.env.SMTP_FROM = 'no-reply@test.local';
    const r = await new MailService().send(message);
    expect(r.sent).toBe(false);
    expect(r.error).toMatch(/could not reach the email server|could not be delivered/i);
  }, 20_000);
});
