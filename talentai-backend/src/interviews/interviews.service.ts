import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { SubmitInterviewDto } from './dto/submit-interview.dto';

@Injectable()
export class InterviewsService {
  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
  ) {}

  async findOne(userId: string, id: string) {
    const interview = await this.prisma.interview.findUnique({
      where: { id },
      include: { candidate: true },
    });
    if (!interview) throw new NotFoundException('Interview not found');
    if (interview.candidate.userId !== userId) throw new ForbiddenException();
    return interview;
  }

  async myInterviews(userId: string) {
    const candidate = await this.prisma.candidateProfile.findUnique({ where: { userId } });
    if (!candidate) throw new NotFoundException('Candidate profile not found');
    return this.prisma.interview.findMany({
      where: { candidateId: candidate.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Candidate submits transcript/recording -> AI scores it -> application (if any) advances.
  async submit(userId: string, id: string, dto: SubmitInterviewDto) {
    const interview = await this.findOne(userId, id);

    const { score, feedback } = await this.aiService.scoreInterview(interview, dto.transcript);

    const updated = await this.prisma.interview.update({
      where: { id },
      data: {
        transcript: dto.transcript,
        videoUrl: dto.videoUrl,
        durationSeconds: dto.durationSeconds,
        aiScore: score,
        feedback,
        status: 'COMPLETED',
      },
    });

    if (interview.applicationId) {
      await this.prisma.application.update({
        where: { id: interview.applicationId },
        data: { status: 'INTERVIEW_SCHEDULED' },
      });
    }

    return updated;
  }
}
