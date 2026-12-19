// src/components/ui/recruitment/job-list-page.tsx
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowUpDown, Briefcase, Copy, Eye, Pencil, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { Alert, Btn, EmptyState } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { useJobAction, useJobs } from '@/api/recruitment/useRecruitment';
import type { JobWithMetrics } from '@/api/recruitment/recruitmentApi';
import { toast } from '@/store/toastStore';
import { apiErrorMessage, cn } from '@/lib/utils';
import { ConfirmDialog, EMPLOYMENT_LABEL, fmtDate, fmtScore, JobStatusBadge, PageHeader, Pagination, Select, TableSkeleton } from './recruitment-parts';

const STATUS_TABS = [['', 'All'], ['PUBLISHED', 'Published'], ['DRAFT', 'Drafts'], ['CLOSED', 'Closed']] as const;

type Pending = { job: JobWithMetrics; action: 'close' | 'delete' } | null;

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function JobListPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<Pending>(null);
  const q = useDebounced(search);

  useEffect(() => setPage(1), [q, status, type, sort, dir]);

  const jobs = useJobs({ search: q || undefined, status: status || undefined, type: type || undefined, sort, dir, page, pageSize: 10 });
  const action = useJobAction();

  const toggleSort = (key: string) => { if (sort === key) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setSort(key); setDir('desc'); } };
  const open = (id: string) => navigate({ to: '/employer/recruitment/jobs/$jobId', params: { jobId: id } });

  const run = async (id: string, act: 'close' | 'delete' | 'duplicate' | 'publish', okMsg: string) => {
    try {
      await action.mutateAsync({ id, action: act });
      toast.success(okMsg);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setPending(null);
    }
  };

  const th = (key: string, label: string, className = '') => (
    <th className={cn('px-3 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap', className)}>
      <button onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 hover:text-navy cursor-pointer">{label}<ArrowUpDown size={12} className={sort === key ? 'text-green' : ''} /></button>
    </th>
  );

  const counts = jobs.data?.counts;

  return (
    <EmployerShell>
      <PageHeader
        title="Job Management"
        subtitle="Create, publish and track your job postings"
        actions={<Btn icon={<Plus size={16} />} onClick={() => navigate({ to: '/employer/recruitment/jobs/new' })}>Create job</Btn>}
      />

      <div className="flex flex-wrap gap-2 mb-4">
        {STATUS_TABS.map(([value, label]) => (
          <button
            key={label}
            onClick={() => setStatus(value)}
            className={cn('px-3.5 py-1.5 rounded-full text-sm font-semibold border transition-colors cursor-pointer', status === value ? 'bg-navy text-white border-navy' : 'bg-white text-gray-500 border-gray-200 hover:border-green')}
          >
            {label}{counts ? <span className="ml-1.5 opacity-70">{counts[value || 'all'] ?? 0}</span> : null}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-3 mb-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, Job ID, department or location" aria-label="Search jobs"
            className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm outline-none focus:border-green focus:ring-2 focus:ring-green/20" />
        </div>
        <Select value={type} onChange={setType} placeholder="All employment types" options={Object.entries(EMPLOYMENT_LABEL).map(([value, label]) => ({ value, label }))} />
      </div>

      {jobs.isError && <Alert v="error">Could not load jobs. Check that the backend is running and your company profile is set up.</Alert>}
      {jobs.isLoading && <TableSkeleton />}

      {jobs.data && jobs.data.items.length === 0 && (
        <div className="bg-white rounded-2xl shadow-card">
          <EmptyState
            icon={<Briefcase size={40} />}
            title={search || status || type ? 'No jobs match your filters' : 'No job postings yet'}
            body={search || status || type ? 'Try clearing a filter or searching for something else.' : 'Create your first job posting. Once published it appears on the candidate portal.'}
            action={!(search || status || type) ? <Btn icon={<Plus size={16} />} onClick={() => navigate({ to: '/employer/recruitment/jobs/new' })}>Create job</Btn> : undefined}
          />
        </div>
      )}

      {jobs.data && jobs.data.items.length > 0 && (
        <div className={cn('bg-white rounded-2xl shadow-card overflow-hidden transition-opacity', jobs.isFetching && 'opacity-70')}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1100px]">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {th('title', 'Job')}
                  <th className="px-3 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide">Department</th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide">Location</th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide">Type</th>
                  {th('publishedAt', 'Published')}
                  {th('deadline', 'Deadline')}
                  <th className="px-3 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wide">Status</th>
                  {th('impressions', 'Views', 'text-right')}
                  {th('applications', 'Applied', 'text-right')}
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap">AI done</th>
                  {th('score', 'Avg score', 'text-right')}
                  <th className="px-3 py-3 text-right text-xs font-semibold text-gray-400 uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {jobs.data.items.map((j) => (
                  <tr key={j.id} className="hover:bg-gray-50/60">
                    <td className="px-3 py-3 max-w-[16rem]">
                      <button onClick={() => open(j.id)} className="font-semibold text-navy hover:text-green text-left truncate block max-w-full cursor-pointer">{j.title}</button>
                      <div className="text-xs text-gray-400">{j.jobCode ?? '—'}</div>
                    </td>
                    <td className="px-3 py-3 text-gray-600">{j.department ?? '—'}</td>
                    <td className="px-3 py-3 text-gray-600">{j.location ?? (j.workMode === 'REMOTE' ? 'Remote' : '—')}</td>
                    <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{EMPLOYMENT_LABEL[j.employmentType]}</td>
                    <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{fmtDate(j.publishedAt)}</td>
                    <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{fmtDate(j.deadline)}</td>
                    <td className="px-3 py-3"><JobStatusBadge status={j.status} /></td>
                    <td className="px-3 py-3 text-right tabular-nums">{j.metrics.impressions}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{j.metrics.applications}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{j.metrics.interviewsCompleted}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold">{fmtScore(j.metrics.avgScore)}</td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1">
                        <IconBtn label="View" onClick={() => open(j.id)}><Eye size={15} /></IconBtn>
                        <IconBtn label="Edit" onClick={() => navigate({ to: '/employer/recruitment/jobs/$jobId/edit', params: { jobId: j.id } })}><Pencil size={15} /></IconBtn>
                        <IconBtn label="Duplicate" onClick={() => void run(j.id, 'duplicate', 'Job duplicated as a draft.')}><Copy size={15} /></IconBtn>
                        {j.status === 'PUBLISHED' && <IconBtn label="Close job" tone="danger" onClick={() => setPending({ job: j, action: 'close' })}><XCircle size={15} /></IconBtn>}
                        {j.status === 'CLOSED' && <IconBtn label="Reopen job" onClick={() => void run(j.id, 'publish', 'Job reopened.')}><Briefcase size={15} /></IconBtn>}
                        {j.status !== 'PUBLISHED' && j.metrics.applications === 0 && <IconBtn label="Delete" tone="danger" onClick={() => setPending({ job: j, action: 'delete' })}><Trash2 size={15} /></IconBtn>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4"><Pagination page={jobs.data.page} pageSize={jobs.data.pageSize} total={jobs.data.total} onPage={setPage} /></div>
        </div>
      )}

      <ConfirmDialog
        open={!!pending}
        danger
        loading={action.isPending}
        title={pending?.action === 'delete' ? 'Delete this job?' : 'Close this job?'}
        confirmLabel={pending?.action === 'delete' ? 'Delete job' : 'Close job'}
        body={pending?.action === 'delete'
          ? <>“{pending?.job.title}” will be permanently deleted. This cannot be undone.</>
          : <>“{pending?.job.title}” will disappear from the candidate portal and stop accepting applications. Existing applications and interviews are kept, and you can reopen it later.</>}
        onClose={() => setPending(null)}
        onConfirm={() => pending && void run(pending.job.id, pending.action, pending.action === 'delete' ? 'Job deleted.' : 'Job closed.')}
      />
    </EmployerShell>
  );
}

function IconBtn({ label, onClick, children, tone }: { label: string; onClick: () => void; children: React.ReactNode; tone?: 'danger' }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn('w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 cursor-pointer', tone === 'danger' ? 'hover:text-red' : 'hover:text-green')}
    >
      {children}
    </button>
  );
}
