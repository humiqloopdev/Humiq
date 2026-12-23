import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { CandidatesService } from './candidates.service';
import { OnboardingStep1Dto } from './dto/onboarding-step1.dto';
import { OnboardingStep2Dto } from './dto/onboarding-step2.dto';
import { OnboardingStep3Dto } from './dto/onboarding-step3.dto';
import { OnboardingStep4Dto } from './dto/onboarding-step4.dto';
import { StartInterviewDto } from './dto/start-interview.dto';

@Roles(Role.CANDIDATE)
@Controller('candidates/me')
export class CandidatesController {
  constructor(private candidatesService: CandidatesService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthUser) {
    return this.candidatesService.getMyProfile(user.id);
  }

  @Patch('onboarding/step1')
  step1(@CurrentUser() user: AuthUser, @Body() dto: OnboardingStep1Dto) {
    return this.candidatesService.saveStep1(user.id, dto);
  }

  @Patch('onboarding/step2')
  step2(@CurrentUser() user: AuthUser, @Body() dto: OnboardingStep2Dto) {
    return this.candidatesService.saveStep2(user.id, dto);
  }

  /** The resume the candidate uploaded, sent inline so the browser can display it. */
  @Get('resume/file')
  async resumeFile(@CurrentUser() user: AuthUser, @Res() res: Response) {
    res.sendFile(await this.candidatesService.resumeFile(user.id));
  }

  @Post('resume')
  @UseInterceptors(
    FileInterceptor('resume', {
      storage: diskStorage({
        destination: process.env.FILE_UPLOAD_DIR || './uploads',
        filename: (_req, file, cb) => cb(null, `${Date.now()}${extname(file.originalname)}`),
      }),
      limits: { fileSize: (parseInt(process.env.RESUME_MAX_SIZE_MB || '5', 10)) * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = ['.pdf', '.doc', '.docx'].includes(extname(file.originalname).toLowerCase());
        cb(null, ok);
      },
    }),
  )
  uploadResume(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.candidatesService.uploadResume(user.id, file);
  }

  @Patch('onboarding/step3')
  step3(@CurrentUser() user: AuthUser, @Body() dto: OnboardingStep3Dto) {
    return this.candidatesService.saveStep3(user.id, dto);
  }

  @Patch('onboarding/step4')
  step4(@CurrentUser() user: AuthUser, @Body() dto: OnboardingStep4Dto) {
    return this.candidatesService.saveStep4(user.id, dto);
  }

  @Post('interviews/start')
  startInterview(@CurrentUser() user: AuthUser, @Body() dto: StartInterviewDto) {
    return this.candidatesService.startInterview(user.id, dto);
  }

  @Get('applications')
  myApplications(@CurrentUser() user: AuthUser) {
    return this.candidatesService.myApplications(user.id);
  }

  @Get('payment-methods')
  paymentMethods(@CurrentUser() user: AuthUser) {
    return this.candidatesService.myPaymentMethods(user.id);
  }

  @Post('payment-methods')
  addPaymentMethod(
    @CurrentUser() user: AuthUser,
    @Body() body: { bankName: string; accountLast4: string; ifsc: string },
  ) {
    return this.candidatesService.addPaymentMethod(user.id, body);
  }
}
