// src/routes/candidates.tsx
import { createFileRoute } from '@tanstack/react-router';
import { CandidatesPage } from '@/components/ui/landing/candidates-page';

export const Route = createFileRoute('/candidates')({
  component: CandidatesPage,
});
