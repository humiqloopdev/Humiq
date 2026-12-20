import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ContactService, CONTACT_INBOX } from './contact.service';
import type { MailService, MailMessage } from '../common/mail/mail.service';

const input = { email: 'Visitor@Example.com ', subject: 'Partnership question', message: 'Hello, we would like to know more about pricing.' };

function service(result: { sent: boolean; error?: string } = { sent: true }) {
  const sent: MailMessage[] = [];
  const mail = { send: vi.fn(async (m: MailMessage) => { sent.push(m); return result; }) } as unknown as MailService;
  return { svc: new ContactService(mail), sent, mail };
}

describe('ContactService', () => {
  beforeEach(() => { delete process.env.CONTACT_EMAIL; });
  afterEach(() => { delete process.env.CONTACT_EMAIL; });

  it('delivers the message to humiqloop@gmail.com with the subject and body', async () => {
    const { svc, sent } = service();
    await expect(svc.send(input)).resolves.toEqual({ sent: true });
    expect(CONTACT_INBOX).toBe('humiqloop@gmail.com');
    expect(sent[0].to).toBe('humiqloop@gmail.com');
    expect(sent[0].subject).toBe('[Humiq Loop contact] Partnership question');
    expect(sent[0].text).toContain('From: Visitor@Example.com');
    expect(sent[0].text).toContain('we would like to know more about pricing.');
  });

  it('sets reply-to to the visitor so the team can answer them directly', async () => {
    const { svc, sent } = service();
    await svc.send(input);
    expect(sent[0].replyTo).toBe('Visitor@Example.com');
  });

  it('CONTACT_EMAIL overrides the inbox when set', async () => {
    process.env.CONTACT_EMAIL = 'team@example.org';
    const { svc, sent } = service();
    await svc.send(input);
    expect(sent[0].to).toBe('team@example.org');
  });

  it('NEGATIVE: when email is not configured the visitor gets a clear error, not a silent success', async () => {
    const { svc } = service({ sent: false, error: 'Email service is not configured.' });
    await expect(svc.send(input)).rejects.toThrow('Email service is not configured.');
  });

  it('NEGATIVE: the sixth message from the same address in 10 minutes is refused', async () => {
    const { svc } = service();
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) await svc.send(input, t0 + i);
    await expect(svc.send(input, t0 + 10)).rejects.toThrow(/several messages/);
    // after the window passes, the sender can write again
    await expect(svc.send(input, t0 + 11 * 60_000)).resolves.toEqual({ sent: true });
  });

  it('a failed delivery does not count towards the limit', async () => {
    const { svc, mail } = service({ sent: false, error: 'down' });
    for (let i = 0; i < 6; i++) await expect(svc.send(input)).rejects.toThrow('down');
    (mail.send as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ sent: true });
    await expect(svc.send(input)).resolves.toEqual({ sent: true });
  });
});
