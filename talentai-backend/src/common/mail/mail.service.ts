import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** When set, replies go here instead of the sending account (used by the contact form). */
  replyTo?: string;
}

export interface MailResult {
  sent: boolean;
  /** Human-readable reason when `sent` is false. */
  error?: string;
}

/**
 * Sends email over SMTP. Everything comes from environment variables, nothing is hardcoded:
 *   SMTP_HOST, SMTP_PORT (default 587), SMTP_SECURE (true for port 465), SMTP_USER, SMTP_PASS, SMTP_FROM
 * When SMTP_HOST is not set the service reports "not configured" instead of throwing, so callers can
 * still finish their own work (for example saving the invite) and show the user what happened.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;

  isConfigured(): boolean {
    return !!process.env.SMTP_HOST?.trim();
  }

  private transport(): nodemailer.Transporter {
    if (!this.transporter) {
      const port = parseInt(process.env.SMTP_PORT || '587', 10);
      const user = process.env.SMTP_USER?.trim();
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST!.trim(),
        port,
        secure: (process.env.SMTP_SECURE ?? String(port === 465)) === 'true',
        auth: user ? { user, pass: process.env.SMTP_PASS ?? '' } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    }
    return this.transporter;
  }

  async send(message: MailMessage): Promise<MailResult> {
    if (!this.isConfigured()) {
      return { sent: false, error: 'Email service is not configured. Set SMTP_HOST (and SMTP_USER, SMTP_PASS, SMTP_FROM) in the backend environment.' };
    }
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
    if (!from) return { sent: false, error: 'Email service is not configured. Set SMTP_FROM in the backend environment.' };
    try {
      await this.transport().sendMail({ from, to: message.to, subject: message.subject, text: message.text, html: message.html, replyTo: message.replyTo });
      return { sent: true };
    } catch (e) {
      const err = e as Error & { code?: string; responseCode?: number };
      this.logger.error(`Sending email failed (${err.code ?? err.responseCode ?? 'unknown'}): ${err.message}`);
      return { sent: false, error: this.explain(err) };
    }
  }

  /** Turns an SMTP failure into something an employer can act on. */
  private explain(err: Error & { code?: string; responseCode?: number }): string {
    if (err.code === 'EAUTH' || err.responseCode === 535) {
      return 'The email server rejected the login. Check SMTP_USER and SMTP_PASS (for Gmail, use an App Password, not your normal password).';
    }
    if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'EDNS'].includes(err.code ?? '')) {
      return 'Could not reach the email server. Check SMTP_HOST, SMTP_PORT and the network connection.';
    }
    if (err.responseCode && err.responseCode >= 550) {
      return 'The email server refused the message. Check the recipient address and that SMTP_FROM matches the account you log in with.';
    }
    return 'The email could not be delivered. Check the SMTP settings and the recipient address.';
  }
}
