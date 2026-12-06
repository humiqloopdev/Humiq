import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { CommitmentType } from '@prisma/client';

// Step 4/5 - Preferences: Commitment type, Min/Preferred rate, Timezone, Availability
export class OnboardingStep4Dto {
  @IsEnum(CommitmentType)
  commitmentType: CommitmentType;

  @IsNumber()
  minRate: number;

  @IsNumber()
  preferredRate: number;

  @IsString()
  timezone: string;

  @IsOptional()
  @IsString()
  availability?: string;
}
