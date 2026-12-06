import { IsEnum, IsOptional, IsString } from 'class-validator';
import { InterviewType } from '@prisma/client';

// Step 5/5 - AI Interview: "Practice" or "Start Live"
export class StartInterviewDto {
  @IsEnum(InterviewType)
  type: InterviewType;

  @IsOptional()
  @IsString()
  applicationId?: string;
}
