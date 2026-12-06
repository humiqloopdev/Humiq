import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  buildProctoringReport, cleanClientEvent, effectiveConfig, locationFromHeaders, MAX_EVENTS_PER_REQUEST, MAX_EVENTS_PER_SESSION,
  MAX_SNAPSHOT_BYTES, MAX_SNAPSHOTS_PER_SESSION, cleanId, normalizeIp, ProctoringConfig,
} from './lib/proctoring';

const DAY_MS = 24 * 3600_000;
// 256 KB of incompressible bytes, generated once, so the speed test measures real transfer rather than a compressed blob.
const SPEED_PAYLOAD = randomBytes(256 * 1024);

@Injectable()
export class ProctoringService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ProctoringService.name);
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService, private config: ConfigService) {}

  onModuleInit() {
    // Retention: purge old evidence at start-up and then daily.
    void this.purgeExpired().catch((e) => this.log.warn(`Retention purge failed: ${e?.message}`));
    this.timer = setInterval(() => void this.purgeExpired().catch(() => undefined), DAY_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  speedPayload() { return SPEED_PAYLOAD; }

  /* ── storage ─────────────────────────────────────────── */

  private root() { return resolve(this.config.get<string>('uploads.dir') || './uploads', 'proctoring'); }

  /** Resolves a stored file reference and refuses anything that escapes the proctoring folder. */
  private fileFor(sessionId: string, name: string) {
    const dir = resolve(this.root(), sessionId);
    const full = resolve(dir, name);
    if (!full.startsWith(dir + sep)) throw new ForbiddenException();
    return full;
  }

  /* ── candidate side (the session id is the credential, like the rest of the public API) ── */

  private async activeSession(sessionId: string) {
    const s = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
      select: { id: true, status: true, startedAt: true, interview: { select: { antiCheatingEnabled: true, proctoringConfig: true } } },
    });
    if (!s) throw new NotFoundException('Session not found');
    return { ...s, config: effectiveConfig(s.interview.antiCheatingEnabled, s.interview.proctoringConfig) };
  }

  /** Records the client's IP the first time it is seen and whenever it changes. */
  private async recordIp(sessionId: string, req: { ip?: string; headers: Record<string, any>; socket?: { remoteAddress?: string } }) {
    const trust = this.config.get('TRUST_PROXY') === 'true' || process.env.TRUST_PROXY === 'true';
    const ip = normalizeIp(trust ? (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress : req.socket?.remoteAddress ?? req.ip);
    if (!ip) return;
    const last = await this.prisma.aiProctoringEvent.findFirst({ where: { sessionId, type: 'IP' }, orderBy: { occurredAt: 'desc' } });
    if ((last?.data as any)?.ip === ip) return;
    await this.prisma.aiProctoringEvent.create({
      data: { sessionId, type: 'IP', occurredAt: new Date(), data: { ip, location: trust ? locationFromHeaders(req.headers, ip) : locationFromHeaders({}, ip) } },
    });
  }

  async recordEvents(sessionId: string, body: { events?: unknown }, req: any) {
    const s = await this.activeSession(sessionId);
    if (s.status !== 'IN_PROGRESS') return { accepted: 0 };
    if (!s.interview.antiCheatingEnabled) return { accepted: 0 };
    if (!Array.isArray(body?.events)) throw new BadRequestException('events must be an array');
    if (body.events.length > MAX_EVENTS_PER_REQUEST) throw new BadRequestException(`At most ${MAX_EVENTS_PER_REQUEST} events per request`);

    if (s.config.ip) await this.recordIp(sessionId, req);

    let clean = body.events.map((e) => cleanClientEvent(e, s.config, s)).filter((e): e is NonNullable<typeof e> => !!e);
    if (!clean.length) return { accepted: 0 };

    // One continuous absence is one episode: a repeated start or end for the same awayId (a retried batch) is ignored.
    if (clean.some((e) => e.type === 'AWAY_START' || e.type === 'AWAY_END')) {
      const seen = await this.prisma.aiProctoringEvent.findMany({ where: { sessionId, type: { in: ['AWAY_START', 'AWAY_END'] } }, select: { type: true, data: true } });
      const known = new Set(seen.map((r) => `${r.type}:${(r.data as any)?.awayId}`));
      clean = clean.filter((e) => {
        if (e.type !== 'AWAY_START' && e.type !== 'AWAY_END') return true;
        const key = `${e.type}:${(e.data as any).awayId}`;
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
      if (!clean.length) return { accepted: 0 };
    }

    const existing = await this.prisma.aiProctoringEvent.count({ where: { sessionId, type: { notIn: ['SNAPSHOT', 'AWAY_SHOT'] } } });
    const room = Math.max(0, MAX_EVENTS_PER_SESSION - existing);
    const take = clean.slice(0, room);
    if (take.length) {
      await this.prisma.aiProctoringEvent.createMany({ data: take.map((e) => ({ sessionId, type: e.type, occurredAt: e.occurredAt, data: (e.data ?? undefined) as any })) });
    }
    return { accepted: take.length };
  }

  /**
   * Stores one JPEG. kind "video" is a scheduled webcam snapshot; kind "away" is evidence for an absence episode
   * (body.awayId) and may come from the webcam or, only if the candidate chose to share it, the screen (body.source).
   */
  async saveSnapshot(sessionId: string, file: { buffer: Buffer; size: number } | undefined, body: { elapsedSec?: string; kind?: string; awayId?: string; source?: string }, req: any) {
    const s = await this.activeSession(sessionId);
    if (s.status !== 'IN_PROGRESS') throw new BadRequestException('Session is no longer active');
    const away = body?.kind === 'away';
    if (away && !s.config.session) throw new BadRequestException('Session proctoring is not enabled for this interview');
    if (!away && !s.config.video) throw new BadRequestException('Video monitoring is not enabled for this interview');
    const awayId = away ? cleanId(body.awayId) : undefined;
    if (away && !awayId) throw new BadRequestException('awayId is required');
    if (!file?.buffer?.length) throw new BadRequestException('file is required');
    if (file.size > MAX_SNAPSHOT_BYTES) throw new BadRequestException('Snapshot is too large');
    const b = file.buffer;
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) throw new BadRequestException('Snapshot must be a JPEG image');
    const type = away ? 'AWAY_SHOT' : 'SNAPSHOT';
    const count = await this.prisma.aiProctoringEvent.count({ where: { sessionId, type } });
    if (count >= MAX_SNAPSHOTS_PER_SESSION) throw new BadRequestException('Snapshot limit reached');
    if (away) {
      // Evidence belongs to an episode that has started, and each episode keeps a small number of images.
      const rows = await this.prisma.aiProctoringEvent.findMany({ where: { sessionId, type: { in: ['AWAY_START', 'AWAY_SHOT'] } }, select: { type: true, data: true } });
      if (!rows.some((r) => r.type === 'AWAY_START' && (r.data as any)?.awayId === awayId)) throw new BadRequestException('Unknown absence event');
      if (rows.filter((r) => r.type === 'AWAY_SHOT' && (r.data as any)?.awayId === awayId).length >= 8) throw new BadRequestException('Evidence limit reached for this event');
    }

    if (s.config.ip) await this.recordIp(sessionId, req);

    const name = `${randomUUID()}.jpg`;
    await fs.mkdir(resolve(this.root(), sessionId), { recursive: true });
    await fs.writeFile(this.fileFor(sessionId, name), b, { mode: 0o600 });
    const elapsed = Number(body?.elapsedSec);
    const data: Record<string, unknown> = { file: name, bytes: file.size, elapsedSec: Number.isFinite(elapsed) && elapsed >= 0 ? Math.round(elapsed) : null };
    if (away) { data.awayId = awayId; data.source = body.source === 'SCREEN' ? 'SCREEN' : 'CAMERA'; }
    const ev = await this.prisma.aiProctoringEvent.create({ data: { sessionId, type, occurredAt: new Date(), data: data as any }, select: { id: true } });
    return { id: ev.id };
  }

  /* ── recruiter side (owner only) ─────────────────────── */

  private async ownedSession(userId: string, sessionId: string) {
    const profile = await this.prisma.employerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Employer profile not found');
    const employerId = profile.id;
    const s = await this.prisma.aiInterviewSession.findFirst({
      where: { id: sessionId, interview: { employerId } },
      select: { id: true, antiCheatingLog: true, completedAt: true, lastActivityAt: true, status: true, interview: { select: { antiCheatingEnabled: true, proctoringConfig: true } } },
    });
    if (!s) throw new NotFoundException('Session not found');
    return s;
  }

  async report(userId: string, sessionId: string) {
    const s = await this.ownedSession(userId, sessionId);
    const enabled = s.interview.antiCheatingEnabled;
    const config = effectiveConfig(enabled, s.interview.proctoringConfig);
    const events = await this.prisma.aiProctoringEvent.findMany({ where: { sessionId }, orderBy: { occurredAt: 'asc' }, select: { id: true, type: true, occurredAt: true, data: true } });
    const legacy = Array.isArray(s.antiCheatingLog) ? (s.antiCheatingLog as any[]) : [];
    const sessionEnd = s.status === 'IN_PROGRESS' ? null : s.completedAt ?? s.lastActivityAt;
    return buildProctoringReport({ enabled, config, events, legacy, sessionEnd });
  }

  async snapshotFile(userId: string, sessionId: string, eventId: string) {
    await this.ownedSession(userId, sessionId);
    const ev = await this.prisma.aiProctoringEvent.findFirst({ where: { id: eventId, sessionId, type: { in: ['SNAPSHOT', 'AWAY_SHOT'] } }, select: { data: true } });
    const name = (ev?.data as any)?.file;
    if (!ev || typeof name !== 'string') throw new NotFoundException('Snapshot not found');
    try {
      return await fs.readFile(this.fileFor(sessionId, name));
    } catch {
      throw new NotFoundException('Snapshot file is no longer available');
    }
  }

  /* ── deletion & retention ────────────────────────────── */

  /** Removes the stored images of these sessions. Rows are removed by the database cascade. */
  async deleteFilesFor(sessionIds: string[]) {
    for (const id of sessionIds) {
      await fs.rm(join(this.root(), id), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async deleteFilesForInterview(interviewId: string) {
    const rows = await this.prisma.aiInterviewSession.findMany({ where: { interviewId }, select: { id: true } });
    await this.deleteFilesFor(rows.map((r) => r.id));
  }

  /** Deletes proctoring evidence older than PROCTORING_RETENTION_DAYS (default 90; 0 disables the purge). */
  async purgeExpired() {
    const days = Number(process.env.PROCTORING_RETENTION_DAYS ?? 90);
    if (!Number.isFinite(days) || days <= 0) return { purged: 0 };
    const cutoff = new Date(Date.now() - days * DAY_MS);
    const old = await this.prisma.aiProctoringEvent.findMany({ where: { createdAt: { lt: cutoff } }, distinct: ['sessionId'], select: { sessionId: true } });
    const ids = old.map((o) => o.sessionId);
    if (!ids.length) return { purged: 0 };
    await this.deleteFilesFor(ids);
    const res = await this.prisma.aiProctoringEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
    this.log.log(`Retention purge removed ${res.count} proctoring records older than ${days} days`);
    return { purged: res.count };
  }
}
