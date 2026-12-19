// src/components/ui/layout/sidebar.tsx
import { ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  Home, ClipboardList, Video, Search, Heart, User, FileText, CreditCard,
  Briefcase, Users, BarChart3, Bot, Settings, Building2, ShieldCheck, LayoutDashboard, MessageSquare, PlayCircle, PlusCircle, Sparkles, UserCheck, Bell, Award, LineChart,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '@/api/recruitment/useRecruitment';

type SidebarItem = { section: string } | { to: string; icon: ReactNode; label: string };

/** Unread count next to the Notifications link. */
function UnreadBadge() {
  const unread = useNotifications().data?.unread ?? 0;
  if (!unread) return null;
  return <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-green text-white text-[11px] font-bold flex items-center justify-center" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>;
}

const isWithin = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

function SidebarShell({ items, open, onClose }: { items: SidebarItem[]; open: boolean; onClose: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname }).replace(/\/+$/, '');
  // Only the most specific match is highlighted, so /interviews/new does not also light up /interviews.
  const activeTo = items
    .flatMap((it) => ('to' in it && isWithin(pathname, it.to) ? [it.to] : []))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={cn(
          'fixed top-16 left-0 bottom-0 w-72 sm:w-60 bg-white border-r border-gray-100 overflow-y-auto py-4 z-40',
          'transition-transform duration-200 ease-out',
          'lg:translate-x-0 lg:z-30',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {items.map((item, i) => {
          if ('section' in item)
            return (
              <div key={i} className="px-5 pt-4 pb-1 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                {item.section}
              </div>
            );
          const { to, icon, label } = item as { to: string; icon: ReactNode; label: string };
          return (
            <Link
              key={to}
              to={to}
              onClick={onClose}
              className={cn(
                'flex items-center gap-3 px-5 py-2.5 mx-2 rounded-xl text-sm font-medium transition-all',
                to === activeTo ? 'bg-green-xlt text-green font-semibold' : 'text-gray-600 hover:bg-gray-50 hover:text-navy'
              )}
              activeOptions={{ exact: true }}
              aria-current={to === activeTo ? 'page' : undefined}
            >
              <span className="w-5 flex-shrink-0">{icon}</span>
              {label}
              {to.endsWith('/recruitment/notifications') && <UnreadBadge />}
            </Link>
          );
        })}
      </aside>
    </>
  );
}

const SZ = 17;

export function CandidateSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <SidebarShell
      open={open}
      onClose={onClose}
      items={[
        { section: 'Candidate' },
        { to: '/candidate/dashboard', icon: <Home size={SZ} />, label: 'Dashboard' },
        { to: '/candidate/recruitment/applications', icon: <ClipboardList size={SZ} />, label: 'My Applications' },
        { to: '/candidate/interviews', icon: <Video size={SZ} />, label: 'My Interviews' },
        { to: '/candidate/recruitment/jobs', icon: <Search size={SZ} />, label: 'Browse Jobs' },
        { to: '/candidate/open-interviews', icon: <Sparkles size={SZ} />, label: 'Open Interviews' },
        { to: '/candidate/saved', icon: <Heart size={SZ} />, label: 'Saved Jobs' },
        { to: '/candidate/recruitment/notifications', icon: <Bell size={SZ} />, label: 'Notifications' },
        { section: 'Profile' },
        { to: '/candidate/profile', icon: <User size={SZ} />, label: 'My Profile' },
        { to: '/candidate/resume', icon: <FileText size={SZ} />, label: 'Resume' },
        { section: 'Earnings' },
        { to: '/candidate/payments', icon: <CreditCard size={SZ} />, label: 'Payments' },
        { section: 'Settings' },
        { to: '/candidate/settings', icon: <Settings size={SZ} />, label: 'Settings' },
      ]}
    />
  );
}

export function EmployerSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <SidebarShell
      open={open}
      onClose={onClose}
      items={[
        { section: 'AI Interviews' },
        { to: '/employer/ai/dashboard', icon: <LayoutDashboard size={SZ} />, label: 'AI Dashboard' },
        { to: '/employer/ai/interviews/new', icon: <PlusCircle size={SZ} />, label: 'New Interview' },
        { to: '/employer/ai/interviews', icon: <MessageSquare size={SZ} />, label: 'AI Interviews' },
        { to: '/employer/ai/sessions', icon: <PlayCircle size={SZ} />, label: 'Interview Results' },
        { section: 'Recruitment' },
        { to: '/employer/recruitment/jobs', icon: <Briefcase size={SZ} />, label: 'Job Management' },
        { to: '/employer/recruitment/jobs/new', icon: <PlusCircle size={SZ} />, label: 'Create Job' },
        { to: '/employer/recruitment/analytics', icon: <LineChart size={SZ} />, label: 'Job Analytics' },
        { to: '/employer/recruitment/scorecards', icon: <Award size={SZ} />, label: 'AI Scorecards' },
        { to: '/employer/recruitment/notifications', icon: <Bell size={SZ} />, label: 'Notifications' },
        { section: 'Operations' },
        { to: '/employer/employee-onboarding', icon: <UserCheck size={SZ} />, label: 'Employee Onboarding' },
        { to: '/employer/payroll', icon: <CreditCard size={SZ} />, label: 'Payroll' },
        { to: '/employer/analytics', icon: <BarChart3 size={SZ} />, label: 'Analytics' },
        { to: '/employer/team', icon: <Users size={SZ} />, label: 'Team' },
        { section: 'Settings' },
        { to: '/employer/settings', icon: <Settings size={SZ} />, label: 'Settings' },
      ]}
    />
  );
}

export function AdminSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <SidebarShell
      open={open}
      onClose={onClose}
      items={[
        { section: 'Platform' },
        { to: '/admin/dashboard', icon: <Home size={SZ} />, label: 'Overview' },
        { to: '/admin/users', icon: <User size={SZ} />, label: 'Users' },
        { to: '/admin/employers', icon: <Building2 size={SZ} />, label: 'Employers' },
        { to: '/admin/jobs', icon: <Briefcase size={SZ} />, label: 'Job Listings' },
        { section: 'AI System' },
        { to: '/admin/interview', icon: <Video size={SZ} />, label: 'Interview Config' },
        { to: '/admin/scoring', icon: <BarChart3 size={SZ} />, label: 'Scoring Model' },
        { to: '/admin/llm', icon: <Bot size={SZ} />, label: 'LLM Settings' },
        { section: 'Operations' },
        { to: '/admin/payroll', icon: <CreditCard size={SZ} />, label: 'Payroll & Billing' },
        { to: '/admin/compliance', icon: <ShieldCheck size={SZ} />, label: 'Compliance' },
        { section: 'Settings' },
        { to: '/admin/settings', icon: <Settings size={SZ} />, label: 'Settings' },
      ]}
    />
  );
}
