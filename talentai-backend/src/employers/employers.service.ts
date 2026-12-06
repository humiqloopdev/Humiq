import { Injectable, NotFoundException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { EmployerStep1Dto } from './dto/onboarding-step1.dto';
import { EmployerStep2Dto } from './dto/onboarding-step2.dto';
import { PostJobDto } from './dto/post-job.dto';

@Injectable()
export class EmployersService {
  constructor(private prisma: PrismaService) {}

  private async profileFor(userId: string) {
    const profile = await this.prisma.employerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Employer profile not found');
    return profile;
  }

  async getMyProfile(userId: string) {
    return this.profileFor(userId);
  }

  async saveStep1(userId: string, dto: EmployerStep1Dto) {
    const profile = await this.profileFor(userId);
    return this.prisma.employerProfile.update({
      where: { id: profile.id },
      data: { ...dto, onboardingStep: Math.max(profile.onboardingStep, 2) },
    });
  }

  async saveStep2(userId: string, dto: EmployerStep2Dto) {
    const profile = await this.profileFor(userId);
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 14); // 14-day free trial per diagram

    await this.prisma.employerProfile.update({
      where: { id: profile.id },
      data: {
        plan: dto.plan,
        billingEmail: dto.billingEmail,
        trialEndsAt,
        onboardingStep: Math.max(profile.onboardingStep, 3),
      },
    });

    if (dto.teammateEmails?.length) {
      await this.prisma.teamMember.createMany({
        data: dto.teammateEmails.map((email) => ({ employerId: profile.id, email })),
      });
    }

    return this.profileFor(userId);
  }

  // Step 3/4 - Post a Job (created as DRAFT, preview & continue -> step 4)
  async postJob(userId: string, dto: PostJobDto) {
    const profile = await this.profileFor(userId);
    const job = await this.prisma.job.create({
      data: { ...dto, employerId: profile.id, status: 'DRAFT' },
    });
    await this.prisma.employerProfile.update({
      where: { id: profile.id },
      data: { onboardingStep: Math.max(profile.onboardingStep, 4) },
    });
    return job;
  }

  // Step 4/4 - Review & Launch: activates the job and completes onboarding
  async launchJob(userId: string, jobId: string) {
    const profile = await this.profileFor(userId);
    await this.prisma.job.updateMany({
      where: { id: jobId, employerId: profile.id },
      data: { status: 'ACTIVE' },
    });
    await this.prisma.employerProfile.update({
      where: { id: profile.id },
      data: { onboardingStep: 4, onboardingCompleted: true },
    });
    return this.prisma.job.findUnique({ where: { id: jobId } });
  }

  // Pause / reactivate / close one of the employer's own jobs.
  async setJobStatus(userId: string, jobId: string, status: JobStatus) {
    const profile = await this.profileFor(userId);
    const result = await this.prisma.job.updateMany({ where: { id: jobId, employerId: profile.id }, data: { status } });
    if (!result.count) throw new NotFoundException('Job not found');
    return this.prisma.job.findUnique({ where: { id: jobId } });
  }

  async myJobs(userId: string) {
    const profile = await this.profileFor(userId);
    return this.prisma.job.findMany({ where: { employerId: profile.id }, orderBy: { createdAt: 'desc' } });
  }

  // "Candidate Pool - Browse AI-matched candidates"
  async candidatePool(userId: string) {
    const profile = await this.profileFor(userId);
    const jobs = await this.prisma.job.findMany({ where: { employerId: profile.id, status: 'ACTIVE' } });
    const jobIds = jobs.map((j) => j.id);
    return this.prisma.application.findMany({
      where: { jobId: { in: jobIds } },
      include: { candidate: { include: { user: { select: { fullName: true } } } }, job: true },
      orderBy: { aiMatchScore: 'desc' },
    });
  }

  // "Hiring Pipeline (Kanban): Applied -> Screening -> Interview -> Shortlisted -> Offer -> Hired (or Rejected)"
  async pipeline(userId: string) {
    const profile = await this.profileFor(userId);
    const jobs = await this.prisma.job.findMany({ where: { employerId: profile.id } });
    const jobIds = jobs.map((j) => j.id);
    const applications = await this.prisma.application.findMany({
      where: { jobId: { in: jobIds } },
      include: { candidate: { include: { user: { select: { fullName: true } } } }, job: true },
    });

    const grouped: Record<string, typeof applications> = {};
    for (const app of applications) {
      grouped[app.status] = grouped[app.status] || [];
      grouped[app.status].push(app);
    }
    return grouped;
  }

  async team(userId: string) {
    const profile = await this.profileFor(userId);
    return this.prisma.teamMember.findMany({ where: { employerId: profile.id } });
  }

  async inviteTeammate(userId: string, email: string) {
    const profile = await this.profileFor(userId);
    return this.prisma.teamMember.create({ data: { employerId: profile.id, email } });
  }
}
