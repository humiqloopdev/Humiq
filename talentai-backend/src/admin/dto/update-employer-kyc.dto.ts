import { IsEnum } from 'class-validator';
import { KycStatus } from '@prisma/client';

export class UpdateEmployerKycDto {
  @IsEnum(KycStatus)
  kycStatus: KycStatus;
}
