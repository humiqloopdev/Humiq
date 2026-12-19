// src/routes/_authenticated/employer/recruitment/jobs/$jobId/edit.tsx
import { createFileRoute } from '@tanstack/react-router';
import { JobFormPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/jobs/$jobId/edit')({
  component: function RouteComponent() {
    const { jobId } = Route.useParams();
    return <JobFormPage jobId={jobId} />;
  },
});
