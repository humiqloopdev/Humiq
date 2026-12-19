// src/routes/employee-onboarding/form.tsx - the seven-step onboarding form (public, token session)
import { createFileRoute } from '@tanstack/react-router';
import { OnboardingWizard } from '@/components/ui/onboarding';

export const Route = createFileRoute('/employee-onboarding/form')({
  component: OnboardingWizard,
});
