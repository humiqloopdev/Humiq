import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  buildBenchmark, buildSectionBenchmark, criteriaFromInsights, MIN_COMPANY_SAMPLE, MIN_PLATFORM_SAMPLE, sectionScoresFrom, type PeerScore, type SectionPeer,
} from './lib/benchmark';

/** How many recent finished sessions are compared against. Keeps the query bounded as the platform grows. */
const PEER_LIMIT = 3000;

@Injectable()
export class BenchmarkService {
  constructor(private prisma: PrismaService) {}

  /** Benchmark for one session of the signed-in employer. Only aggregated averages leave the server, never another person's scores. */
  async forSession(userId: string, sessionId: string) {
    const profile = await this.prisma.employerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Employer profile not found');
    const session = await this.prisma.aiInterviewSession.findFirst({
      where: { id: sessionId, interview: { employerId: profile.id } },
      select: { id: true, insights: true, interview: { select: { promptEngineeringEnabled: true, questions: { select: { order: true, text: true, section: true } } } } },
    });
    if (!session) throw new NotFoundException('Session not found');

    const peers = await this.prisma.aiInterviewSession.findMany({
      where: { id: { not: sessionId }, status: 'COMPLETED', insights: { not: null as any } },
      orderBy: { completedAt: 'desc' },
      take: PEER_LIMIT,
      select: { insights: true, interview: { select: { employerId: true, questions: { select: { order: true, text: true, section: true } } } } },
    });

    const criteriaPeers: PeerScore[] = [];
    const sectionPeers: SectionPeer[] = [];
    for (const p of peers) {
      const employerId = p.interview.employerId;
      for (const c of criteriaFromInsights(p.insights)) criteriaPeers.push({ employerId, name: c.name, score: c.score });
      sectionPeers.push({ employerId, scores: sectionScoresFrom(p.interview.questions, p.insights) });
    }

    const mine = sectionScoresFrom(session.interview.questions, session.insights);
    const hasPe = session.interview.promptEngineeringEnabled || session.interview.questions.some((q) => q.section === 'PROMPT_ENGINEERING');
    const core = buildBenchmark({ employerId: profile.id, candidate: criteriaFromInsights(session.insights), peers: criteriaPeers });

    return {
      hasReport: !!session.insights,
      thresholds: { company: MIN_COMPANY_SAMPLE, platform: MIN_PLATFORM_SAMPLE },
      core: { ...core, overall: buildSectionBenchmark('CORE', profile.id, mine.CORE, sectionPeers) },
      promptEngineering: hasPe ? buildSectionBenchmark('PROMPT_ENGINEERING', profile.id, mine.PROMPT_ENGINEERING, sectionPeers) : null,
    };
  }
}
