import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { ExperienceLevel } from '@prisma/client';

// Step 3/5 - Skills: Primary Role, Experience level, Skill tags, Certifications
export class OnboardingStep3Dto {
  @IsString()
  primaryRole: string;

  @IsEnum(ExperienceLevel)
  experienceLevel: ExperienceLevel;

  @IsArray()
  @IsString({ each: true })
  skillTags: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  certifications?: string[];
}
