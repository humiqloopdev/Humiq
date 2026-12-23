// src/routes/_authenticated/onboarding.tsx
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/onboarding')({
  beforeLoad: ({ context }) => {
    // Wait for the session to load: after a full page load (such as the login redirect) the user is not known yet.
    if (context.auth?.loading) return;
    if (context.auth?.user?.role !== 'candidate') {
      throw redirect({ to: '/' });
    }
  },
  component: () => <Outlet />,
});
