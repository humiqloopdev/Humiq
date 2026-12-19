// src/components/ui/auth/login-page.tsx
import { useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Btn, Input, Alert } from '@/components/ui/common';
import { AuthShell } from './auth-shell';
import { loginSchema, type LoginInput } from '@/schemas';
import { useAuthStore } from '@/store/authStore';
import { apiErrorMessage } from '@/lib/utils';
import { toast } from '@/store/toastStore';

export function LoginPage() {
  const [formError, setFormError] = useState('');
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();
  const { redirect } = useSearch({ strict: false }) as { redirect?: string };
  // Arriving from "Apply Now" on a job: this is the candidate sign-in, and it returns to the application form afterwards.
  const applying = !!redirect && /\/jobs\/[^/]+\/apply/.test(redirect);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (v: LoginInput) => {
    setFormError('');
    try {
      const u = await login(v.email, v.password);
      // Return to the page the user came from (for example a job they were applying to), but only to a path on this site.
      if (redirect && /^\/(?!\/)/.test(redirect)) {
        window.location.assign(redirect);
        return;
      }
      if (u.role === 'candidate') navigate({ to: '/candidate/dashboard' });
      else if (u.role === 'employer') navigate({ to: '/employer/ai/dashboard' });
      else navigate({ to: '/admin/dashboard' });
    } catch (err: any) {
      const msg = apiErrorMessage(err);
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <AuthShell>
      <h1 className="font-display text-3xl font-extrabold text-navy text-center mb-1">{applying ? 'Candidate Sign In' : 'Welcome Back'}</h1>
      <p className="text-center text-gray-400 text-sm mb-6">{applying ? 'Sign in to your candidate account to apply for this job' : 'Sign in to your Humiq Loop account'}</p>

      {formError && (
        <div className="mt-3">
          <Alert v="error">{formError}</Alert>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4 mt-4">
        <Input label="Username or Email" type="text" placeholder="you@email.com" error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" placeholder="Your password" error={errors.password?.message} {...register('password')} />
        <div className="text-right -mt-1">
          <span className="text-sm text-blue cursor-pointer hover:underline" onClick={() => navigate({ to: '/forgot-password' })}>
            Forgot password?
          </span>
        </div>
        <Btn v="primary" sz="lg" block loading={isSubmitting} type="submit">
          Sign In →
        </Btn>
      </form>

      <p className="text-center mt-5 text-sm text-gray-400">
        No account?&nbsp;
        <span className="text-blue font-semibold cursor-pointer hover:underline" onClick={() => navigate(applying ? { to: '/signup', search: { role: 'candidate', redirect } } : { to: '/signup' })}>
          {applying ? 'Create a candidate account' : 'Sign Up'}
        </span>
      </p>
    </AuthShell>
  );
}
