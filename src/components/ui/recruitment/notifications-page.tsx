// src/components/ui/recruitment/notifications-page.tsx
import { useNavigate } from '@tanstack/react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { Alert, Btn, EmptyState } from '@/components/ui/common';
import { CandidateShell, EmployerShell } from '@/components/ui/layout';
import { useNotificationActions, useNotifications } from '@/api/recruitment/useRecruitment';
import { timeAgo } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { PageHeader, Skeleton } from './recruitment-parts';

export function NotificationsPage({ role }: { role: 'employer' | 'candidate' }) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useNotifications();
  const { read, readAll } = useNotificationActions();
  const Shell = role === 'employer' ? EmployerShell : CandidateShell;

  const open = (n: { id: string; link: string | null; readAt: string | null }) => {
    if (!n.readAt) read.mutate(n.id);
    if (n.link) void navigate({ to: n.link as never });
  };

  return (
    <Shell>
      <PageHeader
        title="Notifications"
        subtitle={data ? (data.unread ? `${data.unread} unread` : 'You are all caught up') : undefined}
        actions={data && data.unread > 0 ? <Btn v="outline" icon={<CheckCheck size={15} />} loading={readAll.isPending} onClick={() => readAll.mutate()}>Mark all as read</Btn> : undefined}
      />
      {isError && <Alert v="error">Could not load notifications.</Alert>}
      {isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      {data && data.items.length === 0 && <div className="bg-white rounded-2xl shadow-card"><EmptyState icon={<Bell size={40} />} title="No notifications yet" body="Application updates, interview invitations and scorecards will show up here." /></div>}
      {data && data.items.length > 0 && (
        <ul className="bg-white rounded-2xl shadow-card divide-y divide-gray-50 overflow-hidden">
          {data.items.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(n)} className={cn('w-full text-left px-4 py-3.5 flex gap-3 hover:bg-gray-50 cursor-pointer', !n.readAt && 'bg-green-xlt/40')}>
                <span className={cn('mt-1.5 w-2 h-2 rounded-full flex-shrink-0', n.readAt ? 'bg-transparent' : 'bg-green')} aria-label={n.readAt ? 'Read' : 'Unread'} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-navy">{n.title}</span>
                  {n.body && <span className="block text-sm text-gray-500 truncate">{n.body}</span>}
                </span>
                <span className="text-xs text-gray-400 whitespace-nowrap">{timeAgo(n.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
