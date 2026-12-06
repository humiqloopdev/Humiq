import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CandidateInterviewsService } from './candidate-interviews.service';
import { SessionsService } from './sessions.service';

// Candidate-side listing of published AI interviews: browse (matched to skills), read the details, then attend.
@Roles(Role.CANDIDATE)
@Controller('candidates/me/ai-interviews')
export class CandidateInterviewsController {
  constructor(
    private listing: CandidateInterviewsService,
    private sessions: SessionsService,
  ) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('all') all?: string) {
    return this.listing.list(u.id, { all: all === 'true' || all === '1' });
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.listing.detail(u.id, id);
  }

  @Post(':id/attend')
  attend(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body('email') email: string) {
    return this.sessions.attendFromListing(u.id, id, email);
  }
}
