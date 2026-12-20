import { HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service';

/** Where contact messages are delivered. Override with CONTACT_EMAIL in the backend environment. */
export const CONTACT_INBOX = 'humiqloop@gmail.com';

const WINDOW_MS = 10 * 60_000; // 10 minutes
const MAX_PER_WINDOW = 5;      // per sender address

/** Delivers contact-form messages by email. Nothing is stored in the database. */
@Injectable()
export class ContactService {
  private readonly recent = new Map<string, number[]>();

  constructor(private mail: MailService) {}

  async send(input: { email: string; subject: string; message: string }, now = Date.now()) {
    const key = input.email.trim().toLowerCase();
    const times = (this.recent.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (times.length >= MAX_PER_WINDOW) {
      throw new HttpException('You have sent several messages in a short time. Please wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const to = process.env.CONTACT_EMAIL?.trim() || CONTACT_INBOX;
    const subject = `[Humiq Loop contact] ${input.subject.trim()}`;
    const text = `New message from the Humiq Loop contact form.\n\nFrom: ${input.email.trim()}\nSubject: ${input.subject.trim()}\n\n${input.message.trim()}\n`;
    const result = await this.mail.send({ to, subject, text, replyTo: input.email.trim() });
    if (!result.sent) throw new ServiceUnavailableException(result.error ?? 'The message could not be sent. Please try again later.');

    this.recent.set(key, [...times, now]);
    return { sent: true as const };
  }
}
