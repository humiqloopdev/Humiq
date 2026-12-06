import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { InterviewsService } from './interviews.service';
import { SubmitInterviewDto } from './dto/submit-interview.dto';

@Roles(Role.CANDIDATE)
@Controller('interviews')
export class InterviewsController {
  constructor(private interviewsService: InterviewsService) {}

  @Get()
  myInterviews(@CurrentUser() user: AuthUser) {
    return this.interviewsService.myInterviews(user.id);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.interviewsService.findOne(user.id, id);
  }

  @Patch(':id/submit')
  submit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SubmitInterviewDto) {
    return this.interviewsService.submit(user.id, id, dto);
  }
}
