import { IsOptional, IsString } from 'class-validator';

export class SubmitInterviewDto {
  @IsString()
  transcript: string;

  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  durationSeconds?: number;
}
