import { IsOptional, IsString } from 'class-validator';

// Step 1/5 - Account: First Name, Last Name, Email, Phone, Password
// (email/password are set at signup; this covers the remaining profile fields)
export class OnboardingStep1Dto {
  @IsString()
  firstName: string;

  @IsString()
  lastName: string;

  @IsOptional()
  @IsString()
  phone?: string;
}
