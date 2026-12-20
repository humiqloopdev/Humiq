// src/routes/about.tsx
import { createFileRoute } from '@tanstack/react-router';
import { AboutPage } from '@/components/ui/landing/about-page';

export const Route = createFileRoute('/about')({
  component: AboutPage,
});
