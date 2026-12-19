// src/routes/jobs/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobBoardPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/jobs/')({
  component: () => <JobBoardPage mode="public" />,
});
