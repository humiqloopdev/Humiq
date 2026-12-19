// src/routes/_authenticated/employer/recruitment/jobs/$jobId/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobWorkspacePage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/jobs/$jobId/')({
  component: function RouteComponent() {
    const { jobId } = Route.useParams();
    return <JobWorkspacePage jobId={jobId} />;
  },
});
