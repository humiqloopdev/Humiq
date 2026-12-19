// src/components/ui/recruitment/latest-jobs.tsx
// "Latest openings" strip for the landing page. It hides itself when there is nothing to show, so the page never looks broken.
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { Btn } from '@/components/ui/common';
import { useJobBoard } from '@/api/recruitment/useRecruitment';
import { JobCard } from './job-board-pages';
import { CardGridSkeleton } from './recruitment-parts';

export function LatestJobsSection() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useJobBoard({ page: 1, pageSize: 6 });

  if (isError || (data && data.items.length === 0)) return null;

  return (
    <section id="jobs" className="scroll-mt-20 py-20 px-5 sm:px-8 bg-white">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-green font-bold text-sm uppercase tracking-wider">Open positions</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold text-navy">Latest openings</h2>
            <p className="mt-2 text-gray-500">Apply in minutes, then take a short AI interview for the role.</p>
          </div>
          <Btn v="outline" onClick={() => navigate({ to: '/jobs' })}>Browse all jobs <ArrowRight size={16} /></Btn>
        </div>
        {isLoading || !data ? (
          <CardGridSkeleton count={4} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.items.map((j) => <JobCard key={j.id} job={j} mode="public" />)}
          </div>
        )}
        {data && data.total > data.items.length && (
          <div className="text-center mt-8"><Btn onClick={() => navigate({ to: '/jobs' })}>View all {data.total} jobs</Btn></div>
        )}
      </div>
    </section>
  );
}
