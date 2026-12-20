// src/routes/blog.tsx
import { createFileRoute } from '@tanstack/react-router';
import { BlogPage } from '@/components/ui/landing/blog-page';

export const Route = createFileRoute('/blog')({
  component: BlogPage,
});
