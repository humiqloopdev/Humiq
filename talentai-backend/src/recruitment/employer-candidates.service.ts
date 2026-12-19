import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationStatus, Prisma } from '@prisma/client';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ScorecardService } from '../ai-interviews/scorecard.service';
import { matchesTab, parseTab, tabCounts } from './recruitment.util';
import { interviewState } from '../ai-interviews/lib/scorecard';
import { EmployerJobsService } from './employer-jobs.service';
import { scorecardOf, sessionSummary } from './shape';

export interface CandidateListQuery {
  tab?: string;
  search?: string;
  status?: string;
  recommendation?: string;
  minScore?: string;
  sort?: string;
  dir?: string;
  page?: string;
  pageSize?: string;
}

const DECISIONS: ApplicationStatus[] = ['SHORTLISTED', 'REJECTED', 'IN_REVIEW'];

const APP_INCLUDE = {
  candidate: { include: { user: { select: { fullName: true, email: true } } } },
  aiSession: { select: { id: true, status: true, lastActivityAt: true, startedAt: true, completedAt: true, totalDurationSeconds: true, scorecard: true, summary: true } },
} satisfies Prisma.ApplicationInclude;

type AppRow = Prisma.ApplicationGetPayload<{ include: typeof APP_INCLUDE }>;

function shapeRow(a: AppRow) {
  const card = scorecardOf(a.aiSession);
  return {
    id: a.id,
    candidateId: a.candidateId,
    name: a.fullName ?? a.candidate.user.fullName,
    email: a.email ?? a.candidate.user.email,
    phone: a.phone,
    appliedAt: a.appliedAt,
    experience: a.totalExperience,
    skills: a.skills,
    currentCompany: a.currentCompany,
    currentDesignation: a.currentDesignation,
    status: a.status,
    matchScore: a.aiMatchScore,
    interview: { ...sessionSummary(a.aiSession), sessionId: a.aiSession?.id ?? null },
    overallScore: card?.scores?.overall ?? null,
    recommendation: card?.recommendation ?? null,
    hasScorecard: !!card,
    hasResume: !!a.resumeUrl,
  };
}

/** Employer side: the candidate management screen for one job, the scorecards, and shortlist / reject decisions. */
@Injectable()
export class EmployerCandidatesService {
  constructor(
    private prisma: PrismaService,
    private jobs: EmployerJobsService,
    private notifications: NotificationsService,
    private scorecards: ScorecardService,
  ) {}

  private async ownedApplication(userId: string, applicationId: string) {
    const employer = await this.jobs.employerFor(userId);
    const app = await this.prisma.application.findFirst({
      where: { id: applicationId, job: { employerId: employer.id } },
      include: { ...APP_INCLUDE, job: { select: { id: true, title: true, jobCode: true } } },
    });
    if (!app) throw new NotFoundException('Application not found');
    return app;
  }

  async list(userId: string, jobId: string, q: CandidateListQuery) {
    await this.jobs.ownedJob(userId, jobId);
    const apps = await this.prisma.application.findMany({ where: { jobId }, include: APP_INCLUDE, orderBy: { appliedAt: 'desc' }, take: 2000 });
    const all = apps.map(shapeRow);

    const counts = tabCounts(all.map((r) => ({ status: r.status, interview: r.interview.state })));
    const tab = parseTab(q.tab);
    const s = q.search?.trim().toLowerCase();
    const minScore = q.minScore ? Number(q.minScore) : null;

    let rows = all.filter((r) => {
      if (!matchesTab(tab, { status: r.status, interview: r.interview.state })) return false;
      if (q.status && r.status !== q.status) return false;
      if (q.recommendation && r.recommendation !== q.recommendation) return false;
      if (minScore != null && Number.isFinite(minScore) && (r.overallScore ?? -1) < minScore) return false;
      if (s && !`${r.name} ${r.email} ${r.skills.join(' ')} ${r.currentDesignation ?? ''}`.toLowerCase().includes(s)) return false;
      return true;
    });

    const dir = q.dir === 'asc' ? 1 : -1;
    const val = (r: (typeof rows)[number]): number | string => {
      switch (q.sort) {
        case 'name': return r.name.toLowerCase();
        case 'score': return r.overallScore ?? -1;
        case 'experience': return r.experience ?? -1;
        default: return +r.appliedAt;
      }
    };
    rows = rows.sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : 0));

    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(q.pageSize ?? '10', 10) || 10));
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, tabCounts: counts };
  }

  /** Full candidate view for the profile drawer: what they submitted, their history and the AI scorecard. */
  async detail(userId: string, applicationId: string) {
    const a = await this.ownedApplication(userId, applicationId);
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { id: a.candidateId },
      select: { primaryRole: true, experienceLevel: true, skillTags: true, githubUrl: true, linkedinUrl: true, portfolioUrl: true, certifications: true },
    });
    return {
      ...shapeRow(a),
      job: a.job,
      coverNote: a.coverNote,
      history: a.statusHistory,
      profile,
      scorecard: scorecardOf(a.aiSession),
      reportSummary: a.aiSession?.summary ?? null,
    };
  }

  async decide(userId: string, applicationId: string, decision: string, note?: string) {
    const a = await this.ownedApplication(userId, applicationId);
    if (!DECISIONS.includes(decision as ApplicationStatus)) throw new BadRequestException('Decision must be SHORTLISTED, REJECTED or IN_REVIEW');
    if (a.status === 'HIRED') throw new BadRequestException('This candidate has been hired and can no longer be moved in the pipeline.');
    if (a.status === 'WITHDRAWN') throw new ConflictException('The candidate withdrew this application.');
    if (a.status === decision) return { id: a.id, status: a.status };

    const history = Array.isArray(a.statusHistory) ? (a.statusHistory as Prisma.JsonArray) : [];
    const entry = { status: decision, at: new Date().toISOString(), by: 'employer', ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {}) };
    const updated = await this.prisma.application.update({ where: { id: a.id }, data: { status: decision as ApplicationStatus, statusHistory: [...history, entry] as Prisma.InputJsonValue } });

    const candidateUserId = a.candidate.userId;
    const label = decision === 'SHORTLISTED' ? 'shortlisted' : decision === 'REJECTED' ? 'not moving forward' : 'under review';
    await Promise.all([
      this.notifications.notify({
        userId: candidateUserId, type: 'APPLICATION_STATUS', email: true,
        title: `Your application for ${a.job.title} was updated`,
        body: `Status: ${label}.`,
        link: '/candidate/recruitment/applications',
      }),
      decision === 'SHORTLISTED'
        ? this.notifications.notify({ userId, type: 'CANDIDATE_SHORTLISTED', title: 'Candidate shortlisted', body: `${a.fullName ?? a.candidate.user.fullName} · ${a.job.title}`, link: `/employer/recruitment/jobs/${a.job.id}` })
        : Promise.resolve(),
    ]);
    return { id: updated.id, status: updated.status };
  }

  /** Nudges a candidate who has not finished the AI interview. */
  async remind(userId: string, applicationId: string) {
    const a = await this.ownedApplication(userId, applicationId);
    const state = interviewState(a.aiSession);
    if (state === 'COMPLETED') throw new BadRequestException('The candidate has already completed the interview.');
    if (['REJECTED', 'WITHDRAWN', 'HIRED'].includes(a.status)) throw new BadRequestException('This application is closed.');
    await this.notifications.notify({
      userId: a.candidate.userId, type: 'INTERVIEW_REMINDER', email: true,
      title: `Reminder: complete your AI interview for ${a.job.title}`,
      body: 'Your application is waiting for the AI interview. It only takes a few minutes.',
      link: '/candidate/recruitment/applications',
    });
    return { success: true };
  }

  /** Absolute path of the stored resume, after checking the application belongs to this employer. */
  async resumePath(userId: string, applicationId: string) {
    const a = await this.ownedApplication(userId, applicationId);
    if (!a.resumeUrl) throw new NotFoundException('No resume on file');
    const path = resolve(a.resumeUrl);
    if (!existsSync(path)) throw new NotFoundException('The resume file is no longer available');
    return { path, filename: `${(a.fullName ?? 'candidate').replace(/[^\w.-]+/g, '_')}-resume${path.slice(path.lastIndexOf('.'))}` };
  }

  /* ── Scorecards ─────────────────────────────────────────── */

  /** Scorecard for one interview session (the employer must own the job). */
  async scorecard(userId: string, sessionId: string) {
    const employer = await this.jobs.employerFor(userId);
    const a = await this.prisma.application.findFirst({
      where: { aiSessionId: sessionId, job: { employerId: employer.id } },
      include: { ...APP_INCLUDE, job: { select: { id: true, title: true, jobCode: true } } },
    });
    if (!a || !a.aiSession) throw new NotFoundException('Scorecard not found');
    return {
      sessionId,
      applicationId: a.id,
      candidate: { name: a.fullName ?? a.candidate.user.fullName, email: a.email ?? a.candidate.user.email },
      job: a.job,
      status: a.status,
      interview: sessionSummary(a.aiSession),
      scorecard: scorecardOf(a.aiSession),
      reportSummary: a.aiSession.summary,
      reviewPath: `/employer/ai/sessions/${sessionId}`,
    };
  }

  async regenerateScorecard(userId: string, sessionId: string) {
    await this.scorecard(userId, sessionId); // ownership check
    return this.scorecards.generate(sessionId);
  }

  /** All AI results across the employer's jobs, for the Scorecards / Results page. */
  async scorecardList(userId: string, q: { jobId?: string; search?: string; recommendation?: string; sort?: string; page?: string; pageSize?: string }) {
    const employer = await this.jobs.employerFor(userId);
    const apps = await this.prisma.application.findMany({
      where: { job: { employerId: employer.id, ...(q.jobId ? { id: q.jobId } : {}) }, aiSessionId: { not: null } },
      include: { ...APP_INCLUDE, job: { select: { id: true, title: true, jobCode: true } } },
      orderBy: { appliedAt: 'desc' },
      take: 2000,
    });
    const s = q.search?.trim().toLowerCase();
    let rows = apps
      .map((a) => ({ ...shapeRow(a), job: a.job }))
      .filter((r) => (!q.recommendation || r.recommendation === q.recommendation) && (!s || `${r.name} ${r.email} ${r.job.title}`.toLowerCase().includes(s)));
    if (q.sort === 'score') rows = rows.sort((a, b) => (b.overallScore ?? -1) - (a.overallScore ?? -1));
    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(q.pageSize ?? '10', 10) || 10));
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize };
  }
}

