import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { JobStatus, Role } from '@prisma/client';
import { EmployersService } from './employers.service';
import { EmployerStep1Dto } from './dto/onboarding-step1.dto';
import { EmployerStep2Dto } from './dto/onboarding-step2.dto';
import { PostJobDto } from './dto/post-job.dto';

@Roles(Role.EMPLOYER)
@Controller('employers/me')
export class EmployersController {
  constructor(private employersService: EmployersService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthUser) {
    return this.employersService.getMyProfile(user.id);
  }

  @Patch('onboarding/step1')
  step1(@CurrentUser() user: AuthUser, @Body() dto: EmployerStep1Dto) {
    return this.employersService.saveStep1(user.id, dto);
  }

  @Patch('onboarding/step2')
  step2(@CurrentUser() user: AuthUser, @Body() dto: EmployerStep2Dto) {
    return this.employersService.saveStep2(user.id, dto);
  }

  @Post('jobs')
  postJob(@CurrentUser() user: AuthUser, @Body() dto: PostJobDto) {
    return this.employersService.postJob(user.id, dto);
  }

  @Post('jobs/:id/launch')
  launchJob(@CurrentUser() user: AuthUser, @Param('id') jobId: string) {
    return this.employersService.launchJob(user.id, jobId);
  }

  @Patch('jobs/:id/status')
  setJobStatus(@CurrentUser() user: AuthUser, @Param('id') jobId: string, @Body() body: { status: JobStatus }) {
    return this.employersService.setJobStatus(user.id, jobId, body.status);
  }

  @Get('jobs')
  myJobs(@CurrentUser() user: AuthUser) {
    return this.employersService.myJobs(user.id);
  }

  @Get('candidates')
  candidatePool(@CurrentUser() user: AuthUser) {
    return this.employersService.candidatePool(user.id);
  }

  @Get('pipeline')
  pipeline(@CurrentUser() user: AuthUser) {
    return this.employersService.pipeline(user.id);
  }

  @Get('team')
  team(@CurrentUser() user: AuthUser) {
    return this.employersService.team(user.id);
  }

  @Post('team')
  inviteTeammate(@CurrentUser() user: AuthUser, @Body() body: { email: string }) {
    return this.employersService.inviteTeammate(user.id, body.email);
  }
}
