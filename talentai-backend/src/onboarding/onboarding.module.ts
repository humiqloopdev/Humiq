import { Module } from '@nestjs/common';
import { OnboardingCandidateService } from './onboarding-candidate.service';
import { OnboardingCore } from './onboarding-core.service';
import { OnboardingHrService } from './onboarding-hr.service';
import { OnboardingHrController, OnboardingPublicController, OnboardingSessionGuard } from './onboarding.controllers';

// Employee onboarding: starts when HR clicks Hire. Independent of the recruitment module, which it only
// touches to read the application and to mark it Hired.
@Module({
  controllers: [OnboardingHrController, OnboardingPublicController],
  providers: [OnboardingCore, OnboardingHrService, OnboardingCandidateService, OnboardingSessionGuard],
})
export class OnboardingModule {}
