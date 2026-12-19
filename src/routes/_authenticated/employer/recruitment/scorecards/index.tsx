// src/routes/_authenticated/employer/recruitment/scorecards/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { ScorecardsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/scorecards/')({
  component: () => <ScorecardsPage />,
});
