// src/api/onboarding/onboardingApi.ts
// Employee onboarding. HR calls use the normal signed-in session; the candidate has no account, so candidate
// calls carry a short-lived session token (kept in sessionStorage) instead of a cookie.
import axios from 'axios';
import http from '@/lib/http';

export type OnboardingStatus =
  | 'HIRE_INITIATED' | 'INVITATION_SENT' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'SUBMITTED' | 'PENDING_DOCUMENTS'
  | 'CORRECTIONS_REQUIRED' | 'RESUBMITTED' | 'UNDER_HR_REVIEW' | 'APPROVED' | 'REJECTED' | 'INVITATION_EXPIRED';

export type Section = 'personal' | 'family' | 'address' | 'experience' | 'documents' | 'joining';
export const SECTIONS: { key: Section; label: string }[] = [
  { key: 'personal', label: 'Personal Information' },
  { key: 'family', label: 'Family Details' },
  { key: 'address', label: 'Address Information' },
  { key: 'experience', label: 'Experience Details' },
  { key: 'documents', label: 'Document Upload' },
  { key: 'joining', label: 'Joining Details' },
];

export const STATUS_LABEL: Record<OnboardingStatus, string> = {
  HIRE_INITIATED: 'Hire Initiated', INVITATION_SENT: 'Invitation Sent', ACKNOWLEDGED: 'Acknowledged', IN_PROGRESS: 'In Progress',
  SUBMITTED: 'Submitted for Review', PENDING_DOCUMENTS: 'Pending Documents', CORRECTIONS_REQUIRED: 'Corrections Required', RESUBMITTED: 'Resubmitted',
  UNDER_HR_REVIEW: 'Under HR Review', APPROVED: 'Onboarding Approved', REJECTED: 'Onboarding Rejected', INVITATION_EXPIRED: 'Invitation Expired',
};

export type DocCategory = 'EXPERIENCE_CERTIFICATE' | 'PAYSLIP' | 'RELIEVING_LETTER' | 'SUPPORTING';
export interface OnboardingDoc {
  id: string; category: DocCategory; slot: number; fileName: string; sizeBytes: number; mimeType: string;
  status: 'UPLOADED' | 'APPROVED' | 'REPLACEMENT_REQUESTED'; reviewNote: string | null; uploadedAt: string;
}
export interface Address { line1: string; line2: string; city: string; state: string; country: string; postalCode: string }
export interface FamilyMember { id?: string; fullName: string; relationship: string; dateOfBirth: string; contact: string; occupation: string }
export interface Employment {
  id?: string; companyName: string; jobTitle: string; employmentType: string; department: string; workLocation: string; startDate: string; endDate: string;
  lastSalary: string; reasonForLeaving: string; managerName: string; managerContact: string;
}
export interface Personal {
  firstName: string; lastName: string; email: string; mobile: string; altMobile: string; dateOfBirth: string; gender: string;
  nationality: string; maritalStatus: string; hasPhoto: boolean;
}
export interface Joining {
  proposedJoiningDate: string; preferredJoiningDate: string; noticePeriod: string; employmentStatus: string; noticeBuyout: string;
  relocationRequired: boolean | null; preferredLocation: string; comments: string;
}

/** The record as the candidate and HR both see it. */
export interface OnboardingView {
  id: string; referenceId: string; status: OnboardingStatus; companyName: string; position: string; department: string | null; hiringManager: string | null;
  isFresher: boolean; documentsExempt: boolean; confirmedJoiningDate: string | null;
  personal: Personal; family: FamilyMember[]; address: { present: Address; permanent: Address & { sameAsPresent: boolean } };
  experience: Employment[]; documents: OnboardingDoc[]; joining: Joining;
  completedSections: Section[]; submissionVersion: number; submittedAt: string | null;
}

export interface CandidateOnboarding extends OnboardingView {
  editableSections: Section[];
  submissionReference: string | null;
  corrections: { section: string | null; comment: string; at: string }[];
  config: { maxFileMb: number; allowedTypes: string[]; minJoiningDate: string; restrictedDates: string[]; availableDates: string[] };
}

export type InviteLookup =
  | { state: 'invalid' }
  | { state: 'expired' | 'replaced'; companyName: string }
  | { state: 'closed'; status: OnboardingStatus; companyName: string }
  | { state: 'valid'; companyName: string; firstName: string; position: string; alreadyAcknowledged: boolean; estimatedMinutes: number };

/* ── Candidate (token session) ─────────────────────────────── */
const SESSION_KEY = 'onboarding.session';
export const onboardingSession = {
  get: () => { try { return sessionStorage.getItem(SESSION_KEY); } catch { return null; } },
  set: (t: string) => { try { sessionStorage.setItem(SESSION_KEY, t); } catch { /* private mode: the form then needs the link again */ } },
  clear: () => { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } },
};

// The emailed link's token is kept for this browser tab only, so a replaced session can be re-opened without
// asking the candidate to find the email again.
const TOKEN_KEY = 'onboarding.invite';
export const inviteToken = {
  get: () => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t: string) => { try { sessionStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } },
};

const cand = axios.create({ baseURL: `${http.defaults.baseURL}/public/onboarding` });
cand.interceptors.request.use((c) => {
  const s = onboardingSession.get();
  if (s) c.headers.set('x-onboarding-session', s);
  return c;
});

export const CandidateOnboardingAPI = {
  lookup: async (token: string) => (await cand.post<InviteLookup>('/invite/lookup', { token })).data,
  acknowledge: async (token: string) => (await cand.post<{ sessionToken: string; expiresAt: string }>('/invite/acknowledge', { token })).data,
  requestLink: async (token: string) => (await cand.post<{ message: string }>('/invite/request-link', { token })).data,
  me: async () => (await cand.get<CandidateOnboarding>('/me')).data,
  save: async (section: Section, body: unknown, draft = false) =>
    (await cand.put<CandidateOnboarding>(`/me/${section}${draft ? '?mode=draft' : ''}`, body)).data,
  upload: async (category: DocCategory, slot: number | undefined, file: File, onProgress?: (pct: number) => void) => {
    const f = new FormData();
    f.set('category', category);
    if (slot) f.set('slot', String(slot));
    f.set('file', file);
    return (await cand.post<CandidateOnboarding>('/me/documents', f, { onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)) })).data;
  },
  removeDoc: async (id: string) => (await cand.delete<CandidateOnboarding>(`/me/documents/${id}`)).data,
  uploadPhoto: async (file: File) => { const f = new FormData(); f.set('file', file); return (await cand.post<CandidateOnboarding>('/me/photo', f)).data; },
  fileUrl: async (path: string) => URL.createObjectURL((await cand.get<Blob>(path, { responseType: 'blob' })).data),
  submit: async (declaration: boolean) => (await cand.post<{ ok: true; referenceNumber: string; status: OnboardingStatus }>('/me/submit', { declaration })).data,
};

/* ── HR ────────────────────────────────────────────────────── */
export interface HirePreview {
  applicationId: string; candidateName: string; candidateEmail: string; position: string; companyName: string; department: string; hiringManager: string;
  status: string; eligible: boolean; existing: { id: string; status: OnboardingStatus; referenceId: string } | null;
}
export interface HireResult { id: string; referenceId: string; status: OnboardingStatus; alreadyInitiated: boolean; emailSent: boolean; emailError?: string | null; inviteLink?: string }

export interface OnboardingRow {
  id: string; referenceId: string; name: string; email: string; position: string; department: string | null; invitedAt: string | null;
  inviteEmailStatus: 'PENDING' | 'SENT' | 'FAILED' | 'NOT_CONFIGURED'; acknowledged: boolean; acknowledgedAt: string | null; progress: number;
  proposedJoiningDate: string | null; confirmedJoiningDate: string | null; hrOwner: string | null; status: OnboardingStatus;
}
export interface OnboardingList {
  kpis: { total: number; invitationSent: number; acknowledged: number; inProgress: number; submittedForReview: number; pendingDocuments: number; approved: number; rejectedOrCorrections: number };
  filters: { departments: string[]; positions: string[]; hrOwners: { id: string; name: string }[] };
  items: OnboardingRow[];
}
export interface ActivityEntry { id: string; actorType: string; action: string; detail: string | null; fromStatus: OnboardingStatus | null; toStatus: OnboardingStatus | null; createdAt: string }
export interface ReviewComment { id: string; section: string | null; comment: string; internal: boolean; createdAt: string }
export interface OnboardingDetail extends OnboardingView {
  candidateEmail: string; invitedAt: string | null; acknowledgedAt: string | null; approvedAt: string | null; rejectedReason: string | null;
  inviteEmailStatus: OnboardingRow['inviteEmailStatus']; inviteEmailError: string | null; linkExpiresAt: string | null; correctionSections: Section[] | null;
  activity: ActivityEntry[]; comments: ReviewComment[]; submissions: { version: number; referenceNumber: string; submittedAt: string }[];
  sectionProblems: Record<Section, Record<string, string>>;
}

export const HrOnboardingAPI = {
  preview: async (applicationId: string) => (await http.get<HirePreview>(`/onboarding/hire-preview/${applicationId}`)).data,
  hire: async (body: { applicationId: string; department?: string; hiringManager?: string }) => (await http.post<HireResult>('/onboarding/hire', body)).data,
  list: async (params: Record<string, string>) => (await http.get<OnboardingList>('/onboarding', { params })).data,
  detail: async (id: string) => (await http.get<OnboardingDetail>(`/onboarding/${id}`)).data,
  snapshot: async (id: string, v: number) => (await http.get<{ version: number; referenceNumber: string; submittedAt: string; data: OnboardingView | null }>(`/onboarding/${id}/submissions/${v}`)).data,
  resend: async (id: string) => (await http.post<{ emailSent: boolean; emailError: string | null; inviteLink?: string }>(`/onboarding/${id}/resend`)).data,
  reviewDoc: async (id: string, docId: string, body: { status: 'APPROVED' | 'REPLACEMENT_REQUESTED'; note?: string }) => (await http.patch(`/onboarding/${id}/documents/${docId}`, body)).data,
  corrections: async (id: string, body: { sections: Section[]; comment: string }) => (await http.post<{ ok: true; status: OnboardingStatus; emailSent: boolean; inviteLink?: string }>(`/onboarding/${id}/corrections`, body)).data,
  comment: async (id: string, body: { section?: string; comment: string }) => (await http.post(`/onboarding/${id}/comments`, body)).data,
  exempt: async (id: string, documentsExempt: boolean) => (await http.patch(`/onboarding/${id}/exemption`, { documentsExempt })).data,
  approve: async (id: string, confirmedJoiningDate: string) => (await http.post(`/onboarding/${id}/approve`, { confirmedJoiningDate })).data,
  reject: async (id: string, reason: string) => (await http.post(`/onboarding/${id}/reject`, { reason })).data,
  fileUrl: async (path: string) => URL.createObjectURL((await http.get<Blob>(path, { responseType: 'blob' })).data),
};

/** Field-level messages the API sends with a 400 (keys like "present.city" or "experience.0.endDate"). */
export function fieldErrors(err: unknown): Record<string, string> {
  return ((err as { response?: { data?: { errors?: Record<string, string> } } })?.response?.data?.errors) ?? {};
}
export const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
export const fmtDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
