import { BadRequestException, Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { PrismaService } from '../common/prisma/prisma.service';
import { setApiKeyResolver, setUsageSink, type LlmUsageRecord } from '../ai-interviews/lib/ai/runtime';
import { decryptSecret, encryptSecret, last4, looksLikeGeminiKey } from './secret-box';
import { buildUsageReport, DEFAULT_MONTHLY_BUDGET, monthRange } from './usage-report';

const ROW_ID = 'gemini';
/** Other server instances pick up a key saved elsewhere within this long. */
const REFRESH_MS = 60_000;

/** The Gemini key an admin saved (encrypted in the database), falling back to GEMINI_API_KEY from the environment. */
@Injectable()
export class LlmKeyService implements OnModuleInit {
  private readonly log = new Logger(LlmKeyService.name);
  private cached: string | undefined;
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService, private config: ConfigService) {}

  async onModuleInit() {
    setApiKeyResolver(() => this.cached);
    await this.reload();
    this.timer = setInterval(() => void this.reload(), REFRESH_MS);
    this.timer.unref();
  }

  private secret(): string {
    const s = this.config.get<string>('auth.secret') || process.env.AUTH_SECRET;
    if (!s) throw new ServiceUnavailableException('AUTH_SECRET is not set on the server, so a key cannot be stored securely.');
    return s;
  }

  /** Loads the saved key into memory. A key that cannot be decrypted is ignored (the environment key is used instead). */
  async reload() {
    try {
      const row = await this.prisma.llmApiKey.findUnique({ where: { id: ROW_ID } });
      if (!row) { this.cached = undefined; return; }
      const key = decryptSecret(row.encrypted, this.secret());
      if (!key) this.log.warn('The saved Gemini key could not be decrypted (AUTH_SECRET changed?). Falling back to GEMINI_API_KEY.');
      this.cached = key ?? undefined;
    } catch (e) {
      this.log.warn(`Could not load the saved Gemini key: ${(e as Error).message}`);
    }
  }

  async status() {
    const row = await this.prisma.llmApiKey.findUnique({ where: { id: ROW_ID }, select: { last4: true, updatedAt: true, updatedBy: true } });
    const envKey = process.env.GEMINI_API_KEY?.trim();
    if (row && this.cached) return { configured: true, source: 'database' as const, last4: row.last4, updatedAt: row.updatedAt.toISOString() };
    if (envKey) return { configured: true, source: 'environment' as const, last4: last4(envKey), updatedAt: null };
    return { configured: false, source: 'none' as const, last4: null, updatedAt: null };
  }

  /** Asks Gemini to list models: it needs a valid key but uses no tokens. */
  async verify(key: string) {
    try {
      const pager = await new GoogleGenAI({ apiKey: key }).models.list({ config: { pageSize: 1 } });
      void pager.page;
    } catch (e) {
      const err = e as { status?: number; message?: string };
      const invalid = err.status === 400 || err.status === 401 || err.status === 403 || /api key/i.test(err.message ?? '');
      throw new BadRequestException(invalid
        ? 'Gemini rejected this API key. Check that you copied the whole key and that the Gemini API is enabled for it.'
        : 'Could not reach Gemini to check this key. Check the server\'s internet connection and try again.');
    }
  }

  async save(adminId: string, raw: string) {
    const key = (raw ?? '').trim();
    if (!looksLikeGeminiKey(key)) throw new BadRequestException('That does not look like a Gemini API key. Paste only the key, with no spaces or quotes.');
    await this.verify(key);
    const encrypted = encryptSecret(key, this.secret());
    await this.prisma.llmApiKey.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, encrypted, last4: last4(key), updatedBy: adminId },
      update: { encrypted, last4: last4(key), updatedBy: adminId },
    });
    this.cached = key; // takes effect for the next request on this server
    await this.prisma.auditLog.create({ data: { actorId: adminId, action: 'llm_api_key.save', targetType: 'LlmApiKey', targetId: ROW_ID, metadata: { last4: last4(key) } } });
    return this.status();
  }

  /** Removes the saved key so the server falls back to GEMINI_API_KEY from its environment. */
  async clear(adminId: string) {
    await this.prisma.llmApiKey.deleteMany({ where: { id: ROW_ID } });
    this.cached = undefined;
    await this.prisma.auditLog.create({ data: { actorId: adminId, action: 'llm_api_key.clear', targetType: 'LlmApiKey', targetId: ROW_ID } });
    return this.status();
  }
}

@Injectable()
export class LlmUsageService implements OnModuleInit {
  private readonly log = new Logger(LlmUsageService.name);

  constructor(private prisma: PrismaService, private keys: LlmKeyService) {}

  onModuleInit() {
    setUsageSink((r) => void this.record(r));
  }

  /** Fire and forget: tracking usage must never slow down or break an interview. */
  async record(r: LlmUsageRecord) {
    try {
      await this.prisma.llmUsage.create({
        data: {
          employerId: r.employerId ?? null, sessionId: r.sessionId ?? null, purpose: r.purpose ?? 'other', model: r.model,
          promptTokens: r.promptTokens, completionTokens: r.completionTokens, totalTokens: r.totalTokens,
        },
      });
    } catch (e) {
      this.log.warn(`Could not record LLM usage: ${(e as Error).message}`);
    }
  }

  async report(month?: string) {
    const ref = month && /^\d{4}-\d{2}$/.test(month) ? new Date(`${month}-01T00:00:00Z`) : new Date();
    const { start, end } = monthRange(Number.isNaN(+ref) ? new Date() : ref);
    const rows = await this.prisma.llmUsage.findMany({
      where: { createdAt: { gte: start, lt: end } },
      select: { employerId: true, purpose: true, model: true, totalTokens: true, promptTokens: true, completionTokens: true, createdAt: true },
      take: 200_000,
    });
    const ids = [...new Set(rows.map((r) => r.employerId).filter((x): x is string => !!x))];
    const profiles = ids.length
      ? await this.prisma.employerProfile.findMany({ where: { id: { in: ids } }, select: { id: true, companyName: true, user: { select: { email: true } } } })
      : [];
    const setting = await this.prisma.llmSetting.findFirst({ where: { isActive: true }, select: { config: true } });
    const configured = Number((setting?.config as Record<string, unknown> | null)?.monthlyTokenBudget);
    const budget = Number.isFinite(configured) && configured >= 0 && setting ? configured : DEFAULT_MONTHLY_BUDGET;

    const key = await this.keys.status();
    return {
      month: start.toISOString().slice(0, 7),
      apiKey: key,
      apiKeyConfigured: key.configured,
      ...buildUsageReport(rows, profiles.map((p) => ({ id: p.id, companyName: p.companyName, email: p.user?.email ?? null })), budget),
    };
  }
}
