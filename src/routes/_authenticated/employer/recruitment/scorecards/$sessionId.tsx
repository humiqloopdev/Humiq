// src/routes/_authenticated/employer/recruitment/scorecards/$sessionId.tsx
import { createFileRoute } from '@tanstack/react-router';
import { ScorecardPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/scorecards/$sessionId')({
  component: function RouteComponent() {
    const { sessionId } = Route.useParams();
    return <ScorecardPage sessionId={sessionId} />;
  },
});
