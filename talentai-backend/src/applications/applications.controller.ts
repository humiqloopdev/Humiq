import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { ApplicationsService } from './applications.service';
import { ApplyJobDto } from './dto/apply-job.dto';
import { UpdateApplicationStatusDto } from '../employers/dto/update-application-status.dto';

@Controller('applications')
export class ApplicationsController {
  constructor(private applicationsService: ApplicationsService) {}

  @Roles(Role.CANDIDATE)
  @Post()
  apply(@CurrentUser() user: AuthUser, @Body() dto: ApplyJobDto) {
    return this.applicationsService.apply(user.id, dto.jobId);
  }

  @Roles(Role.EMPLOYER)
  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationStatusDto,
  ) {
    return this.applicationsService.updateStatus(user.id, id, dto.status);
  }

  @Roles(Role.CANDIDATE)
  @Patch(':id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.applicationsService.withdraw(user.id, id);
  }
}
