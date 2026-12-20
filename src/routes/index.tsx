// src/routes/index.tsx
import { createFileRoute } from '@tanstack/react-router';
import { HomePage } from '@/components/ui/auth/home-page';

export const Route = createFileRoute('/')({
  component: HomePage,
});
