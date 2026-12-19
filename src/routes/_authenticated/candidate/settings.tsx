// src/routes/_authenticated/candidate/settings.tsx
import { createFileRoute } from '@tanstack/react-router';
import { CandidateSettingsPage } from '@/components/ui/candidate';

export const Route = createFileRoute('/_authenticated/candidate/settings')({
  component: CandidateSettingsPage,
});
