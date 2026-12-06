import { IsOptional, IsUrl } from 'class-validator';

// Step 2/5 - Resume: upload handled by a separate multipart endpoint.
// This DTO covers the optional links collected on the same step.
export class OnboardingStep2Dto {
  @IsOptional()
  @IsUrl()
  githubUrl?: string;

  @IsOptional()
  @IsUrl()
  portfolioUrl?: string;

  @IsOptional()
  @IsUrl()
  linkedinUrl?: string;
}
