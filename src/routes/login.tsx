// src/routes/login.tsx
import { createFileRoute, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { LoginPage } from '@/components/ui/auth';

const loginSearchSchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  beforeLoad: ({ context, search }) => {
    const user = context.auth?.user;
    if (user) {
      // Already signed in: go where they were headed (a path on this site), otherwise to their dashboard.
      if (search.redirect && /^\/(?!\/)/.test(search.redirect)) throw redirect({ to: search.redirect as never });
      const target = user.role === 'admin' ? '/admin/dashboard' : user.role === 'employer' ? '/employer/ai/dashboard' : '/candidate/dashboard';
      throw redirect({ to: target });
    }
  },
  component: LoginPage,
});
