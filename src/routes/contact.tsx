// src/routes/contact.tsx
import { createFileRoute } from '@tanstack/react-router';
import { ContactPage } from '@/components/ui/landing/contact-page';

export const Route = createFileRoute('/contact')({
  component: ContactPage,
});
