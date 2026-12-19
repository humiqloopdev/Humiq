// src/routes/employee-onboarding/$token.tsx - the emailed invitation link (public, no sign-in)
import { createFileRoute } from '@tanstack/react-router';
import { InviteLanding } from '@/components/ui/onboarding';

export const Route = createFileRoute('/employee-onboarding/$token')({
  component: function OnboardingInvite() {
    const { token } = Route.useParams();
    return <InviteLanding token={token} />;
  },
});
