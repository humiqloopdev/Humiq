import { IsNumber, IsOptional, IsString } from 'class-validator';

// "Hours & rate logged" -> gross is computed server-side (Gross = Hours x Rate)
export class CreatePayrollEntryDto {
  @IsString()
  candidateId: string;

  @IsOptional()
  @IsString()
  jobId?: string;

  @IsNumber()
  hours: number;

  @IsNumber()
  rate: number;
}
