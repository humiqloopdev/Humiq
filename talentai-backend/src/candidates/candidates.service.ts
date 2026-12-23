import { Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { OnboardingStep1Dto } from './dto/onboarding-step1.dto';
import { OnboardingStep2Dto } from './dto/onboarding-step2.dto';
import { OnboardingStep3Dto } from './dto/onboarding-step3.dto';
import { OnboardingStep4Dto } from './dto/onboarding-step4.dto';
import { StartInterviewDto } from './dto/start-interview.dto';

@Injectable()
export class CandidatesService {
  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
  ) {}

  async getMyProfile(userId: string) {
    const profile = await this.prisma.candidateProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Candidate profile not found');
    return profile;
  }

  private async profileFor(userId: string) {
    const profile = await this.prisma.candidateProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Candidate profile not found');
    return profile;
  }

  /** Absolute path of the candidate's own resume file, so they can open it in the browser. */
  async resumeFile(userId: string) {
    const profile = await this.profileFor(userId);
    if (!profile.resumeUrl) throw new NotFoundException('No resume uploaded');
    const path = resolve(profile.resumeUrl);
    if (!existsSync(path)) throw new NotFoundException('The resume file is no longer available');
    return path;
  }

  async saveStep1(userId: string, dto: OnboardingStep1Dto) {
    const profile = await this.profileFor(userId);
    await this.prisma.user.update({
      where: { id: userId },
      data: { fullName: `${dto.firstName} ${dto.lastName}`.trim(), phone: dto.phone },
    });
    return this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { onboardingStep: Math.max(profile.onboardingStep, 2) },
    });
  }

  async saveStep2(userId: string, dto: OnboardingStep2Dto) {
    const profile = await this.profileFor(userId);
    return this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { ...dto, onboardingStep: Math.max(profile.onboardingStep, 3) },
    });
  }

  async uploadResume(userId: string, file: Express.Multer.File) {
    const profile = await this.profileFor(userId);
    // AI extracts skills & experience from the resume (see AiService.parseResume).
    const parsed = await this.aiService.parseResume(file);
    return this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: {
        resumeUrl: file.path,
        resumeParsedSkills: parsed as any,
      },
    });
  }

  async saveStep3(userId: string, dto: OnboardingStep3Dto) {
    const profile = await this.profileFor(userId);
    return this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { ...dto, onboardingStep: Math.max(profile.onboardingStep, 4) },
    });
  }

  async saveStep4(userId: string, dto: OnboardingStep4Dto) {
    const profile = await this.profileFor(userId);
    return this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { ...dto, onboardingStep: Math.max(profile.onboardingStep, 5) },
    });
  }

  async startInterview(userId: string, dto: StartInterviewDto) {
    const profile = await this.profileFor(userId);
    const config = await this.prisma.interviewConfig.findFirst({ where: { isDefault: true } });

    // Reuse an unfinished interview of the same kind instead of piling up duplicate "Scheduled" rows.
    const unfinished = await this.prisma.interview.findFirst({
      where: {
        candidateId: profile.id,
        applicationId: dto.applicationId ?? null,
        type: dto.type,
        status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const interview = unfinished ?? await this.prisma.interview.create({
      data: {
        candidateId: profile.id,
        applicationId: dto.applicationId,
        type: dto.type,
        questions: config?.questionSet ?? {},
        status: 'SCHEDULED',
      },
    });

    // Completing step 5 finishes onboarding and unlocks the dashboard.
    await this.prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { onboardingStep: 5, onboardingCompleted: true },
    });

    return interview;
  }

  async myApplications(userId: string) {
    const profile = await this.profileFor(userId);
    return this.prisma.application.findMany({
      where: { candidateId: profile.id },
      include: { job: { include: { employer: { select: { companyName: true } } } } },
      orderBy: { appliedAt: 'desc' },
    });
  }

  async myPaymentMethods(userId: string) {
    const profile = await this.profileFor(userId);
    return this.prisma.paymentMethod.findMany({ where: { candidateId: profile.id } });
  }

  async addPaymentMethod(userId: string, data: { bankName: string; accountLast4: string; ifsc: string }) {
    const profile = await this.profileFor(userId);
    return this.prisma.paymentMethod.create({
      data: { candidateId: profile.id, ...data },
    });
  }
}
