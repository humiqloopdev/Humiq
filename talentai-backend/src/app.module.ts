import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { ConfigModule } from './config/config.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { MailModule } from './common/mail/mail.module';
import { AuthGuard } from './common/guards/auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CandidatesModule } from './candidates/candidates.module';
import { EmployersModule } from './employers/employers.module';
import { JobsModule } from './jobs/jobs.module';
import { ApplicationsModule } from './applications/applications.module';
import { InterviewsModule } from './interviews/interviews.module';
import { AiModule } from './ai/ai.module';
import { PayrollModule } from './payroll/payroll.module';
import { AdminModule } from './admin/admin.module';
import { AiInterviewsModule } from './ai-interviews/ai-interviews.module';
import { LlmModule } from './llm/llm.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { ContactModule } from './contact/contact.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    MailModule,
    LlmModule,
    AuthModule,
    UsersModule,
    CandidatesModule,
    EmployersModule,
    JobsModule,
    ApplicationsModule,
    InterviewsModule,
    AiModule,
    PayrollModule,
    AdminModule,
    AiInterviewsModule,
    OnboardingModule,
    NotificationsModule,
    RecruitmentModule,
    ContactModule,
  ],
  providers: [
    // Every route requires a valid Auth.js session unless annotated @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
    // RolesGuard is a no-op unless a controller/handler has @Roles(...).
    { provide: APP_GUARD, useClass: RolesGuard },
    // Every create/update/delete request is written to audit_logs.
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
