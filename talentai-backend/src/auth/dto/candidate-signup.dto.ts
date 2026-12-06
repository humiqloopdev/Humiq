import { IsEmail, IsString, MinLength } from 'class-validator';

// Matches diagram Step: "Enter details: Full Name, Email Address, Password (min 8 chars)"
export class CandidateSignupDto {
  @IsString()
  fullName: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}
