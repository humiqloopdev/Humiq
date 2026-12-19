import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';

export interface NotifyInput {
  userId: string;
  type: string;
  title: string;
  body?: string;
  /** App path the notification opens, e.g. /employer/recruitment/jobs/abc. */
  link?: string;
  /** Also send an email to this user (uses the existing SMTP settings; skipped when SMTP is not configured). */
  email?: boolean;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private config: ConfigService,
  ) {}

  /** Never throws: a notification problem must not break the action that triggered it. */
  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: { userId: input.userId, type: input.type, title: input.title, body: input.body ?? null, link: input.link ?? null },
      });
      if (input.email && this.mail.isConfigured()) {
        const user = await this.prisma.user.findUnique({ where: { id: input.userId }, select: { email: true, fullName: true } });
        if (user?.email) {
          const url = input.link ? `${this.config.get<string>('frontendUrl')}${input.link}` : this.config.get<string>('frontendUrl');
          const text = `Hi ${user.fullName},\n\n${input.title}${input.body ? `\n${input.body}` : ''}\n\nOpen: ${url}\n`;
          await this.mail.send({ to: user.email, subject: input.title, text });
        }
      }
    } catch (e) {
      this.logger.warn(`Notification failed: ${(e as Error).message}`);
    }
  }

  async list(userId: string, limit = 50) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: Math.min(limit, 200) }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return { success: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { success: true };
  }
}
