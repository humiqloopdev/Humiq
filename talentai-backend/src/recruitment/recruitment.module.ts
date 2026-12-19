import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AiInterviewsModule } from '../ai-interviews/ai-interviews.module';
import { AnalyticsService } from './analytics.service';
import { CandidateApplicationsService } from './candidate-applications.service';
import { EmployerCandidatesService } from './employer-candidates.service';
import { EmployerJobsService } from './employer-jobs.service';
import { JobContentService } from './job-content.service';
import { PublicJobsService } from './public-jobs.service';
import { RecruitmentCandidateController, RecruitmentEmployerController, RecruitmentPublicController } from './recruitment.controllers';

// Job Posting & Recruitment Management: job management, public job board, applications, AI scorecards and analytics.
// It builds on the existing jobs / applications / AI interview modules instead of replacing them.
@Module({
  imports: [AiModule, AiInterviewsModule],
  controllers: [RecruitmentEmployerController, RecruitmentPublicController, RecruitmentCandidateController],
  providers: [EmployerJobsService, JobContentService, EmployerCandidatesService, AnalyticsService, PublicJobsService, CandidateApplicationsService],
})
export class RecruitmentModule {}
