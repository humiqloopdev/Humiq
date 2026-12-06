import { IsArray, IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import { EmployerPlan } from '@prisma/client';

// Step 2/4 - Team & Billing: plan, billing email, invite teammates (optional)
export class EmployerStep2Dto {
  @IsEnum(EmployerPlan)
  plan: EmployerPlan;

  @IsEmail()
  billingEmail: string;

  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  teammateEmails?: string[];
}
