import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

// The public contact form. The sender's email is kept so the team can reply to them directly.
export class ContactDto {
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(150)
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  message!: string;
}
