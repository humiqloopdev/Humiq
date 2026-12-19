// src/routes/_authenticated/employer/recruitment/jobs/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobListPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/jobs/')({
  component: () => <JobListPage />,
});
