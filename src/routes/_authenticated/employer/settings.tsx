// src/routes/_authenticated/employer/settings.tsx
import { createFileRoute } from '@tanstack/react-router';
import { EmployerSettingsPage } from '@/components/ui/employer';

export const Route = createFileRoute('/_authenticated/employer/settings')({
  component: EmployerSettingsPage,
});
