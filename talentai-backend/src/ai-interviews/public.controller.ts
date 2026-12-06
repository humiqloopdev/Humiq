import { Body, Controller, Get, Param, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { MAX_SNAPSHOT_BYTES } from './lib/proctoring';
import { ProctoringService } from './proctoring.service';
import { SessionsService } from './sessions.service';

// Candidate-facing endpoints: no login. Access is by share link (publicSlug), invite token, or the session id itself.
@Public()
@Controller('public/ai')
export class PublicInterviewsController {
  constructor(private sessions: SessionsService, private proctoring: ProctoringService) {}

  @Get('interviews/:slug')
  interview(@Param('slug') slug: string) {
    return this.sessions.interviewBySlug(slug);
  }

  @Get('invites/:token')
  invite(@Param('token') token: string) {
    return this.sessions.candidateByToken(token);
  }

  @Post('sessions')
  create(@Body() body: { interviewSlug: string; participantName?: string; participantEmail?: string }) {
    return this.sessions.createSession(body);
  }

  @Post('sessions/invite')
  fromInvite(@Body('inviteToken') inviteToken: string) {
    return this.sessions.createFromInvite(inviteToken);
  }

  @Get('sessions/:id')
  session(@Param('id') id: string) {
    return this.sessions.getSession(id);
  }

  @Post('sessions/:id/messages')
  message(
    @Param('id') id: string,
    @Body() body: { content: string; contentType?: string; questionId?: string; internal?: boolean },
  ) {
    return this.sessions.addMessage(id, body);
  }

  @Post('sessions/:id/chat')
  chat(
    @Param('id') id: string,
    @Body() body: { messages: { role: 'user' | 'assistant'; content: string }[]; currentQuestionIndex?: number; manualNavigation?: boolean },
  ) {
    return this.sessions.chat(id, body);
  }

  @Post('sessions/:id/current-question')
  currentQuestion(@Param('id') id: string, @Body('questionId') questionId: string) {
    return this.sessions.setCurrentQuestion(id, questionId);
  }

  @Post('sessions/:id/complete')
  complete(@Param('id') id: string) {
    return this.sessions.complete(id);
  }

  @Post('sessions/:id/anti-cheating')
  violation(@Param('id') id: string, @Body() body: { type: string; timestamp: number; detail?: string }) {
    return this.sessions.reportViolation(id, body);
  }

  // Proctoring. Batches of browser events (tab/focus/network/speed/camera) are validated and stored server-side.
  @Post('sessions/:id/proctoring/events')
  proctoringEvents(@Param('id') id: string, @Body() body: { events?: unknown }, @Req() req: Request) {
    return this.proctoring.recordEvents(id, body, req);
  }

  @Post('sessions/:id/proctoring/snapshots')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SNAPSHOT_BYTES, files: 1 } }))
  proctoringSnapshot(@Param('id') id: string, @UploadedFile() file: { buffer: Buffer; size: number } | undefined, @Body() body: { elapsedSec?: string; kind?: string; awayId?: string; source?: string }, @Req() req: Request) {
    return this.proctoring.saveSnapshot(id, file, body, req);
  }

  // A fixed-size download the candidate's browser times to measure real throughput.
  @Get('speedtest')
  speedtest(@Res() res: Response) {
    res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Encoding': 'identity' });
    res.send(this.proctoring.speedPayload());
  }

  // Used by the browser voice client (also via sendBeacon on page unload). Returns the status the client expects.
  @Post('voice/save')
  async voiceSave(
    @Body() body: { sessionId: string; messages?: { role: 'user' | 'assistant'; content: string; source?: string; questionId?: string }[]; complete?: boolean; currentQuestionIndex?: number },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.sessions.voiceSave(body);
    res.status(result.status);
    return result.body;
  }
}
