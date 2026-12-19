import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from '../ai/ai.service';

@Injectable()
export class ApplicationsService {
  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
  ) {}

  // "Apply -> Application submitted -> Status pipeline: Applied -> In Review ->
  // Shortlisted -> Interview Scheduled -> Offer Received (or Rejected/Withdrawn)"
  async apply(candidateUserId: string, jobId: string) {
    const candidate = await this.prisma.candidateProfile.findUnique({ where: { userId: candidateUserId } });
    if (!candidate) throw new NotFoundException('Candidate profile not found');

    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.status !== 'ACTIVE') throw new NotFoundException('Job not found or not accepting applications');

    const aiMatchScore = await this.aiService.matchScore(candidate, job);

    return this.prisma.application.upsert({
      where: { jobId_candidateId: { jobId, candidateId: candidate.id } },
      update: {},
      create: {
        jobId,
        candidateId: candidate.id,
        aiMatchScore,
        status: ApplicationStatus.APPLIED,
      },
    });
  }

  // Employer moves an applicant through the hiring pipeline. Ownership is
  // enforced by checking the application's job belongs to this employer.
  async updateStatus(employerUserId: string, applicationId: string, status: ApplicationStatus) {
    const employer = await this.prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
    if (!employer) throw new NotFoundException('Employer profile not found');

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { job: true },
    });
    if (!application) throw new NotFoundException('Application not found');
    if (application.job.employerId !== employer.id) {
      throw new ForbiddenException('This application does not belong to one of your jobs');
    }

    // Hiring goes through the onboarding module (POST /onboarding/hire), which creates the onboarding record and
    // sends the invitation. A hired application is not moved around the pipeline afterwards.
    if (status === ApplicationStatus.HIRED) throw new BadRequestException('Use the Hire action to hire a candidate.');
    if (application.status === ApplicationStatus.HIRED) throw new BadRequestException('This candidate has been hired and can no longer be moved in the pipeline.');

    return this.prisma.application.update({ where: { id: applicationId }, data: { status } });
  }

  async withdraw(candidateUserId: string, applicationId: string) {
    const candidate = await this.prisma.candidateProfile.findUnique({ where: { userId: candidateUserId } });
    if (!candidate) throw new NotFoundException('Candidate profile not found');

    const application = await this.prisma.application.findUnique({ where: { id: applicationId } });
    if (!application || application.candidateId !== candidate.id) {
      throw new NotFoundException('Application not found');
    }

    return this.prisma.application.update({
      where: { id: applicationId },
      data: { status: ApplicationStatus.WITHDRAWN },
    });
  }
}
