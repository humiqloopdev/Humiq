import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { EmployerJobsService } from './employer-jobs.service';
import { buildFunnel, dailySeries, lastDays, pctOf, scoreDistribution } from './recruitment.util';
import { average, scorecardOf } from './shape';

const SHORTLISTED = ['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED', 'HIRED'];

/** Recruitment analytics for one job, or for all of the employer's jobs when no job is given. */
@Injectable()
export class AnalyticsService {
  constructor(
    private prisma: PrismaService,
    private jobs: EmployerJobsService,
  ) {}

  async forEmployer(userId: string, opts: { jobId?: string; days?: string }) {
    const employer = await this.jobs.employerFor(userId);
    const days = Math.min(180, Math.max(7, parseInt(opts.days ?? '30', 10) || 30));
    if (opts.jobId) await this.jobs.ownedJob(userId, opts.jobId);

    const jobs = await this.prisma.job.findMany({
      where: { employerId: employer.id, ...(opts.jobId ? { id: opts.jobId } : {}) },
      select: { id: true, title: true, jobCode: true, status: true },
    });
    const jobIds = jobs.map((j) => j.id);
    const since = new Date(Date.now() - days * 86_400_000);

    const [impressionRows, apps, totalViews, uniqueVisitors] = await Promise.all([
      this.prisma.jobImpression.findMany({ where: { jobId: { in: jobIds }, createdAt: { gte: since } }, select: { createdAt: true, isUnique: true } }),
      this.prisma.application.findMany({
        where: { jobId: { in: jobIds } },
        select: {
          id: true, jobId: true, candidateId: true, status: true, appliedAt: true, fullName: true,
          aiSession: { select: { status: true, scorecard: true } },
        },
      }),
      this.prisma.jobImpression.count({ where: { jobId: { in: jobIds } } }),
      this.prisma.jobImpression.count({ where: { jobId: { in: jobIds }, isUnique: true } }),
    ]);

    const withSession = apps.filter((a) => a.aiSession);
    const completed = withSession.filter((a) => a.aiSession!.status === 'COMPLETED');
    const notStarted = apps.filter((a) => !a.aiSession && !['REJECTED', 'WITHDRAWN'].includes(a.status));
    const shortlisted = apps.filter((a) => SHORTLISTED.includes(a.status));
    const scores = completed.map((a) => scorecardOf(a.aiSession)?.scores?.overall).filter((v): v is number => typeof v === 'number');

    const impressionsDaily = dailySeries(impressionRows.map((r) => r.createdAt), days);
    const uniqueDaily = dailySeries(impressionRows.filter((r) => r.isUnique).map((r) => r.createdAt), days);
    const applicationsDaily = dailySeries(apps.filter((a) => a.appliedAt >= since).map((a) => a.appliedAt), days);

    const performance = completed
      .map((a) => ({ name: a.fullName ?? 'Candidate', card: scorecardOf(a.aiSession) }))
      .filter((x) => x.card?.scores?.overall != null)
      .sort((a, b) => (b.card!.scores.overall ?? 0) - (a.card!.scores.overall ?? 0))
      .slice(0, 8)
      .map((x) => ({ name: x.name, ...x.card!.scores }));

    const funnel = buildFunnel({ impressions: totalViews, applications: apps.length, started: withSession.length, completed: completed.length, shortlisted: shortlisted.length });

    return {
      scope: opts.jobId ? { jobId: opts.jobId, title: jobs[0]?.title ?? '' } : { jobId: null, title: 'All jobs' },
      days,
      kpis: {
        totalImpressions: totalViews,
        uniqueVisitors,
        totalApplications: apps.length,
        candidatesApplied: new Set(apps.map((a) => a.candidateId)).size,
        interviewsScheduled: notStarted.length,
        interviewsStarted: withSession.length,
        interviewsCompleted: completed.length,
        avgScore: average(scores),
        shortlisted: shortlisted.length,
        completionRate: pctOf(completed.length, withSession.length),
      },
      impressions: {
        total: totalViews,
        unique: uniqueVisitors,
        daily: impressionsDaily,
        uniqueDaily,
        last7: lastDays(impressionsDaily, 7),
        last30: lastDays(impressionsDaily, 30),
        note: 'Total views count each visit once per 30 minutes per visitor; unique visitors are distinct browsers. Bots and refreshes are excluded.',
      },
      applicationsDaily,
      funnel,
      completion: { started: withSession.length, completed: completed.length, rate: pctOf(completed.length, withSession.length) },
      scoreDistribution: scoreDistribution(scores),
      performance,
      perJob: opts.jobId ? [] : await this.perJob(jobs, apps),
    };
  }

  private async perJob(jobs: { id: string; title: string; jobCode: string | null; status: string }[], apps: { jobId: string; aiSession: { status: string; scorecard: unknown } | null }[]) {
    const metrics = await this.jobs.metricsFor(jobs.map((j) => j.id));
    return jobs.map((j) => ({ id: j.id, title: j.title, jobCode: j.jobCode, status: j.status, ...metrics.get(j.id)!, applications: apps.filter((a) => a.jobId === j.id).length }));
  }
}
