// src/routes/_authenticated/candidate/recruitment/jobs/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobBoardPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/candidate/recruitment/jobs/')({
  component: () => <JobBoardPage mode="candidate" />,
});
