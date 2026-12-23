// src/routes/_authenticated/admin.tsx
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/admin')({
  beforeLoad: ({ context }) => {
    // Wait for the session to load: after a full page load (such as the login redirect) the user is not known yet.
    if (context.auth?.loading) return;
    if (context.auth?.user?.role !== 'admin') {
      throw redirect({ to: '/' });
    }
  },
  component: () => <Outlet />,
});
