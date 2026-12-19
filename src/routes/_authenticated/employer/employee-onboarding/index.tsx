// src/routes/_authenticated/employer/employee-onboarding/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { OnboardingDashboard } from '@/components/ui/onboarding';

export const Route = createFileRoute('/_authenticated/employer/employee-onboarding/')({
  component: OnboardingDashboard,
});
