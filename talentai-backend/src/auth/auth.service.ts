import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { Role } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { CandidateSignupDto } from './dto/candidate-signup.dto';
import { EmployerSignupDto } from './dto/employer-signup.dto';
import { MailService } from '../common/mail/mail.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  async requestPasswordReset(email: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const users = await this.prisma.user.findMany({
      where: { email: { contains: normalizedEmail, mode: 'insensitive' } },
    });
    const user = users.find((candidate) => candidate.email.toLowerCase() === normalizedEmail);

    if (user?.isActive) {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const resetIdentifier = user.email;

      await this.prisma.verificationToken.deleteMany({ where: { identifier: resetIdentifier } });
      await this.prisma.verificationToken.create({
        data: {
          identifier: resetIdentifier,
          token: tokenHash,
          expires: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const frontendUrl = (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
      if (frontendUrl) {
        const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
        await this.mail.send({
          to: resetIdentifier,
          subject: 'Reset your Humiq Loop password',
          text: `Reset your password: ${resetUrl}\n\nThis link expires in 30 minutes.`,
          html: `<p>We received a request to reset your Humiq Loop password.</p><p><a href="${resetUrl}">Reset password</a></p><p>This link expires in 30 minutes.</p>`,
        });
      }
    }

    return { detail: 'If an account exists for that email, a reset link is on its way.' };
  }

  async confirmPasswordReset(token: string, newPassword: string) {
    if (!token) throw new BadRequestException('Reset token is required');

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const record = await this.prisma.verificationToken.findFirst({
      where: { token: tokenHash, expires: { gt: new Date() } },
    });

    if (!record) throw new BadRequestException('Reset link is invalid or has expired');

    const user = await this.prisma.user.findUnique({
      where: { email: record.identifier },
    });
    if (!user || !user.isActive) throw new BadRequestException('Reset link is invalid or has expired');

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    await this.prisma.verificationToken.deleteMany({ where: { identifier: record.identifier } });
    await this.prisma.session.deleteMany({ where: { userId: user.id } });

    return { detail: 'Password reset successfully. You can now log in.' };
  }

  // "Fields valid?" -> create account -> session started (session itself is
  // established on the next call to /api/auth/callback/credentials by the
  // Auth.js middleware; this endpoint only provisions the account + profile).
  async signupCandidate(dto: CandidateSignupDto) {
    await this.assertEmailAvailable(dto.email);
    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.user.create({
      data: {
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        role: Role.CANDIDATE,
        candidateProfile: { create: {} },
      },
      select: { id: true, email: true, fullName: true, role: true },
    });
  }

  async signupEmployer(dto: EmployerSignupDto) {
    await this.assertEmailAvailable(dto.email);
    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.user.create({
      data: {
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        role: Role.EMPLOYER,
        employerProfile: { create: {} },
      },
      select: { id: true, email: true, fullName: true, role: true },
    });
  }

  private async assertEmailAvailable(email: string) {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }
  }
}
