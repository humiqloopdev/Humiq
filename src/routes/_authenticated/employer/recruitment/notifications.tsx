// src/routes/_authenticated/employer/recruitment/notifications.tsx
import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/employer/recruitment/notifications')({
  component: () => <NotificationsPage role="employer" />,
});
