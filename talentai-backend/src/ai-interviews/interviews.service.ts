import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { buildInviteEmail } from './lib/invite-email';
import { isValidEmail, normalizeEmail } from './lib/participation';
import { cleanSkillInput } from './lib/skills';
import { INTERVIEW_TEMPLATES } from './lib/interview-templates';
import { nanoid } from './lib/id';
import { getSessionOverallScore } from './lib/session-score';
import { normalizeProctoringConfig } from './lib/proctoring';
import { ProctoringService } from './proctoring.service';

// Fields an employer may set on an interview. Everything else (ids, owner, timestamps) is server-controlled.
const INTERVIEW_FIELDS = [
  'title', 'description', 'objective', 'assessmentCriteria', 'mode', 'allowModeSwitch', 'aiPersona', 'aiName', 'aiTone',
  'followUpDepth', 'language', 'llmProvider', 'llmModel', 'isActive', 'timeLimitMinutes', 'customBranding', 'requireInvite',
  'invitedEmails', 'chatEnabled', 'voiceEnabled', 'videoEnabled', 'antiCheatingEnabled', 'promptEngineeringEnabled', 'proctoringConfig', 'requiredSkills', 'experienceLevel',
] as const;

const QUESTION_FIELDS = [
  'text', 'description', 'type', 'options', 'starterCode', 'validationRules', 'followUpPrompts', 'probeOnShort', 'probeThreshold',
  'showIf', 'skipIf', 'timeLimitSeconds', 'isRequired', 'allowFileUpload', 'allowedFileTypes', 'section',
] as const;

const CANDIDATE_FIELDS = [
  'name', 'email', 'phone', 'gender', 'birthday', 'notes', 'education', 'school', 'major', 'graduationYear', 'workExperience',
] as const;

const JSON_FIELDS = new Set(['proctoringConfig', 'assessmentCriteria', 'customBranding', 'options', 'starterCode', 'validationRules', 'followUpPrompts', 'showIf', 'skipIf']);

function pick(body: Record<string, any>, fields: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    if (body[f] === undefined) continue;
    // Only the two known sections are accepted; anything else is ignored.
    if (f === 'section') { if (body[f] === 'CORE' || body[f] === 'PROMPT_ENGINEERING') out[f] = body[f]; continue; }
    if (f === 'promptEngineeringEnabled') { out[f] = body[f] === true; continue; }
    // Prisma needs an explicit marker to store JSON null.
    out[f] = JSON_FIELDS.has(f) && body[f] === null ? Prisma.JsonNull : body[f];
  }
  return out;
}

/** Skills are de-duplicated and capped; experience level is a short free-text label (or cleared). */
function sanitizeInterview(data: Record<string, any>): Record<string, any> {
  if (data.requiredSkills !== undefined) data.requiredSkills = cleanSkillInput(data.requiredSkills);
  if (data.proctoringConfig !== undefined) data.proctoringConfig = normalizeProctoringConfig(data.proctoringConfig) ?? Prisma.JsonNull;
  if (data.experienceLevel !== undefined) {
    const level = typeof data.experienceLevel === 'string' ? data.experienceLevel.trim().slice(0, 40) : '';
    data.experienceLevel = level || null;
  }
  return data;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class InterviewsService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private config: ConfigService,
    private proctoring: ProctoringService,
  ) {}

  /** Every request is scoped to the signed-in employer's own interviews. */
  async employerIdFor(userId: string): Promise<string> {
    const profile = await this.prisma.employerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Employer profile not found');
    return profile.id;
  }

  private async ownedInterview(employerId: string, id: string) {
    const interview = await this.prisma.aiInterview.findFirst({ where: { id, employerId } });
    if (!interview) throw new NotFoundException('Interview not found');
    return interview;
  }

  /* ── Interviews ─────────────────────────────────────────── */

  async list(userId: string) {
    const employerId = await this.employerIdFor(userId);
    const rows = await this.prisma.aiInterview.findMany({
      where: { employerId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { questions: true, sessions: true } } },
    });
    return { interviews: rows };
  }

  async get(userId: string, id: string) {
    const employerId = await this.employerIdFor(userId);
    const interview = await this.prisma.aiInterview.findFirst({
      where: { id, employerId },
      include: { questions: { orderBy: { order: 'asc' } }, _count: { select: { sessions: true } } },
    });
    if (!interview) throw new NotFoundException('Interview not found');
    return interview;
  }

  async create(userId: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    if (!body.title) throw new BadRequestException('title is required');
    // `questions` lets the AI generator save a whole interview (settings + questions) in one transaction.
    const questions = Array.isArray(body.questions) ? body.questions.filter((q: any) => q?.text) : [];
    return this.prisma.aiInterview.create({
      data: {
        ...(sanitizeInterview(pick(body, INTERVIEW_FIELDS)) as any),
        employerId,
        requireInvite: true,
        ...(questions.length
          ? { questions: { create: questions.map((q: any, i: number) => ({ ...(pick(q, QUESTION_FIELDS) as any), order: i })) } }
          : {}),
      },
      include: { questions: { orderBy: { order: 'asc' } } },
    });
  }

  templates() {
    return INTERVIEW_TEMPLATES;
  }

  async createFromTemplate(userId: string, templateId: string) {
    const employerId = await this.employerIdFor(userId);
    const t = INTERVIEW_TEMPLATES.find((x) => x.id === templateId);
    if (!t) throw new NotFoundException('Template not found');
    return this.prisma.aiInterview.create({
      data: {
        employerId,
        title: t.title,
        description: t.description,
        objective: t.objective,
        aiTone: t.aiTone,
        followUpDepth: t.followUpDepth,
        assessmentCriteria: t.assessmentCriteria as any,
        chatEnabled: t.chatEnabled,
        voiceEnabled: t.voiceEnabled,
        videoEnabled: t.videoEnabled,
        timeLimitMinutes: t.timeLimitMinutes ?? null,
        requireInvite: true,
        questions: {
          create: t.questions.map((q) => ({
            order: q.order,
            text: q.text,
            description: q.description ?? null,
            type: q.type,
            options: (q.options as any) ?? undefined,
            probeOnShort: q.probeOnShort ?? true,
            isRequired: q.isRequired ?? true,
          })),
        },
      },
      include: { questions: { orderBy: { order: 'asc' } } },
    });
  }

  async update(userId: string, id: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, id);
    return this.prisma.aiInterview.update({ where: { id }, data: sanitizeInterview(pick(body, INTERVIEW_FIELDS)) as any });
  }

  async remove(userId: string, id: string) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, id);
    await this.proctoring.deleteFilesForInterview(id);
    await this.prisma.aiInterview.delete({ where: { id } });
    return { success: true };
  }

  async removeMany(userId: string, ids: string[]) {
    const employerId = await this.employerIdFor(userId);
    const owned = await this.prisma.aiInterview.findMany({ where: { id: { in: ids ?? [] }, employerId }, select: { id: true } });
    for (const o of owned) await this.proctoring.deleteFilesForInterview(o.id);
    const res = await this.prisma.aiInterview.deleteMany({ where: { id: { in: owned.map((o) => o.id) } } });
    return { deleted: res.count };
  }

  async publish(userId: string, id: string) {
    const employerId = await this.employerIdFor(userId);
    const interview = await this.ownedInterview(employerId, id);
    const slug = interview.publicSlug ?? nanoid(10);
    // publishedAt is when it first went live; republishing keeps the original date.
    await this.prisma.aiInterview.update({ where: { id }, data: { publicSlug: slug, isActive: true, publishedAt: interview.publishedAt ?? new Date() } });
    return { slug };
  }

  async unpublish(userId: string, id: string) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, id);
    await this.prisma.aiInterview.update({ where: { id }, data: { isActive: false } });
    return { success: true };
  }

  async duplicate(userId: string, id: string) {
    const employerId = await this.employerIdFor(userId);
    const src = await this.prisma.aiInterview.findFirst({
      where: { id, employerId },
      include: { questions: { orderBy: { order: 'asc' } } },
    });
    if (!src) throw new NotFoundException('Interview not found');
    const { id: _id, createdAt: _c, updatedAt: _u, publicSlug: _s, questions, ...rest } = src;
    return this.prisma.aiInterview.create({
      data: {
        ...(rest as any),
        title: `${src.title} (Copy)`,
        isActive: false,
        publicSlug: null,
        assessmentCriteria: src.assessmentCriteria ?? Prisma.JsonNull,
        customBranding: src.customBranding ?? Prisma.JsonNull,
        proctoringConfig: src.proctoringConfig ?? Prisma.JsonNull,
        questions: {
          create: questions.map(({ id: _qid, interviewId: _iid, createdAt: _qc, updatedAt: _qu, ...q }) => ({
            ...(q as any),
            options: q.options ?? Prisma.JsonNull,
            starterCode: q.starterCode ?? Prisma.JsonNull,
            validationRules: q.validationRules ?? Prisma.JsonNull,
            followUpPrompts: q.followUpPrompts ?? Prisma.JsonNull,
            showIf: q.showIf ?? Prisma.JsonNull,
            skipIf: q.skipIf ?? Prisma.JsonNull,
          })),
        },
      },
      include: { questions: { orderBy: { order: 'asc' } } },
    });
  }

  /* ── Questions ──────────────────────────────────────────── */

  async addQuestion(userId: string, interviewId: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    if (!body.text) throw new BadRequestException('text is required');
    let order = body.order;
    if (order === undefined) {
      const last = await this.prisma.aiInterviewQuestion.findFirst({ where: { interviewId }, orderBy: { order: 'desc' } });
      order = (last?.order ?? -1) + 1;
    }
    return this.prisma.aiInterviewQuestion.create({
      data: { ...(pick(body, QUESTION_FIELDS) as any), interviewId, order },
    });
  }

  private async ownedQuestion(employerId: string, questionId: string) {
    const q = await this.prisma.aiInterviewQuestion.findFirst({ where: { id: questionId, interview: { employerId } } });
    if (!q) throw new NotFoundException('Question not found');
    return q;
  }

  async updateQuestion(userId: string, questionId: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedQuestion(employerId, questionId);
    return this.prisma.aiInterviewQuestion.update({ where: { id: questionId }, data: pick(body, QUESTION_FIELDS) as any });
  }

  async removeQuestion(userId: string, questionId: string) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedQuestion(employerId, questionId);
    await this.prisma.aiInterviewQuestion.delete({ where: { id: questionId } });
    return { success: true };
  }

  async reorderQuestions(userId: string, interviewId: string, questionIds: string[]) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    await this.prisma.$transaction(
      (questionIds ?? []).map((id, order) =>
        this.prisma.aiInterviewQuestion.updateMany({ where: { id, interviewId }, data: { order } }),
      ),
    );
    return { success: true };
  }

  /** Flat list of every question across the employer's interviews (the "Questions" library). */
  async listAllQuestions(userId: string) {
    const employerId = await this.employerIdFor(userId);
    return this.prisma.aiInterviewQuestion.findMany({
      where: { interview: { employerId } },
      orderBy: { createdAt: 'desc' },
      include: { interview: { select: { id: true, title: true } } },
    });
  }

  /* ── Candidates (invite list) ───────────────────────────── */

  async listCandidates(userId: string, interviewId: string) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    const candidates = await this.prisma.aiInterviewCandidate.findMany({
      where: { interviewId },
      orderBy: { createdAt: 'desc' },
      include: { session: { include: { _count: { select: { messages: true } } } } },
    });
    return { candidates };
  }

  /** Every candidate across all interviews: backs the sidebar "Sessions" page. */
  async listAllCandidates(userId: string) {
    const employerId = await this.employerIdFor(userId);
    const candidates = await this.prisma.aiInterviewCandidate.findMany({
      where: { interview: { employerId } },
      orderBy: { createdAt: 'desc' },
      include: {
        interview: { select: { id: true, title: true, chatEnabled: true, voiceEnabled: true, videoEnabled: true } },
        session: { include: { _count: { select: { messages: true } } } },
      },
    });
    return { candidates };
  }

  async addCandidate(userId: string, interviewId: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    if (!body.name) throw new BadRequestException('name is required');
    const data = pick(body, CANDIDATE_FIELDS);
    return this.prisma.aiInterviewCandidate.create({
      data: { ...(data as any), email: data.email?.trim().toLowerCase() || null, interviewId, inviteToken: nanoid(12) },
    });
  }

  /**
   * Invite flow: find or create the candidate for this interview (the same record and personal link the
   * "Copy link" button uses), then email them that link. The invite is saved even if the email cannot be sent,
   * so the employer can still copy the link; `emailSent` / `emailError` tell the UI what to show.
   */
  async inviteByEmail(userId: string, interviewId: string, body: { name?: string; email?: string }) {
    const employerId = await this.employerIdFor(userId);
    const interview = await this.ownedInterview(employerId, interviewId);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) throw new BadRequestException('Enter a valid email address');

    let candidate = await this.prisma.aiInterviewCandidate.findFirst({ where: { interviewId, email } });
    if (!candidate) {
      const name = body.name?.trim() || email.split('@')[0];
      candidate = await this.prisma.aiInterviewCandidate.create({ data: { interviewId, name, email, inviteToken: nanoid(12) } });
    } else if (!candidate.inviteToken) {
      candidate = await this.prisma.aiInterviewCandidate.update({ where: { id: candidate.id }, data: { inviteToken: nanoid(12) } });
    }

    // Same URL shape the frontend's "Copy link" produces: <app origin>/i/invite/<token>.
    const inviteUrl = `${this.config.get<string>('frontendUrl')}/i/invite/${candidate.inviteToken}`;
    const profile = await this.prisma.employerProfile.findUnique({ where: { id: employerId }, select: { companyName: true } });
    const message = buildInviteEmail({
      name: candidate.name,
      company: profile?.companyName?.trim() || 'Humiq Loop',
      interviewTitle: interview.title,
      url: inviteUrl,
    });
    const result = await this.mail.send({ to: email, subject: message.subject, text: message.text, html: message.html });
    return { candidate, inviteUrl, emailSent: result.sent, emailError: result.error ?? null };
  }

  async addCandidatesBulk(userId: string, interviewId: string, candidates: Record<string, any>[]) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    if (!Array.isArray(candidates) || !candidates.length) throw new BadRequestException('candidates is required');
    const seen = new Set<string>();
    const rows = candidates
      .map((c) => pick(c, CANDIDATE_FIELDS))
      .filter((c) => {
        if (!c.name) return false;
        const email = c.email?.trim().toLowerCase();
        if (!email) return true;
        if (seen.has(email)) return false;
        seen.add(email);
        return true;
      })
      .slice(0, 500)
      .map((c) => ({ ...(c as any), email: c.email?.trim().toLowerCase() || null, interviewId, inviteToken: nanoid(12) }));
    const res = rows.length ? await this.prisma.aiInterviewCandidate.createMany({ data: rows }) : { count: 0 };
    return { created: res.count, total: rows.length };
  }

  async updateCandidate(userId: string, candidateId: string, body: Record<string, any>) {
    const employerId = await this.employerIdFor(userId);
    const existing = await this.prisma.aiInterviewCandidate.findFirst({ where: { id: candidateId, interview: { employerId } } });
    if (!existing) throw new NotFoundException('Candidate not found');
    const data = pick(body, CANDIDATE_FIELDS);
    if (data.email !== undefined) data.email = data.email?.trim().toLowerCase() || null;
    return this.prisma.aiInterviewCandidate.update({ where: { id: candidateId }, data: data as any });
  }

  async removeCandidates(userId: string, ids: string[]) {
    const employerId = await this.employerIdFor(userId);
    const res = await this.prisma.aiInterviewCandidate.deleteMany({ where: { id: { in: ids ?? [] }, interview: { employerId } } });
    return { deleted: res.count };
  }

  /* ── Sessions ───────────────────────────────────────────── */

  async listSessions(userId: string, opts: { interviewId?: string; status?: string; limit?: number }) {
    const employerId = await this.employerIdFor(userId);
    const sessions = await this.prisma.aiInterviewSession.findMany({
      where: {
        interview: { employerId },
        ...(opts.interviewId ? { interviewId: opts.interviewId } : {}),
        ...(opts.status ? { status: opts.status as any } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(opts.limit ?? 50, 200),
      include: {
        interview: { select: { id: true, title: true, chatEnabled: true, voiceEnabled: true, videoEnabled: true } },
        _count: { select: { messages: true } },
      },
    });
    return { sessions };
  }

  async removeSessions(userId: string, ids: string[]) {
    const employerId = await this.employerIdFor(userId);
    const owned = await this.prisma.aiInterviewSession.findMany({ where: { id: { in: ids ?? [] }, interview: { employerId } }, select: { id: true } });
    await this.proctoring.deleteFilesFor(owned.map((o) => o.id));
    const res = await this.prisma.aiInterviewSession.deleteMany({ where: { id: { in: owned.map((o) => o.id) } } });
    return { deleted: res.count };
  }

  async sessionDetail(userId: string, sessionId: string) {
    const employerId = await this.employerIdFor(userId);
    const s = await this.prisma.aiInterviewSession.findFirst({
      where: { id: sessionId, interview: { employerId } },
      include: {
        interview: { select: { title: true, objective: true } },
        messages: { orderBy: { timestamp: 'asc' } },
      },
    });
    if (!s) throw new NotFoundException('Session not found');
    const { interview, ...rest } = s;
    return { ...rest, interviewTitle: interview.title, interviewObjective: interview.objective };
  }

  async interviewInsights(userId: string, interviewId: string) {
    const employerId = await this.employerIdFor(userId);
    await this.ownedInterview(employerId, interviewId);
    const sessions = await this.prisma.aiInterviewSession.findMany({
      where: { interviewId, status: 'COMPLETED' },
      select: { participantEmail: true, totalDurationSeconds: true, themes: true, _count: { select: { messages: true } } },
    });
    const n = sessions.length;
    const themeCounts: Record<string, number> = {};
    for (const t of sessions.flatMap((s) => s.themes)) themeCounts[t] = (themeCounts[t] ?? 0) + 1;
    return {
      totalSessions: n,
      totalMessages: sessions.reduce((sum, s) => sum + s._count.messages, 0),
      totalParticipants: new Set(sessions.map((s) => s.participantEmail).filter(Boolean)).size,
      avgDurationSeconds: n ? Math.round(sessions.reduce((sum, s) => sum + (s.totalDurationSeconds ?? 0), 0) / n) : 0,
      topThemes: Object.entries(themeCounts).sort(([, a], [, b]) => b - a).slice(0, 10),
    };
  }

  /* ── Dashboard ──────────────────────────────────────────── */

  async dashboardStats(userId: string) {
    const employerId = await this.employerIdFor(userId);
    const [interviews, questions, sessions] = await Promise.all([
      this.prisma.aiInterview.findMany({ where: { employerId }, select: { id: true, createdAt: true } }),
      this.prisma.aiInterviewQuestion.findMany({ where: { interview: { employerId } }, select: { type: true, createdAt: true } }),
      this.prisma.aiInterviewSession.findMany({
        where: { interview: { employerId } },
        select: {
          id: true, interviewId: true, status: true, totalDurationSeconds: true, themes: true, createdAt: true,
          participantName: true, participantEmail: true, insights: true, _count: { select: { messages: true } },
        },
      }),
    ]);

    const totalSessions = sessions.length;
    const totalMessages = sessions.reduce((s, x) => s + x._count.messages, 0);
    const totalDuration = sessions.reduce((s, x) => s + (x.totalDurationSeconds ?? 0), 0);

    const daily: Record<string, { sessions: number; sessionMinutes: number; messages: number; interviews: number; questions: number }> = {};
    const start = new Date();
    start.setDate(start.getDate() - 29);
    for (let d = new Date(start); d <= new Date(); d.setDate(d.getDate() + 1)) {
      daily[dayKey(d)] = { sessions: 0, sessionMinutes: 0, messages: 0, interviews: 0, questions: 0 };
    }
    for (const s of sessions) {
      const day = daily[dayKey(s.createdAt)];
      if (!day) continue;
      day.sessions++;
      day.sessionMinutes += Math.round((s.totalDurationSeconds ?? 0) / 60);
      day.messages += s._count.messages;
    }
    for (const i of interviews) if (daily[dayKey(i.createdAt)]) daily[dayKey(i.createdAt)].interviews++;
    for (const q of questions) if (daily[dayKey(q.createdAt)]) daily[dayKey(q.createdAt)].questions++;

    const questionTypeBreakdown = { OPEN_ENDED: 0, SINGLE_CHOICE: 0, MULTIPLE_CHOICE: 0, CODING: 0, WHITEBOARD: 0, RESEARCH: 0 };
    for (const q of questions) questionTypeBreakdown[q.type]++;

    const statusBreakdown = { COMPLETED: 0, IN_PROGRESS: 0, NOT_STARTED: 0 };
    for (const s of sessions) {
      if (s.status === 'COMPLETED') statusBreakdown.COMPLETED++;
      else if (s.status === 'IN_PROGRESS') statusBreakdown.IN_PROGRESS++;
      else statusBreakdown.NOT_STARTED++;
    }

    const themeCounts: Record<string, number> = {};
    for (const t of sessions.flatMap((s) => s.themes)) if (t) themeCounts[t] = (themeCounts[t] ?? 0) + 1;

    return {
      totalInterviews: interviews.length,
      totalSessions,
      totalQuestions: questions.length,
      totalDuration,
      totalMessages,
      completionRate: totalSessions ? Math.round((statusBreakdown.COMPLETED / totalSessions) * 100) : 0,
      avgSessionDuration: totalSessions ? Math.round(totalDuration / totalSessions) : 0,
      avgMessagesPerSession: totalSessions ? Math.round((totalMessages / totalSessions) * 10) / 10 : 0,
      daily: Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v })),
      questionTypeBreakdown,
      statusBreakdown,
      topThemes: Object.entries(themeCounts).sort(([, a], [, b]) => b - a).slice(0, 8).map(([theme, count]) => ({ theme, count })),
      recentSessions: sessions
        .filter((s) => s.status === 'COMPLETED')
        .sort((a, b) => +b.createdAt - +a.createdAt)
        .slice(0, 5)
        .map((s) => ({
          id: s.id,
          interviewId: s.interviewId,
          name: s.participantName || s.participantEmail || 'Anonymous',
          status: s.status,
          duration: s.totalDurationSeconds ?? 0,
          messages: s._count.messages,
          date: s.createdAt,
          score: getSessionOverallScore(s.insights as any),
        })),
    };
  }
}
