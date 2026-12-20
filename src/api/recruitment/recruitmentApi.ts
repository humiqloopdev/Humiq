// src/api/recruitment/recruitmentApi.ts
// Job Posting & Recruitment module: employer job management, public job board, applications, AI scorecards, analytics, notifications.
import http from '@/lib/http';

const E = '/recruitment/employer';
const P = '/recruitment/jobs';
const C = '/recruitment/candidate';

/* ── Types ───────────────────────────────────────────────── */
export type JobStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE';
export type ExperienceLevel = 'ENTRY' | 'JUNIOR' | 'MID' | 'SENIOR' | 'LEAD';
export type InterviewState = 'NOT_STARTED' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'INTERRUPTED';
export type Recommendation = 'STRONGLY_RECOMMENDED' | 'RECOMMENDED' | 'FURTHER_EVALUATION' | 'NOT_RECOMMENDED';

export interface JobMetrics {
  impressions: number;
  uniqueVisitors: number;
  applications: number;
  shortlisted: number;
  interviewsCompleted: number;
  avgScore: number | null;
}

export interface Job {
  id: string;
  jobCode: string | null;
  title: string;
  companyName: string | null;
  department: string | null;
  category: string | null;
  employmentType: EmploymentType;
  workMode: WorkMode | null;
  location: string | null;
  experienceLevel: ExperienceLevel;
  minExperience: number | null;
  maxExperience: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  responsibilities: string | null;
  qualifications: string | null;
  openings: number;
  salaryFrom: number;
  salaryTo: number;
  salaryCurrency: string;
  salaryPeriod: string;
  deadline: string | null;
  publishedAt: string | null;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
}

export interface JobWithMetrics extends Job { metrics: JobMetrics }
export interface JobDetail extends JobWithMetrics { aiInterview: { id: string; questionCount: number } | null }

export interface JobFormInput {
  title: string;
  companyName: string;
  department: string;
  category: string;
  employmentType: EmploymentType;
  workMode: WorkMode | '';
  location: string;
  experienceLevel: ExperienceLevel | '';
  minExperience: string;
  maxExperience: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  responsibilities: string;
  qualifications: string;
  openings: string;
  rateFrom: string;
  rateTo: string;
  salaryCurrency: string;
  salaryPeriod: string;
  deadline: string;
}

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface Scores {
  technical: number | null;
  communication: number | null;
  problemSolving: number | null;
  analytical: number | null;
  domain: number | null;
  overall: number | null;
}

export interface Scorecard {
  scores: Scores;
  strengths: string[];
  weaknesses: string[];
  improvements: string[];
  summary: string;
  recommendation?: Recommendation | null;
  generatedBy: 'AI';
  partial?: boolean;
}

export interface InterviewInfo {
  state: InterviewState;
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
  sessionId: string | null;
}

export interface CandidateRow {
  id: string;
  candidateId: string;
  name: string;
  email: string;
  phone: string | null;
  appliedAt: string;
  experience: number | null;
  skills: string[];
  currentCompany: string | null;
  currentDesignation: string | null;
  status: string;
  matchScore: number | null;
  interview: InterviewInfo;
  overallScore: number | null;
  recommendation: Recommendation | null;
  hasScorecard: boolean;
  hasResume: boolean;
}

export type CandidateTab = 'all' | 'applied' | 'interview_pending' | 'interview_in_progress' | 'interview_completed' | 'shortlisted' | 'rejected';

export interface CandidateList extends Paged<CandidateRow> { tabCounts: Record<CandidateTab, number> }

export interface CandidateDetail extends CandidateRow {
  job: { id: string; title: string; jobCode: string | null };
  coverNote: string | null;
  history: { status: string; at: string; by: string; note?: string }[];
  profile: { primaryRole: string | null; experienceLevel: string | null; skillTags: string[]; githubUrl: string | null; linkedinUrl: string | null; portfolioUrl: string | null; certifications: string[] } | null;
  scorecard: Scorecard | null;
  reportSummary: string | null;
}

export interface ScorecardView {
  sessionId: string;
  applicationId: string;
  candidate: { name: string; email: string };
  job: { id: string; title: string; jobCode: string | null };
  status: string;
  interview: Omit<InterviewInfo, 'sessionId'>;
  scorecard: Scorecard | null;
  reportSummary: string | null;
  reviewPath: string;
}

export interface Series { date: string; count: number }
export interface FunnelStage { key: string; label: string; count: number; conversion: number; ofTotal: number }

export interface Analytics {
  scope: { jobId: string | null; title: string };
  days: number;
  kpis: {
    totalImpressions: number; uniqueVisitors: number; totalApplications: number; candidatesApplied: number; interviewsScheduled: number;
    interviewsStarted: number; interviewsCompleted: number; avgScore: number | null; shortlisted: number; completionRate: number;
  };
  impressions: { total: number; unique: number; daily: Series[]; uniqueDaily: Series[]; last7: number; last30: number; note: string };
  applicationsDaily: Series[];
  funnel: FunnelStage[];
  completion: { started: number; completed: number; rate: number };
  scoreDistribution: { range: string; count: number }[];
  performance: ({ name: string } & Scores)[];
  perJob: ({ id: string; title: string; jobCode: string | null; status: string } & JobMetrics)[];
}

/** A published job as candidates see it. */
export interface PublicJob {
  id: string;
  jobCode: string | null;
  title: string;
  companyName: string | null;
  logoUrl: string | null;
  department: string | null;
  category: string | null;
  employmentType: EmploymentType;
  workMode: WorkMode | null;
  location: string | null;
  experienceLevel: ExperienceLevel;
  minExperience: number | null;
  maxExperience: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  salaryFrom: number;
  salaryTo: number;
  salaryCurrency: string;
  salaryPeriod: string;
  openings: number;
  deadline: string | null;
  publishedAt: string;
  /** Short plain-text preview of the description. */
  summary: string;
}

export interface PublicJobDetail extends PublicJob {
  description: string;
  responsibilities: string | null;
  qualifications: string | null;
  company: { name: string | null; industry: string | null; website: string | null; headquarters: string | null; size: string | null; about: string | null };
}

export interface JobFacets {
  workMode: Record<string, number>;
  type: Record<string, number>;
  experience: Record<string, number>;
  department: Record<string, number>;
  city: Record<string, number>;
  /** Cumulative counts keyed by days: jobs posted within 1, 3, 7, 15 and 30 days. */
  posted: Record<string, number>;
}

export interface PublicJobList extends Paged<PublicJob> { facets: JobFacets }
/** Open job count and the most common job titles, for the home page. */
export interface PopularJobs { total: number; titles: { title: string; count: number }[] }

export interface MyApplication {
  id: string;
  status: string;
  appliedAt: string;
  updatedAt: string;
  history: { status: string; at: string; by: string; note?: string }[];
  job: { id: string; jobCode: string | null; title: string; companyName: string | null; location: string | null; workMode: WorkMode | null; employmentType: EmploymentType; open: boolean };
  interview: InterviewInfo;
  scorecard: Omit<Scorecard, 'recommendation'> | null;
}

export interface ApplyPrefill { fullName: string; email: string; phone: string; currentDesignation: string; skills: string[]; hasResume: boolean }

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/* ── Employer: job management ────────────────────────────── */
const toBody = (f: JobFormInput, publish: boolean) => ({
  ...f,
  publish,
  workMode: f.workMode || undefined,
  experienceLevel: f.experienceLevel || undefined,
});

export interface GeneratedJobContent {
  description: string;
  responsibilities: string;
  qualifications: string;
  /** "ai" when Gemini wrote it; "template" when the AI provider was unavailable and a plain draft was built from the inputs. */
  source: 'ai' | 'template';
  notice?: string;
}
export interface GenerateContentInput {
  title: string;
  category: string;
  department: string;
  experienceLevel: string;
  minExperience: string;
  maxExperience: string;
  skills: string[];
  preferredSkills: string[];
  employmentType: string;
  workMode: string;
}
export const generateJobContent = async (input: GenerateContentInput) => (await http.post<GeneratedJobContent>(`${E}/jobs/generate-content`, input)).data;

export const listJobs = async (params: Record<string, string | number | undefined>) => (await http.get<Paged<JobWithMetrics> & { counts: Record<string, number> }>(`${E}/jobs`, { params })).data;
export const getJob = async (id: string) => (await http.get<JobDetail>(`${E}/jobs/${id}`)).data;
export const createJob = async (f: JobFormInput, publish: boolean) => (await http.post<Job>(`${E}/jobs`, toBody(f, publish))).data;
export const updateJob = async (id: string, f: JobFormInput, publish: boolean) => (await http.patch<Job>(`${E}/jobs/${id}`, toBody(f, publish))).data;
export const setJobStatus = async (id: string, status: JobStatus) => (await http.patch<Job>(`${E}/jobs/${id}/status`, { status })).data;
export const duplicateJob = async (id: string) => (await http.post<Job>(`${E}/jobs/${id}/duplicate`)).data;
export const deleteJob = async (id: string) => (await http.delete(`${E}/jobs/${id}`)).data;

/* ── Employer: candidates, scorecards, analytics ─────────── */
export const listJobCandidates = async (jobId: string, params: Record<string, string | number | undefined>) => (await http.get<CandidateList>(`${E}/jobs/${jobId}/candidates`, { params })).data;
export const getCandidate = async (applicationId: string) => (await http.get<CandidateDetail>(`${E}/applications/${applicationId}`)).data;
export const decideCandidate = async (applicationId: string, decision: 'SHORTLISTED' | 'REJECTED' | 'IN_REVIEW', note?: string) => (await http.patch(`${E}/applications/${applicationId}/decision`, { decision, note })).data;
export const remindCandidate = async (applicationId: string) => (await http.post(`${E}/applications/${applicationId}/remind`)).data;
export const resumeUrl = (applicationId: string) => `${http.defaults.baseURL}${E}/applications/${applicationId}/resume`;
export const listScorecards = async (params: Record<string, string | number | undefined>) => (await http.get<Paged<CandidateRow & { job: { id: string; title: string; jobCode: string | null } }>>(`${E}/scorecards`, { params })).data;
export const getScorecard = async (sessionId: string) => (await http.get<ScorecardView>(`${E}/scorecards/${sessionId}`)).data;
export const regenerateScorecard = async (sessionId: string) => (await http.post<Scorecard>(`${E}/scorecards/${sessionId}/regenerate`)).data;
export const getAnalytics = async (jobId: string | null, days: number) => (await http.get<Analytics>(jobId ? `${E}/jobs/${jobId}/analytics` : `${E}/analytics`, { params: { days } })).data;

/* ── Public job board ────────────────────────────────────── */
export const searchJobs = async (params: Record<string, string | number | undefined>) => (await http.get<PublicJobList>(P, { params })).data;
export const getPublicJob = async (id: string) => (await http.get<PublicJobDetail>(`${P}/${id}`)).data;
export const getPopularJobs = async (limit = 8) => (await http.get<PopularJobs>(`${P}/popular`, { params: { limit } })).data;
export const trackImpression = async (id: string) => (await http.post<{ counted: boolean }>(`${P}/${id}/impression`)).data;

/* ── Candidate ───────────────────────────────────────────── */
export const getApplyPrefill = async () => (await http.get<ApplyPrefill>(`${C}/prefill`)).data;
export const getJobApplyStatus = async (jobId: string) => (await http.get<{ applied: boolean; applicationId: string | null; status: string | null }>(`${C}/jobs/${jobId}/status`)).data;
export const applyToJob = async (jobId: string, form: Record<string, string | string[]>, resume: File | null) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(form)) fd.append(k, Array.isArray(v) ? v.join(',') : v);
  if (resume) fd.append('resume', resume);
  return (await http.post<{ application: MyApplication; interviewAvailable: boolean }>(`${C}/jobs/${jobId}/apply`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
};
export const listMyApplications = async () => (await http.get<{ items: MyApplication[] }>(`${C}/applications`)).data.items;
export const startApplicationInterview = async (applicationId: string) => (await http.post<{ sessionId: string; resumed: boolean }>(`${C}/applications/${applicationId}/interview/start`)).data;
export const withdrawApplication = async (applicationId: string) => (await http.patch(`${C}/applications/${applicationId}/withdraw`)).data;

/* ── Notifications ───────────────────────────────────────── */
export const listNotifications = async () => (await http.get<{ items: AppNotification[]; unread: number }>('/notifications')).data;
export const markNotificationRead = async (id: string) => (await http.patch(`/notifications/${id}/read`)).data;
export const markAllNotificationsRead = async () => (await http.post('/notifications/read-all')).data;
