import {
  Body, CanActivate, Controller, Delete, ExecutionContext, Get, Injectable, Param, ParseIntPipe, Patch, Post, Put, Query, Req, Res, UnauthorizedException, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { OnboardingCandidateService } from './onboarding-candidate.service';
import { OnboardingHrService } from './onboarding-hr.service';
import { hashToken, rateLimit, settings } from './onboarding.util';

const upload = () => FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: (settings().maxFileMb + 1) * 1024 * 1024, files: 1 } });

function send(res: Response, f: { buf: Buffer; mime?: string; name?: string }, download = false) {
  res.setHeader('Content-Type', f.mime ?? 'application/octet-stream');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${(f.name ?? 'file').replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(f.buf);
}

/* ── HR (signed-in employer) ── */

@Roles(Role.EMPLOYER)
@Controller('onboarding')
export class OnboardingHrController {
  constructor(private readonly hr: OnboardingHrService) {}

  @Get('hire-preview/:applicationId')
  preview(@CurrentUser() u: AuthUser, @Param('applicationId') id: string) { return this.hr.hirePreview(u.id, id); }

  @Post('hire')
  hire(@CurrentUser() u: AuthUser, @Body() b: Record<string, any>) { return this.hr.hire(u.id, b); }

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) { return this.hr.list(u.id, q); }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.hr.detail(u.id, id); }

  @Get(':id/submissions/:version')
  snapshot(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('version', ParseIntPipe) v: number) { return this.hr.submissionSnapshot(u.id, id, v); }

  @Post(':id/resend')
  resend(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.hr.resend(u.id, id); }

  @Get(':id/documents/:docId/file')
  async file(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('docId') d: string, @Query('download') dl: string, @Res() res: Response) {
    send(res, await this.hr.documentFile(u.id, id, d), dl === '1');
  }

  @Get(':id/photo')
  async photo(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const p = await this.hr.photoFile(u.id, id);
    send(res, { buf: p.buf, mime: 'image/jpeg' });
  }

  @Patch(':id/documents/:docId')
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('docId') d: string, @Body() b: Record<string, any>) { return this.hr.reviewDocument(u.id, id, d, b); }

  @Post(':id/corrections')
  corrections(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: Record<string, any>) { return this.hr.requestCorrections(u.id, id, b); }

  @Post(':id/comments')
  comment(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: Record<string, any>) { return this.hr.addComment(u.id, id, b); }

  @Patch(':id/exemption')
  exemption(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: Record<string, any>) { return this.hr.setExemption(u.id, id, b.documentsExempt === true); }

  @Post(':id/approve')
  approve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: Record<string, any>) { return this.hr.approve(u.id, id, b); }

  @Post(':id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: Record<string, any>) { return this.hr.reject(u.id, id, b); }
}

/* ── Candidate (no account: the emailed link, then a short-lived session token) ── */

/** Accepts only the session token issued when the candidate acknowledged the invitation. */
@Injectable()
export class OnboardingSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const raw = req.headers['x-onboarding-session'];
    if (typeof raw !== 'string' || raw.length < 20) throw new UnauthorizedException('Your session has expired. Please open your onboarding link again.');
    const t = await this.prisma.onboardingInvitationToken.findUnique({ where: { sessionHash: hashToken(raw) } });
    if (!t || t.revokedAt || !t.sessionExpiresAt || t.sessionExpiresAt.getTime() < Date.now()) throw new UnauthorizedException('Your session has expired. Please open your onboarding link again.');
    req.onboardingId = t.onboardingId;
    return true;
  }
}

const sid = (req: { onboardingId: string }) => req.onboardingId;
const strict = (q: string | undefined) => q !== 'draft';

@Public()
@Controller('public/onboarding')
export class OnboardingPublicController {
  constructor(private readonly svc: OnboardingCandidateService) {}

  // The token travels in the request body, not the URL, so it never shows up in access or audit logs.
  @Post('invite/lookup')
  lookup(@Req() req: any, @Body() b: Record<string, any>) {
    rateLimit(`lookup:${req.ip}`, 30, 60_000);
    return this.svc.lookup(String(b.token ?? ''));
  }

  @Post('invite/acknowledge')
  ack(@Req() req: any, @Body() b: Record<string, any>) {
    rateLimit(`ack:${req.ip}`, 20, 60_000);
    return this.svc.acknowledge(String(b.token ?? ''));
  }

  @Post('invite/request-link')
  newLink(@Req() req: any, @Body() b: Record<string, any>) {
    rateLimit(`link:${req.ip}`, 5, 3_600_000);
    return this.svc.requestNewLink(String(b.token ?? ''));
  }

  @UseGuards(OnboardingSessionGuard) @Get('me')
  me(@Req() req: any) { return this.svc.me(sid(req)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/personal')
  personal(@Req() req: any, @Body() b: Record<string, any>, @Query('mode') m?: string) { return this.svc.savePersonal(sid(req), b, strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/family')
  family(@Req() req: any, @Body() b: Record<string, any>, @Query('mode') m?: string) { return this.svc.saveFamily(sid(req), b, strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/address')
  address(@Req() req: any, @Body() b: Record<string, any>, @Query('mode') m?: string) { return this.svc.saveAddress(sid(req), b, strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/experience')
  experience(@Req() req: any, @Body() b: Record<string, any>, @Query('mode') m?: string) { return this.svc.saveExperience(sid(req), b, strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/joining')
  joining(@Req() req: any, @Body() b: Record<string, any>, @Query('mode') m?: string) { return this.svc.saveJoining(sid(req), b, strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Put('me/documents')
  documents(@Req() req: any, @Query('mode') m?: string) { return this.svc.saveDocuments(sid(req), strict(m)); }

  @UseGuards(OnboardingSessionGuard) @Post('me/documents') @UseInterceptors(upload())
  uploadDoc(@Req() req: any, @Body() b: Record<string, any>, @UploadedFile() file: Express.Multer.File) { return this.svc.uploadDocument(sid(req), String(b.category ?? ''), b.slot, file); }

  @UseGuards(OnboardingSessionGuard) @Delete('me/documents/:docId')
  removeDoc(@Req() req: any, @Param('docId') d: string) { return this.svc.removeDocument(sid(req), d); }

  @UseGuards(OnboardingSessionGuard) @Get('me/documents/:docId/file')
  async docFile(@Req() req: any, @Param('docId') d: string, @Query('download') dl: string, @Res() res: Response) {
    send(res, await this.svc.documentFile(sid(req), d), dl === '1');
  }

  @UseGuards(OnboardingSessionGuard) @Post('me/photo') @UseInterceptors(upload())
  uploadPhoto(@Req() req: any, @UploadedFile() file: Express.Multer.File) { return this.svc.uploadPhoto(sid(req), file); }

  @UseGuards(OnboardingSessionGuard) @Get('me/photo')
  async photo(@Req() req: any, @Res() res: Response) { const p = await this.svc.photoFile(sid(req)); send(res, p); }

  @UseGuards(OnboardingSessionGuard) @Post('me/submit')
  submit(@Req() req: any, @Body() b: Record<string, any>) { return this.svc.submit(sid(req), b.declaration === true); }
}
