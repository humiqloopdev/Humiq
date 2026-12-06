import { Global, Module } from '@nestjs/common';
import { LlmKeyService, LlmUsageService } from './llm.service';

// Global so the admin screens and every Gemini call path share one key cache and one usage recorder.
@Global()
@Module({ providers: [LlmKeyService, LlmUsageService], exports: [LlmKeyService, LlmUsageService] })
export class LlmModule {}
