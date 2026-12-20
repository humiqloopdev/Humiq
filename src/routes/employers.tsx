// src/routes/employers.tsx
// The employer pitch page (the landing page as it was before the search-first home).
import { createFileRoute } from '@tanstack/react-router';
import { LandingPage } from '@/components/ui/auth/landing-page';

export const Route = createFileRoute('/employers')({
  component: LandingPage,
});
