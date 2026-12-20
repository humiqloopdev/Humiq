// src/routes/_authenticated/candidate/how-it-works.tsx — first-time "How it works" tour before a candidate's first AI interview
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { InterviewIntroPage } from '@/components/ui/candidate/interview-intro-tour';

export const Route = createFileRoute('/_authenticated/candidate/how-it-works')({
  validateSearch: z.object({ next: z.string().optional() }),
  component: InterviewIntroPage,
});
