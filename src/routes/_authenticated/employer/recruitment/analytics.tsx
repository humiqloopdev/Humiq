// src/routes/_authenticated/employer/recruitment/analytics.tsx
import { createFileRoute } from '@tanstack/react-router';
import { RecruitmentAnalyticsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/analytics')({
  component: () => <RecruitmentAnalyticsPage />,
});
