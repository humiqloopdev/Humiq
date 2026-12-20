import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AnalyticsService } from './analytics.service';
import { CandidateApplicationsService } from './candidate-applications.service';
import { EmployerCandidatesService } from './employer-candidates.service';
import { EmployerJobsService } from './employer-jobs.service';
import { JobContentService } from './job-content.service';
import { PublicJobsService } from './public-jobs.service';

/** Employer: Job Management, candidates, scorecards and analytics. */
@Roles(Role.EMPLOYER)
@Controller('recruitment/employer')
export class RecruitmentEmployerController {
  constructor(
    private jobs: EmployerJobsService,
    private candidates: EmployerCandidatesService,
    private analytics: AnalyticsService,
    private content: JobContentService,
  ) {}

  /** AI-drafted description, responsibilities and qualifications from the title, category, experience and skills. */
  @Post('jobs/generate-content')
  @HttpCode(200)
  generateContent(@CurrentUser() u: AuthUser, @Body() body: Record<string, any>) {
    return this.content.generate(u.id, body);
  }

  @Get('jobs')
  list(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    return this.jobs.list(u.id, q);
  }

  @Post('jobs')
  create(@CurrentUser() u: AuthUser, @Body() body: Record<string, any>) {
    return this.jobs.create(u.id, body);
  }

  @Get('jobs/:id')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.jobs.get(u.id, id);
  }

  @Patch('jobs/:id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.jobs.update(u.id, id, body);
  }

  @Patch('jobs/:id/status')
  setStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body('status') status: string) {
    return this.jobs.setStatus(u.id, id, status);
  }

  @Post('jobs/:id/duplicate')
  duplicate(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.jobs.duplicate(u.id, id);
  }

  @Delete('jobs/:id')
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.jobs.remove(u.id, id);
  }

  @Get('jobs/:id/candidates')
  candidatesFor(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: Record<string, string>) {
    return this.candidates.list(u.id, id, q);
  }

  @Get('analytics')
  overview(@CurrentUser() u: AuthUser, @Query('days') days?: string) {
    return this.analytics.forEmployer(u.id, { days });
  }

  @Get('jobs/:id/analytics')
  jobAnalytics(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('days') days?: string) {
    return this.analytics.forEmployer(u.id, { jobId: id, days });
  }

  @Get('applications/:id')
  application(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.candidates.detail(u.id, id);
  }

  @Patch('applications/:id/decision')
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: { decision: string; note?: string }) {
    return this.candidates.decide(u.id, id, body.decision, body.note);
  }

  @Post('applications/:id/remind')
  @HttpCode(200)
  remind(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.candidates.remind(u.id, id);
  }

  @Get('applications/:id/resume')
  async resume(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const { path, filename } = await this.candidates.resumePath(u.id, id);
    res.download(path, filename);
  }

  @Get('scorecards')
  scorecards(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    return this.candidates.scorecardList(u.id, q);
  }

  @Get('scorecards/:sessionId')
  scorecard(@CurrentUser() u: AuthUser, @Param('sessionId') sessionId: string) {
    return this.candidates.scorecard(u.id, sessionId);
  }

  @Post('scorecards/:sessionId/regenerate')
  @HttpCode(200)
  regenerate(@CurrentUser() u: AuthUser, @Param('sessionId') sessionId: string) {
    return this.candidates.regenerateScorecard(u.id, sessionId);
  }
}

/** Public job board. Only published, in-date jobs are ever returned. */
@Controller('recruitment/jobs')
export class RecruitmentPublicController {
  constructor(private jobs: PublicJobsService) {}

  @Public()
  @Get()
  search(@Query() q: Record<string, string>) {
    return this.jobs.search(q);
  }

  // Declared before ':id' so "popular" is not read as a job id.
  @Public()
  @Get('popular')
  popular(@Query('limit') limit?: string) {
    const n = parseInt(limit ?? '8', 10);
    return this.jobs.popular(Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 8);
  }

  @Public()
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.jobs.detail(id);
  }

  @Public()
  @Post(':id/impression')
  @HttpCode(200)
  impression(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.jobs.recordImpression(id, req, res);
  }
}

/** Candidate: apply, track applications, start the AI interview. */
@Roles(Role.CANDIDATE)
@Controller('recruitment/candidate')
export class RecruitmentCandidateController {
  constructor(private applications: CandidateApplicationsService) {}

  @Get('prefill')
  prefill(@CurrentUser() u: AuthUser) {
    return this.applications.prefill(u.id);
  }

  @Get('jobs/:jobId/status')
  status(@CurrentUser() u: AuthUser, @Param('jobId') jobId: string) {
    return this.applications.statusForJob(u.id, jobId);
  }

  @Post('jobs/:jobId/apply')
  @UseInterceptors(
    FileInterceptor('resume', {
      storage: diskStorage({
        destination: process.env.FILE_UPLOAD_DIR || './uploads',
        filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${extname(file.originalname)}`),
      }),
      limits: { fileSize: parseInt(process.env.RESUME_MAX_SIZE_MB || '5', 10) * 1024 * 1024 },
      fileFilter: (_req, file, cb) => cb(null, ['.pdf', '.doc', '.docx'].includes(extname(file.originalname).toLowerCase())),
    }),
  )
  apply(@CurrentUser() u: AuthUser, @Param('jobId') jobId: string, @Body() body: Record<string, any>, @UploadedFile() file?: Express.Multer.File) {
    return this.applications.apply(u.id, jobId, body, file);
  }

  @Get('applications')
  list(@CurrentUser() u: AuthUser) {
    return this.applications.list(u.id);
  }

  @Get('applications/:id')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.applications.get(u.id, id);
  }

  @Post('applications/:id/interview/start')
  @HttpCode(200)
  start(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.applications.startInterview(u.id, id);
  }

  @Patch('applications/:id/withdraw')
  withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.applications.withdraw(u.id, id);
  }
}
