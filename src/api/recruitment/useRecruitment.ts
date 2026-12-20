// src/api/recruitment/useRecruitment.ts
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Api from './recruitmentApi';

type Params = Record<string, string | number | undefined>;

export const rk = {
  jobs: ['rec', 'jobs'] as const,
  job: (id: string) => ['rec', 'job', id] as const,
  candidates: ['rec', 'candidates'] as const,
  scorecards: ['rec', 'scorecards'] as const,
  analytics: ['rec', 'analytics'] as const,
  board: ['rec', 'board'] as const,
  apps: ['rec', 'my-applications'] as const,
  notifications: ['rec', 'notifications'] as const,
};

/* Employer */
export const useJobs = (params: Params) => useQuery({ queryKey: [...rk.jobs, params], queryFn: () => Api.listJobs(params), placeholderData: keepPreviousData });
export const useJob = (id: string | undefined) => useQuery({ queryKey: rk.job(id ?? ''), queryFn: () => Api.getJob(id!), enabled: !!id });

export function useSaveJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, form, publish }: { id?: string; form: Api.JobFormInput; publish: boolean }) => (id ? Api.updateJob(id, form, publish) : Api.createJob(form, publish)),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); },
  });
}

export const useGenerateJobContent = () => useMutation({ mutationFn: (input: Api.GenerateContentInput) => Api.generateJobContent(input) });

export function useJobAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'publish' | 'close' | 'draft' | 'duplicate' | 'delete' }) => {
      if (action === 'duplicate') return Api.duplicateJob(id);
      if (action === 'delete') return Api.deleteJob(id);
      return Api.setJobStatus(id, action === 'publish' ? 'PUBLISHED' : action === 'close' ? 'CLOSED' : 'DRAFT');
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); },
  });
}

export const useJobCandidates = (jobId: string, params: Params) => useQuery({ queryKey: [...rk.candidates, jobId, params], queryFn: () => Api.listJobCandidates(jobId, params), placeholderData: keepPreviousData });
export const useCandidate = (applicationId: string | null) => useQuery({ queryKey: [...rk.candidates, 'detail', applicationId], queryFn: () => Api.getCandidate(applicationId!), enabled: !!applicationId });

export function useDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: 'SHORTLISTED' | 'REJECTED' | 'IN_REVIEW'; note?: string }) => Api.decideCandidate(id, decision, note),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); },
  });
}
export const useRemind = () => useMutation({ mutationFn: (id: string) => Api.remindCandidate(id) });

export const useScorecards = (params: Params) => useQuery({ queryKey: [...rk.scorecards, params], queryFn: () => Api.listScorecards(params), placeholderData: keepPreviousData });
export const useScorecard = (sessionId: string) => useQuery({ queryKey: [...rk.scorecards, sessionId], queryFn: () => Api.getScorecard(sessionId) });
export function useRegenerateScorecard() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (sessionId: string) => Api.regenerateScorecard(sessionId), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); } });
}
export const useAnalytics = (jobId: string | null, days: number) => useQuery({ queryKey: [...rk.analytics, jobId, days], queryFn: () => Api.getAnalytics(jobId, days) });

/* Public + candidate */
export const useJobBoard = (params: Params) => useQuery({ queryKey: [...rk.board, params], queryFn: () => Api.searchJobs(params), placeholderData: keepPreviousData });
export const usePopularJobs = () => useQuery({ queryKey: [...rk.board, 'popular'], queryFn: () => Api.getPopularJobs(8), staleTime: 60_000 });
export const usePublicJob = (id: string) => useQuery({ queryKey: [...rk.board, 'job', id], queryFn: () => Api.getPublicJob(id), retry: false });
export const useApplyPrefill = (enabled: boolean) => useQuery({ queryKey: ['rec', 'prefill'], queryFn: Api.getApplyPrefill, enabled });
export const useJobApplyStatus = (jobId: string, enabled: boolean) => useQuery({ queryKey: ['rec', 'apply-status', jobId], queryFn: () => Api.getJobApplyStatus(jobId), enabled });
export function useApply(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ form, resume }: { form: Record<string, string | string[]>; resume: File | null }) => Api.applyToJob(jobId, form, resume),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); },
  });
}
export const useMyApplications = () => useQuery({ queryKey: rk.apps, queryFn: Api.listMyApplications, refetchInterval: 30_000 });
export const useStartInterview = () => useMutation({ mutationFn: (id: string) => Api.startApplicationInterview(id) });
export function useWithdraw() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => Api.withdrawApplication(id), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['rec'] }); } });
}

export const useNotifications = (enabled = true) => useQuery({ queryKey: rk.notifications, queryFn: Api.listNotifications, enabled, refetchInterval: 45_000 });
export function useNotificationActions() {
  const qc = useQueryClient();
  const done = () => { void qc.invalidateQueries({ queryKey: rk.notifications }); };
  return {
    read: useMutation({ mutationFn: (id: string) => Api.markNotificationRead(id), onSuccess: done }),
    readAll: useMutation({ mutationFn: () => Api.markAllNotificationsRead(), onSuccess: done }),
  };
}
