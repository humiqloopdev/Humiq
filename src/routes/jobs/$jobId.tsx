// src/routes/jobs/$jobId.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobDetailsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/jobs/$jobId')({
  component: function RouteComponent() {
    const { jobId } = Route.useParams();
    return <JobDetailsPage jobId={jobId} mode="public" />;
  },
});
