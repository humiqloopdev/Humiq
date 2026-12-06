import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { AdminService } from './admin.service';
import { PayrollService } from '../payroll/payroll.service';
import { UpdateEmployerKycDto } from './dto/update-employer-kyc.dto';
import { UpsertInterviewConfigDto } from './dto/upsert-interview-config.dto';
import { UpsertScoringModelDto } from './dto/upsert-scoring-model.dto';
import { UpsertLlmSettingDto } from './dto/upsert-llm-setting.dto';
import { SetLlmApiKeyDto } from './dto/set-llm-api-key.dto';
import { LlmKeyService, LlmUsageService } from '../llm/llm.service';
import { UpsertPlatformSettingDto } from './dto/upsert-platform-setting.dto';
import { UpdateUserAccessDto } from './dto/update-user-access.dto';
import { ResolveDisputeDto } from '../payroll/dto/resolve-dispute.dto';

@Roles(Role.ADMIN, Role.SUPER_ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    private adminService: AdminService,
    private payrollService: PayrollService,
    private llmKeys: LlmKeyService,
    private llmUsage: LlmUsageService,
  ) {}

  // Users
  @Get('users')
  listUsers(@Query('role') role?: Role, @Query('search') search?: string) {
    return this.adminService.listUsers({ role, search });
  }

  // Employers
  @Get('employers')
  listEmployers() {
    return this.adminService.listEmployers();
  }

  @Patch('employers/:id/kyc')
  updateEmployerKyc(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateEmployerKycDto,
  ) {
    return this.adminService.updateEmployerKyc(user.id, id, dto);
  }

  // Job Listings
  @Get('jobs')
  listJobs() {
    return this.adminService.listJobs();
  }

  @Patch('jobs/:id/status')
  setJobStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body('status') status: 'ACTIVE' | 'PAUSED' | 'CLOSED',
  ) {
    return this.adminService.setJobStatus(user.id, id, status);
  }

  // Compliance
  @Get('compliance')
  listCompliance() {
    return this.adminService.listComplianceFlags();
  }

  @Patch('compliance/:id/resolve')
  resolveCompliance(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body('notes') notes?: string) {
    return this.adminService.resolveComplianceFlag(user.id, id, notes);
  }

  // Interview Config
  @Get('interview-config')
  listInterviewConfigs() {
    return this.adminService.listInterviewConfigs();
  }

  @Post('interview-config')
  createInterviewConfig(@CurrentUser() user: AuthUser, @Body() dto: UpsertInterviewConfigDto) {
    return this.adminService.upsertInterviewConfig(user.id, undefined, dto);
  }

  @Patch('interview-config/:id')
  updateInterviewConfig(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpsertInterviewConfigDto,
  ) {
    return this.adminService.upsertInterviewConfig(user.id, id, dto);
  }

  // Scoring Model
  @Get('scoring-model')
  listScoringModels() {
    return this.adminService.listScoringModels();
  }

  @Post('scoring-model')
  createScoringModel(@CurrentUser() user: AuthUser, @Body() dto: UpsertScoringModelDto) {
    return this.adminService.upsertScoringModel(user.id, undefined, dto);
  }

  @Patch('scoring-model/:id')
  updateScoringModel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpsertScoringModelDto) {
    return this.adminService.upsertScoringModel(user.id, id, dto);
  }

  // LLM Settings (AI module integration - provider/endpoint/model/prompt)
  // Gemini API key (never returned, only its status and last four characters) and per-employer usage.
  @Get('llm-settings/api-key')
  llmApiKeyStatus() {
    return this.llmKeys.status();
  }

  @Put('llm-settings/api-key')
  saveLlmApiKey(@CurrentUser() user: AuthUser, @Body() dto: SetLlmApiKeyDto) {
    return this.llmKeys.save(user.id, dto.apiKey);
  }

  @Delete('llm-settings/api-key')
  clearLlmApiKey(@CurrentUser() user: AuthUser) {
    return this.llmKeys.clear(user.id);
  }

  @Get('llm-settings/token-usage')
  llmTokenUsage(@Query('month') month?: string) {
    return this.llmUsage.report(month);
  }

  @Get('llm-settings')
  listLlmSettings() {
    return this.adminService.listLlmSettings();
  }

  @Post('llm-settings')
  createLlmSetting(@CurrentUser() user: AuthUser, @Body() dto: UpsertLlmSettingDto) {
    return this.adminService.upsertLlmSetting(user.id, undefined, dto);
  }

  @Patch('llm-settings/:id')
  updateLlmSetting(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpsertLlmSettingDto) {
    return this.adminService.upsertLlmSetting(user.id, id, dto);
  }

  // Payroll oversight
  @Get('payroll')
  payrollOverview() {
    return this.payrollService.allEntries();
  }

  @Post('payroll/run')
  runPayrollBatch() {
    return this.payrollService.runPlatformPayrollBatch();
  }

  @Get('billing/disputes')
  listDisputes() {
    return this.payrollService.listDisputes();
  }

  @Patch('billing/disputes/:id/resolve')
  resolveDispute(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ResolveDisputeDto) {
    return this.payrollService.resolveDispute(user.id, id, dto);
  }

  // Settings
  @Get('settings')
  listSettings() {
    return this.adminService.listPlatformSettings();
  }

  @Post('settings')
  upsertSetting(@CurrentUser() user: AuthUser, @Body() dto: UpsertPlatformSettingDto) {
    return this.adminService.upsertPlatformSetting(user.id, dto);
  }

  // Super Admin: manage all access
  @Roles(Role.SUPER_ADMIN)
  @Patch('users/:id/access')
  updateUserAccess(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserAccessDto) {
    return this.adminService.updateUserAccess(user as any, id, dto);
  }

  @Roles(Role.SUPER_ADMIN)
  @Get('audit-log')
  auditLog() {
    return this.adminService.auditLog();
  }
}
