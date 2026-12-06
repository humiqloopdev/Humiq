import { IsArray, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { CommitmentType, ExperienceLevel } from '@prisma/client';

// Step 3/4 - Post a Job
export class PostJobDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  roleType?: string;

  @IsEnum(CommitmentType)
  commitmentType: CommitmentType;

  @IsNumber()
  rateFrom: number;

  @IsNumber()
  rateTo: number;

  @IsArray()
  @IsString({ each: true })
  requiredSkills: string[];

  @IsEnum(ExperienceLevel)
  experienceLevel: ExperienceLevel;

  @IsString()
  description: string;
}
