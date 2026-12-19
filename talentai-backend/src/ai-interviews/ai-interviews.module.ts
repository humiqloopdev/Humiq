import { Module } from '@nestjs/common';
import { CandidateInterviewsController } from './candidate-interviews.controller';
import { CandidateInterviewsService } from './candidate-interviews.service';
import { GeneratorService } from './generator.service';
import { InterviewsController } from './interviews.controller';
import { InterviewsService } from './interviews.service';
import { BenchmarkService } from './benchmark.service';
import { ProctoringService } from './proctoring.service';
import { PublicInterviewsController } from './public.controller';
import { SessionsService } from './sessions.service';
import { ScorecardService } from './scorecard.service';
import { JobInterviewService } from './job-interview.service';

@Module({
  controllers: [InterviewsController, PublicInterviewsController, CandidateInterviewsController],
  providers: [InterviewsService, SessionsService, GeneratorService, CandidateInterviewsService, ProctoringService, BenchmarkService, ScorecardService, JobInterviewService],
  exports: [SessionsService, ScorecardService, JobInterviewService],
})
export class AiInterviewsModule {}
