import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { GeneratorService } from './generator.service';
import { InterviewsService } from './interviews.service';
import { BenchmarkService } from './benchmark.service';
import { ProctoringService } from './proctoring.service';
import { SessionsService } from './sessions.service';

// Employer-side AI Interviews module: Dashboard, Interviews, Questions, Sessions (candidates + transcripts + AI reports).
@Roles(Role.EMPLOYER)
@Controller('employers/me/ai')
export class InterviewsController {
  constructor(
    private interviews: InterviewsService,
    private sessions: SessionsService,
    private generator: GeneratorService,
    private proctoring: ProctoringService,
    private benchmark: BenchmarkService,
  ) {}

  @Get('dashboard')
  dashboard(@CurrentUser() u: AuthUser) {
    return this.interviews.dashboardStats(u.id);
  }

  @Get('templates')
  templates() {
    return this.interviews.templates();
  }

  /* AI generator (server-sent events) */
  @Post('generate')
  async generate(@CurrentUser() u: AuthUser, @Res() res: Response, @Body() body: Record<string, any>) {
    return this.generator.generate(res, await this.interviews.employerIdFor(u.id), body);
  }

  @Post('refine')
  async refine(@CurrentUser() u: AuthUser, @Res() res: Response, @Body() body: Record<string, any>) {
    return this.generator.refine(res, await this.interviews.employerIdFor(u.id), body);
  }

  // Job description / resume text from a PDF upload or a URL.
  @Post('extract-text')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  extractText(@UploadedFile() file: Express.Multer.File | undefined, @Body('url') url?: string) {
    return this.generator.extractText(file, url);
  }

  /* Interviews */
  @Get('interviews')
  list(@CurrentUser() u: AuthUser) {
    return this.interviews.list(u.id);
  }

  @Post('interviews')
  create(@CurrentUser() u: AuthUser, @Body() body: Record<string, any>) {
    return this.interviews.create(u.id, body);
  }

  @Post('interviews/from-template')
  fromTemplate(@CurrentUser() u: AuthUser, @Body('templateId') templateId: string) {
    return this.interviews.createFromTemplate(u.id, templateId);
  }

  @Post('interviews/delete-many')
  removeMany(@CurrentUser() u: AuthUser, @Body('ids') ids: string[]) {
    return this.interviews.removeMany(u.id, ids);
  }

  @Get('interviews/:id')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.get(u.id, id);
  }

  @Patch('interviews/:id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.interviews.update(u.id, id, body);
  }

  @Delete('interviews/:id')
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.remove(u.id, id);
  }

  @Post('interviews/:id/publish')
  publish(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.publish(u.id, id);
  }

  @Post('interviews/:id/unpublish')
  unpublish(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.unpublish(u.id, id);
  }

  @Post('interviews/:id/duplicate')
  duplicate(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.duplicate(u.id, id);
  }

  @Post('interviews/:id/preview-session')
  preview(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.sessions.createPreview(u.id, id);
  }

  @Get('interviews/:id/insights')
  insights(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.interviewInsights(u.id, id);
  }

  /* Questions */
  @Get('questions')
  allQuestions(@CurrentUser() u: AuthUser) {
    return this.interviews.listAllQuestions(u.id);
  }

  @Post('interviews/:id/questions')
  addQuestion(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.interviews.addQuestion(u.id, id, body);
  }

  @Put('interviews/:id/questions/order')
  reorder(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body('questionIds') questionIds: string[]) {
    return this.interviews.reorderQuestions(u.id, id, questionIds);
  }

  @Patch('questions/:qid')
  updateQuestion(@CurrentUser() u: AuthUser, @Param('qid') qid: string, @Body() body: Record<string, any>) {
    return this.interviews.updateQuestion(u.id, qid, body);
  }

  @Delete('questions/:qid')
  removeQuestion(@CurrentUser() u: AuthUser, @Param('qid') qid: string) {
    return this.interviews.removeQuestion(u.id, qid);
  }

  /* Candidates */
  @Get('candidates')
  allCandidates(@CurrentUser() u: AuthUser) {
    return this.interviews.listAllCandidates(u.id);
  }

  @Post('candidates/delete-many')
  removeCandidates(@CurrentUser() u: AuthUser, @Body('ids') ids: string[]) {
    return this.interviews.removeCandidates(u.id, ids);
  }

  @Patch('candidates/:cid')
  updateCandidate(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Body() body: Record<string, any>) {
    return this.interviews.updateCandidate(u.id, cid, body);
  }

  // Existing invite flow + email: creates (or reuses) the candidate's personal link and emails it.
  @Post('interviews/:id/invite')
  invite(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: { name?: string; email?: string }) {
    return this.interviews.inviteByEmail(u.id, id, body);
  }

  @Get('interviews/:id/candidates')
  candidates(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.interviews.listCandidates(u.id, id);
  }

  @Post('interviews/:id/candidates')
  addCandidate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.interviews.addCandidate(u.id, id, body);
  }

  @Post('interviews/:id/candidates/bulk')
  addCandidates(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body('candidates') candidates: Record<string, any>[]) {
    return this.interviews.addCandidatesBulk(u.id, id, candidates);
  }

  /* Sessions */
  @Get('sessions')
  sessionList(
    @CurrentUser() u: AuthUser,
    @Query('interviewId') interviewId?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    return this.interviews.listSessions(u.id, { interviewId, status, limit: limit ? parseInt(limit, 10) : undefined });
  }

  @Post('sessions/delete-many')
  removeSessions(@CurrentUser() u: AuthUser, @Body('ids') ids: string[]) {
    return this.interviews.removeSessions(u.id, ids);
  }

  @Get('sessions/:sid')
  sessionDetail(@CurrentUser() u: AuthUser, @Param('sid') sid: string) {
    return this.interviews.sessionDetail(u.id, sid);
  }

  @Get('sessions/:sid/benchmark')
  sessionBenchmark(@CurrentUser() u: AuthUser, @Param('sid') sid: string) {
    return this.benchmark.forSession(u.id, sid);
  }

  @Get('sessions/:sid/proctoring')
  proctoringReport(@CurrentUser() u: AuthUser, @Param('sid') sid: string) {
    return this.proctoring.report(u.id, sid);
  }

  @Get('sessions/:sid/proctoring/snapshots/:eid')
  async proctoringSnapshot(@CurrentUser() u: AuthUser, @Param('sid') sid: string, @Param('eid') eid: string, @Res() res: Response) {
    const img = await this.proctoring.snapshotFile(u.id, sid, eid);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(img);
  }

  @Post('sessions/:sid/summarize')
  summarize(@CurrentUser() u: AuthUser, @Param('sid') sid: string) {
    return this.sessions.summarize(u.id, sid);
  }
}
