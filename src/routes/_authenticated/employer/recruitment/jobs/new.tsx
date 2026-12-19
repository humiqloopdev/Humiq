// src/routes/_authenticated/employer/recruitment/jobs/new.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobFormPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/jobs/new')({
  component: () => <JobFormPage />,
});
