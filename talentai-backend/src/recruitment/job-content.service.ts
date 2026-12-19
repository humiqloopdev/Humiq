import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { assertLlmConfigured, getProvider, GENERATOR_MODEL } from '../ai-interviews/lib/ai/registry';
import { withLlmContext } from '../ai-interviews/lib/ai/runtime';
import { extractJson } from '../ai-interviews/lib/ai/extract-json';
import { friendlyAiError } from '../ai-interviews/lib/ai/friendly-error';
import { EmployerJobsService } from './employer-jobs.service';
import { buildContentPrompt, parseContentInput, parseContentReply, templateContent, type JobContent } from './job-content';

export type ContentResult = JobContent & { source: 'ai' | 'template'; notice?: string };

/** Drafts the job description, responsibilities and qualifications with Gemini (same key and provider as the interview generator). */
@Injectable()
export class JobContentService {
  private readonly logger = new Logger(JobContentService.name);

  constructor(private jobs: EmployerJobsService) {}

  async generate(userId: string, body: Record<string, any>): Promise<ContentResult> {
    const employer = await this.jobs.employerFor(userId);
    const parsed = parseContentInput(body);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const input = parsed.value;

    try {
      assertLlmConfigured();
      const provider = getProvider(GENERATOR_MODEL);
      const { system, user } = buildContentPrompt(input);
      const res = await withLlmContext({ employerId: employer.id, purpose: 'job_content' }, () =>
        provider.generateResponse({ messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.6, maxTokens: 2048, model: GENERATOR_MODEL }),
      );
      const content = parseContentReply(extractJson<Record<string, any>>(res.content));
      if (!content) throw new Error('The AI reply was not usable');
      return { ...content, source: 'ai' };
    } catch (e) {
      // Never leave the employer with an empty form: return a plain draft built from their inputs, clearly labelled as not AI-written.
      const noKey = (e as Error).message?.startsWith('No Gemini API key');
      const reason = noKey ? 'the Gemini API key is not set up yet' : friendlyAiError(e).replace(/\.+$/, '');
      this.logger.warn(`Job content fell back to the template: ${reason}`);
      return { ...templateContent(input), source: 'template', notice: reason };
    }
  }
}
