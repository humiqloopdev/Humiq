import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { UpdateEmployerKycDto } from './dto/update-employer-kyc.dto';
import { UpsertInterviewConfigDto } from './dto/upsert-interview-config.dto';
import { UpsertScoringModelDto } from './dto/upsert-scoring-model.dto';
import { UpsertLlmSettingDto } from './dto/upsert-llm-setting.dto';
import { UpsertPlatformSettingDto } from './dto/upsert-platform-setting.dto';
import { UpdateUserAccessDto } from './dto/update-user-access.dto';

// Backs the Admin Dashboard sidebar in the flow diagram: Users, Employers,
// Job Listings, Compliance, Interview Config, Scoring Model, LLM Settings,
// Payroll (see PayrollService), and Settings. Super Admin additionally
// manages platform-wide access via updateUserAccess().
@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  private async audit(actorId: string, action: string, targetType?: string, targetId?: string, metadata?: object) {
    await this.prisma.auditLog.create({ data: { actorId, action, targetType, targetId, metadata } });
  }

  private withoutHash<T extends { passwordHash: string }>({ passwordHash: _omit, ...rest }: T) {
    return rest;
  }

  // ---- Users: search/filter candidates, view AI score & status, export ----
  async listUsers(params: { role?: Role; search?: string }) {
    const users = await this.prisma.user.findMany({
      where: {
        ...(params.role ? { role: params.role } : {}),
        ...(params.search
          ? {
              OR: [
                { fullName: { contains: params.search, mode: 'insensitive' } },
                { email: { contains: params.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { candidateProfile: true },
      orderBy: { createdAt: 'desc' },
    });
    return users.map(({ passwordHash: _omit, ...user }) => user);
  }

  // ---- Employers: verify KYC pending -> verified, manage plan & active roles ----
  async listEmployers() {
    const employers = await this.prisma.employerProfile.findMany({ include: { user: true }, orderBy: { createdAt: 'desc' } });
    return employers.map(({ user, ...e }) => ({ ...e, user: this.withoutHash(user) }));
  }

  async updateEmployerKyc(adminId: string, employerId: string, dto: UpdateEmployerKycDto) {
    const updated = await this.prisma.employerProfile.update({
      where: { id: employerId },
      data: { kycStatus: dto.kycStatus },
    });
    await this.audit(adminId, 'employer.kyc.update', 'EmployerProfile', employerId, dto);
    return updated;
  }

  // ---- Job Listings: monitor active/paused postings ----
  async listJobs() {
    return this.prisma.job.findMany({ include: { employer: true }, orderBy: { createdAt: 'desc' } });
  }

  async setJobStatus(adminId: string, jobId: string, status: 'ACTIVE' | 'PAUSED' | 'CLOSED') {
    const job = await this.prisma.job.update({ where: { id: jobId }, data: { status } });
    await this.audit(adminId, 'job.status.update', 'Job', jobId, { status });
    return job;
  }

  // ---- Compliance: review flags & policy checks ----
  async listComplianceFlags() {
    return this.prisma.complianceFlag.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async resolveComplianceFlag(adminId: string, flagId: string, notes?: string) {
    const flag = await this.prisma.complianceFlag.update({
      where: { id: flagId },
      data: { status: 'RESOLVED', notes, resolvedAt: new Date() },
    });
    await this.audit(adminId, 'compliance.flag.resolve', 'ComplianceFlag', flagId);
    return flag;
  }

  // ---- Interview Config: question sets, rubric ----
  async listInterviewConfigs() {
    return this.prisma.interviewConfig.findMany({ orderBy: { updatedAt: 'desc' } });
  }

  async upsertInterviewConfig(adminId: string, id: string | undefined, dto: UpsertInterviewConfigDto) {
    if (dto.isDefault) {
      await this.prisma.interviewConfig.updateMany({ data: { isDefault: false }, where: {} });
    }
    const data = { ...dto, createdBy: adminId } as Prisma.InterviewConfigUncheckedCreateInput;
    const config = id
      ? await this.prisma.interviewConfig.update({ where: { id }, data })
      : await this.prisma.interviewConfig.create({ data });
    await this.audit(adminId, 'interview_config.upsert', 'InterviewConfig', config.id);
    return config;
  }

  // ---- Scoring Model: tune AI match/scoring weights ----
  async listScoringModels() {
    return this.prisma.scoringModel.findMany({ orderBy: { updatedAt: 'desc' } });
  }

  async upsertScoringModel(adminId: string, id: string | undefined, dto: UpsertScoringModelDto) {
    if (dto.isActive) {
      await this.prisma.scoringModel.updateMany({ data: { isActive: false }, where: {} });
    }
    const model = id
      ? await this.prisma.scoringModel.update({ where: { id }, data: dto })
      : await this.prisma.scoringModel.create({ data: dto });
    await this.audit(adminId, 'scoring_model.upsert', 'ScoringModel', model.id);
    return model;
  }

  // ---- LLM Settings: AI provider & prompt config ----
  async listLlmSettings() {
    return this.prisma.llmSetting.findMany({ orderBy: { updatedAt: 'desc' } });
  }

  async upsertLlmSetting(adminId: string, id: string | undefined, dto: UpsertLlmSettingDto) {
    if (dto.isActive) {
      await this.prisma.llmSetting.updateMany({ data: { isActive: false }, where: {} });
    }
    const data = dto as Prisma.LlmSettingUncheckedCreateInput;
    const setting = id
      ? await this.prisma.llmSetting.update({ where: { id }, data })
      : await this.prisma.llmSetting.create({ data });
    await this.audit(adminId, 'llm_setting.upsert', 'LlmSetting', setting.id, { provider: dto.provider });
    return setting;
  }

  // ---- Settings: generic platform configuration (feature flags, thresholds, etc) ----
  async listPlatformSettings() {
    return this.prisma.platformSetting.findMany();
  }

  async upsertPlatformSetting(adminId: string, dto: UpsertPlatformSettingDto) {
    const setting = await this.prisma.platformSetting.upsert({
      where: { key: dto.key },
      update: { value: dto.value as any },
      create: { key: dto.key, value: dto.value as any },
    });
    await this.audit(adminId, 'platform_setting.upsert', 'PlatformSetting', setting.id, { key: dto.key });
    return setting;
  }

  // ---- Super Admin: manage all access ----
  async updateUserAccess(actor: { id: string; role: Role }, userId: string, dto: UpdateUserAccessDto) {
    if (actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only Super Admin can manage user access');
    }
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { ...dto },
    });
    await this.audit(actor.id, 'user.access.update', 'User', userId, dto as object);
    return updated;
  }

  async auditLog(limit = 100) {
    const logs = await this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: limit, include: { actor: true } });
    return logs.map(({ actor, ...l }) => ({ ...l, actor: actor ? this.withoutHash(actor) : null }));
  }
}
