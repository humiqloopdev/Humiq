// src/routes/_authenticated/employer/employee-onboarding/$id.tsx
import { createFileRoute } from '@tanstack/react-router';
import { OnboardingReview } from '@/components/ui/onboarding';

export const Route = createFileRoute('/_authenticated/employer/employee-onboarding/$id')({
  component: function OnboardingReviewRoute() {
    const { id } = Route.useParams();
    return <OnboardingReview id={id} />;
  },
});
