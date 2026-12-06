import { IsOptional, IsString } from 'class-validator';

export class JobFilterDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsString()
  minPay?: string;

  @IsOptional()
  @IsString()
  maxPay?: string;
}
