import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { PayrollService } from './payroll.service';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';

@Roles(Role.EMPLOYER)
@Controller('employers/me/payroll')
export class EmployerPayrollController {
  constructor(private payrollService: PayrollService) {}

  @Post()
  createEntry(@CurrentUser() user: AuthUser, @Body() dto: CreatePayrollEntryDto) {
    return this.payrollService.createEntry(user.id, dto);
  }

  @Get()
  breakdown(@CurrentUser() user: AuthUser) {
    return this.payrollService.employerBreakdown(user.id);
  }

  @Post(':id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payrollService.approve(user.id, id);
  }

  @Post('pay-all')
  payAll(@CurrentUser() user: AuthUser) {
    return this.payrollService.payAllPending(user.id);
  }
}

@Roles(Role.CANDIDATE)
@Controller('candidates/me/payroll')
export class CandidatePayrollController {
  constructor(private payrollService: PayrollService) {}

  @Get()
  myPayroll(@CurrentUser() user: AuthUser) {
    return this.payrollService.candidatePayroll(user.id);
  }
}
