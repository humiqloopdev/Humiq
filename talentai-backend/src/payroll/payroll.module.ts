import { Module } from '@nestjs/common';
import { EmployerPayrollController, CandidatePayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';
import { PaymentProviderService } from './payment-provider.service';

@Module({
  controllers: [EmployerPayrollController, CandidatePayrollController],
  providers: [PayrollService, PaymentProviderService],
  exports: [PayrollService],
})
export class PayrollModule {}
