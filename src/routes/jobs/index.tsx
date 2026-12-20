// src/routes/jobs/index.tsx
// The jobs screen. The home search opens it with ?search=, ?location= or ?workMode= already applied.
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { JobBoardPage } from '@/components/ui/recruitment';

const jobsSearchSchema = z.object({
  search: z.string().optional().catch(undefined),
  location: z.string().optional().catch(undefined),
  workMode: z.enum(['ONSITE', 'HYBRID', 'REMOTE']).optional().catch(undefined),
});

function PublicJobsPage() {
  const initial = Route.useSearch();
  return <JobBoardPage mode="public" initial={initial} />;
}

export const Route = createFileRoute('/jobs/')({
  validateSearch: jobsSearchSchema,
  component: PublicJobsPage,
});
