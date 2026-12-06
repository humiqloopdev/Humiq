import { IsEnum, IsOptional, IsString } from 'class-validator';
import { DisputeStatus } from '@prisma/client';

export class ResolveDisputeDto {
  @IsEnum(DisputeStatus)
  resolution: DisputeStatus;

  @IsOptional()
  @IsString()
  notes?: string;
}
