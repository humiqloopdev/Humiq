// src/routes/_authenticated/candidate/recruitment/jobs/$jobId/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobDetailsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/candidate/recruitment/jobs/$jobId/')({
  component: function RouteComponent() {
    const { jobId } = Route.useParams();
    return <JobDetailsPage jobId={jobId} mode="candidate" />;
  },
});
