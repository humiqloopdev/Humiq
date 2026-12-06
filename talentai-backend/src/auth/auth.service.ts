import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { CandidateSignupDto } from './dto/candidate-signup.dto';
import { EmployerSignupDto } from './dto/employer-signup.dto';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService) {}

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
