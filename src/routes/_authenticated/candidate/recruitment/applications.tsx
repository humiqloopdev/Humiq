// src/routes/_authenticated/candidate/recruitment/applications.tsx
import { createFileRoute } from '@tanstack/react-router';
import { MyApplicationsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/candidate/recruitment/applications')({
  component: () => <MyApplicationsPage />,
});
