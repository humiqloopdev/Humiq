import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Btn, Input, Alert } from '@/components/ui/common';
import { AuthShell } from './auth-shell';
import { resetPasswordSchema, type ResetPasswordInput } from '@/schemas';
import { AuthAPI } from '@/api/auth';
import { toast } from '@/store/toastStore';
import { apiErrorMessage } from '@/lib/utils';

export function ResetPasswordPage({ token }: { token: string }) {
  const [complete, setComplete] = useState(false);
  const [formError, setFormError] = useState('');
  const navigate = useNavigate();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = async (value: ResetPasswordInput) => {
    setFormError('');
    try {
      await AuthAPI.resetPassword(token, value.password);
      setComplete(true);
    } catch (error: any) {
      const message = apiErrorMessage(error);
      setFormError(message);
      toast.error(message);
    }
  };

  return (
    <AuthShell>
      <h1 className="font-display text-3xl font-extrabold text-navy text-center mb-1">Set New Password</h1>
      {complete ? (
        <>
          <Alert v="success">Your password was reset successfully.</Alert>
          <Btn v="primary" sz="lg" block className="mt-4" onClick={() => navigate({ to: '/login' })}>Go to Log In</Btn>
        </>
      ) : (
        <>
          {!token && <Alert v="error">This reset link is missing its token. Request a new link.</Alert>}
          {formError && <div className="mb-3"><Alert v="error">{formError}</Alert></div>}
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
            <Input label="New Password" type="password" error={errors.password?.message} {...register('password')} />
            <Input label="Confirm Password" type="password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
            <Btn v="primary" sz="lg" block loading={isSubmitting} disabled={!token} type="submit">Reset Password</Btn>
          </form>
        </>
      )}
    </AuthShell>
  );
}
