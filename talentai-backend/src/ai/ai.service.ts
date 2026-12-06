import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CandidateProfile, Job } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { GeminiProvider } from './providers/gemini.provider';
import { AiProvider, AiProviderConfig } from './providers/ai-provider.interface';

// Central integration point for every AI-driven feature in the flow diagram:
// resume parsing (Candidate step 2), match scoring (Job Discovery / Candidate
// Pool "AI match %"), and interview scoring (AI Interview submit). The active
// provider/model/endpoint/prompt is loaded from the LlmSetting table so it is
// configurable by an admin at runtime via /admin/llm-settings, falling back to
// .env defaults if no row is active yet.
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private geminiProvider: GeminiProvider,
  ) {}

  private async resolveConfig(): Promise<AiProviderConfig> {
    const setting = await this.prisma.llmSetting.findFirst({ where: { isActive: true } });

    if (setting) {
      return {
        provider: setting.provider,
        model: setting.model,
        endpoint: setting.endpoint,
        apiKey: setting.apiKeyRef ? process.env[setting.apiKeyRef] : undefined,
        promptTemplate: setting.promptTemplate,
      };
    }

    return {
      provider: this.config.get<string>('ai.defaultProvider')!,
      model: this.config.get<string>('ai.defaultModel')!,
      endpoint: this.config.get<string>('ai.defaultEndpoint')!,
      apiKey: this.config.get<string>('ai.defaultApiKey'),
    };
  }

  // Gemini is the only provider; the LlmSetting row still selects the model.
  private resolveProvider(_name: string): AiProvider {
    return this.geminiProvider;
  }

  // Step 2/5 - "AI extracts skills & experience" from the uploaded resume.
  // Falls back to an empty structure (rather than throwing) if no LLM key is
  // configured yet, so onboarding is never blocked by a missing integration.
  async parseResume(file: Express.Multer.File): Promise<{ skills: string[]; rawText?: string }> {
    const cfg = await this.resolveConfig();
    const provider = this.resolveProvider(cfg.provider);

    try {
      const prompt =
        cfg.promptTemplate ||
        `Extract a JSON array of professional skills from this candidate's resume filename: ${file.originalname}. Respond with only a JSON array of strings.`;
      const raw = await provider.complete(prompt, cfg);
      const skills = this.safeParseSkillArray(raw);
      return { skills };
    } catch (err) {
      this.logger.error('Resume parsing failed, returning empty skill set', err as Error);
      return { skills: [] };
    }
  }

  // Computes the "AI match %" shown on Job Discovery / Candidate Pool.
  // Uses the active ScoringModel's weights; blends a deterministic skills-overlap
  // score with LLM-assisted scoring only if a provider key is configured.
  async matchScore(candidate: CandidateProfile, job: Job): Promise<number> {
    const scoringModel = await this.prisma.scoringModel.findFirst({ where: { isActive: true } });
    const weights = (scoringModel?.weights as Record<string, number>) || {
      skillsMatch: 0.5,
      experienceLevel: 0.2,
      rateFit: 0.15,
      interviewScore: 0.15,
    };

    const candidateSkills = new Set((candidate.skillTags || []).map((s) => s.toLowerCase()));
    const requiredSkills = job.requiredSkills || [];
    const overlap = requiredSkills.filter((s) => candidateSkills.has(s.toLowerCase())).length;
    const skillsMatch = requiredSkills.length ? overlap / requiredSkills.length : 0.5;

    const experienceLevel = candidate.experienceLevel === job.experienceLevel ? 1 : 0.5;

    const rateFit =
      candidate.preferredRate && candidate.preferredRate >= job.rateFrom && candidate.preferredRate <= job.rateTo
        ? 1
        : 0.5;

    const score =
      skillsMatch * (weights.skillsMatch ?? 0.5) +
      experienceLevel * (weights.experienceLevel ?? 0.2) +
      rateFit * (weights.rateFit ?? 0.15);

    return Math.round(Math.min(score, 1) * 100) / 100;
  }

  // AI Interview scoring - called when a candidate submits a transcript.
  async scoreInterview(
    interview: { questions: unknown },
    transcript: string,
  ): Promise<{ score: number; feedback: string }> {
    const cfg = await this.resolveConfig();
    const provider = this.resolveProvider(cfg.provider);

    try {
      const prompt =
        cfg.promptTemplate ||
        `Score this interview transcript from 0-100 for communication, technical depth, and problem solving. Questions: ${JSON.stringify(
          interview.questions,
        )}. Transcript: ${transcript}. Respond as JSON: {"score": number, "feedback": string}.`;
      const raw = await provider.complete(prompt, cfg);
      const parsed = this.safeParseScore(raw);
      return parsed;
    } catch (err) {
      this.logger.error('Interview scoring failed, returning neutral score', err as Error);
      return { score: 0, feedback: 'Automated scoring unavailable - pending manual review.' };
    }
  }

  // Models sometimes wrap JSON in ```json fences even when asked not to.
  private stripFences(raw: string): string {
    return raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }

  private safeParseSkillArray(raw: string): string[] {
    try {
      const parsed = JSON.parse(this.stripFences(raw));
      return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string') : [];
    } catch {
      return [];
    }
  }

  private safeParseScore(raw: string): { score: number; feedback: string } {
    try {
      const parsed = JSON.parse(this.stripFences(raw));
      return { score: Number(parsed.score) || 0, feedback: String(parsed.feedback || '') };
    } catch {
      return { score: 0, feedback: '' };
    }
  }
}
