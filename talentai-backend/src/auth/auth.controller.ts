import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { CandidateSignupDto } from './dto/candidate-signup.dto';
import { EmployerSignupDto } from './dto/employer-signup.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

// Note: sign-in itself is handled by Auth.js at POST /api/auth/callback/credentials
// (mounted via AuthJsMiddleware). These endpoints only cover the parts of the
// flow diagram Auth.js's Credentials provider doesn't do out of the box: account
// creation with a role-specific profile. Admin has no self-signup route by design.
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Public()
  @Post('candidate/signup')
  signupCandidate(@Body() dto: CandidateSignupDto) {
    return this.authService.signupCandidate(dto);
  }

  @Public()
  @Post('employer/signup')
  signupEmployer(@Body() dto: EmployerSignupDto) {
    return this.authService.signupEmployer(dto);
  }

  @Public()
  @Post('password/reset')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Public()
  @Post('password/reset/confirm')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.confirmPasswordReset(dto.token, dto.new_password);
  }
}
