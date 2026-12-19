// src/routes/_authenticated/candidate/recruitment/jobs/$jobId/apply.tsx
import { createFileRoute } from '@tanstack/react-router';
import { ApplyPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/candidate/recruitment/jobs/$jobId/apply')({
  component: function RouteComponent() {
    const { jobId } = Route.useParams();
    return <ApplyPage jobId={jobId} />;
  },
});
