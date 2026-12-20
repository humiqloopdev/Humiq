// src/routes/how-it-works.tsx
// Public "How it works" page. The candidate's first-interview tour lives at /candidate/how-it-works.
import { createFileRoute } from '@tanstack/react-router';
import { HowItWorksPage } from '@/components/ui/landing/how-it-works-page';

export const Route = createFileRoute('/how-it-works')({
  component: HowItWorksPage,
});
