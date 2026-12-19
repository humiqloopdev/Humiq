// src/routes/_authenticated/candidate/recruitment/notifications.tsx
import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPage } from '@/components/ui/recruitment';

export const Route = createFileRoute('/_authenticated/candidate/recruitment/notifications')({
  component: () => <NotificationsPage role="candidate" />,
});
