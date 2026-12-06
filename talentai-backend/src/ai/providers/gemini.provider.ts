import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { AiProvider, AiProviderConfig } from './ai-provider.interface';
import { currentApiKey, recordUsage } from '../../ai-interviews/lib/ai/runtime';

@Injectable()
export class GeminiProvider implements AiProvider {
  private readonly logger = new Logger(GeminiProvider.name);

  async complete(prompt: string, config: AiProviderConfig): Promise<string> {
    const apiKey = (config.apiKey || currentApiKey() || '').trim();
    if (!apiKey) {
      this.logger.warn('No API key configured for Gemini provider - returning stub response');
      return '';
    }

    try {
      const client = new GoogleGenAI({ apiKey });
      const res = await client.models.generateContent({
        model: config.model || 'gemini-3.1-flash-lite',
        contents: prompt,
        // Callers expect raw JSON (score / skills), so ask Gemini for it directly.
        config: { responseMimeType: 'application/json' },
      });
      const u = res.usageMetadata;
      recordUsage(config.model || 'gemini-3.1-flash-lite', u && { promptTokens: u.promptTokenCount ?? 0, completionTokens: u.candidatesTokenCount ?? 0, totalTokens: u.totalTokenCount ?? 0 }, 'platform_ai');
      return res.text ?? '';
    } catch (err) {
      this.logger.error(`Gemini request failed: ${(err as Error).message}`);
      return '';
    }
  }
}
