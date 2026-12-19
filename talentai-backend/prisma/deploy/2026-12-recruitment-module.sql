-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE');

-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('HIRE_INITIATED', 'INVITATION_SENT', 'ACKNOWLEDGED', 'IN_PROGRESS', 'SUBMITTED', 'PENDING_DOCUMENTS', 'CORRECTIONS_REQUIRED', 'RESUBMITTED', 'UNDER_HR_REVIEW', 'APPROVED', 'REJECTED', 'INVITATION_EXPIRED');

-- CreateEnum
CREATE TYPE "OnboardingEmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'NOT_CONFIGURED');

-- CreateEnum
CREATE TYPE "OnboardingDocCategory" AS ENUM ('EXPERIENCE_CERTIFICATE', 'PAYSLIP', 'RELIEVING_LETTER', 'SUPPORTING');

-- CreateEnum
CREATE TYPE "OnboardingDocStatus" AS ENUM ('UPLOADED', 'APPROVED', 'REPLACEMENT_REQUESTED');

-- AlterEnum
ALTER TYPE "CommitmentType" ADD VALUE 'INTERNSHIP';

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'HIRED';

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "category" TEXT,
ADD COLUMN     "companyName" TEXT,
ADD COLUMN     "deadline" TIMESTAMP(3),
ADD COLUMN     "department" TEXT,
ADD COLUMN     "jobCode" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "maxExperience" DOUBLE PRECISION,
ADD COLUMN     "minExperience" DOUBLE PRECISION,
ADD COLUMN     "openings" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "preferredSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "qualifications" TEXT,
ADD COLUMN     "responsibilities" TEXT,
ADD COLUMN     "salaryCurrency" TEXT NOT NULL DEFAULT 'USD',
ADD COLUMN     "salaryPeriod" TEXT NOT NULL DEFAULT 'YEAR',
ADD COLUMN     "workMode" "WorkMode";

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "aiSessionId" TEXT,
ADD COLUMN     "coverNote" TEXT,
ADD COLUMN     "currentCompany" TEXT,
ADD COLUMN     "currentDesignation" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "fullName" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "resumeUrl" TEXT,
ADD COLUMN     "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "statusHistory" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "totalExperience" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "ai_interviews" ADD COLUMN     "jobId" TEXT;

-- AlterTable
ALTER TABLE "ai_interview_sessions" ADD COLUMN     "scorecard" JSONB,
ADD COLUMN     "scorecardAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "employee_onboarding" (
    "id" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "hrOwnerId" TEXT,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'HIRE_INITIATED',
    "position" TEXT NOT NULL,
    "department" TEXT,
    "hiringManager" TEXT,
    "companyName" TEXT NOT NULL,
    "candidateEmail" TEXT NOT NULL,
    "isFresher" BOOLEAN NOT NULL DEFAULT false,
    "documentsExempt" BOOLEAN NOT NULL DEFAULT false,
    "correctionSections" JSONB,
    "completedSections" JSONB,
    "invitedAt" TIMESTAMP(3),
    "inviteEmailStatus" "OnboardingEmailStatus" NOT NULL DEFAULT 'PENDING',
    "inviteEmailError" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "submissionVersion" INTEGER NOT NULL DEFAULT 0,
    "declarationAcceptedAt" TIMESTAMP(3),
    "confirmedJoiningDate" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_onboarding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_invitation_tokens" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "acknowledgedAt" TIMESTAMP(3),
    "sessionHash" TEXT,
    "sessionExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_invitation_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_personal_details" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "mobile" TEXT,
    "altMobile" TEXT,
    "dateOfBirthEnc" TEXT,
    "gender" TEXT,
    "nationality" TEXT,
    "maritalStatus" TEXT,
    "photoPath" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_personal_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_family_members" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "dateOfBirth" TIMESTAMP(3),
    "contact" TEXT,
    "occupation" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "onboarding_family_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_addresses" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sameAsPresent" BOOLEAN NOT NULL DEFAULT false,
    "line1" TEXT,
    "line2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "country" TEXT,
    "postalCode" TEXT,

    CONSTRAINT "onboarding_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_experience" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "jobTitle" TEXT NOT NULL,
    "employmentType" TEXT,
    "department" TEXT,
    "workLocation" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "lastSalaryEnc" TEXT,
    "reasonForLeaving" TEXT,
    "managerName" TEXT,
    "managerContact" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "onboarding_experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_documents" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "category" "OnboardingDocCategory" NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 1,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "OnboardingDocStatus" NOT NULL DEFAULT 'UPLOADED',
    "reviewNote" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_joining_details" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "proposedJoiningDate" TIMESTAMP(3),
    "preferredJoiningDate" TIMESTAMP(3),
    "noticePeriod" TEXT,
    "employmentStatus" TEXT,
    "noticeBuyout" TEXT,
    "relocationRequired" BOOLEAN,
    "preferredLocation" TEXT,
    "comments" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_joining_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_activity_logs" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "fromStatus" "OnboardingStatus",
    "toStatus" "OnboardingStatus",
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_review_comments" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "section" TEXT,
    "comment" TEXT NOT NULL,
    "internal" BOOLEAN NOT NULL DEFAULT true,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_review_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_submissions" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_impressions" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "visitorKey" TEXT NOT NULL,
    "countedTotal" BOOLEAN NOT NULL DEFAULT true,
    "isUnique" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_impressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "employee_onboarding_referenceId_key" ON "employee_onboarding"("referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_onboarding_applicationId_key" ON "employee_onboarding"("applicationId");

-- CreateIndex
CREATE INDEX "employee_onboarding_employerId_status_idx" ON "employee_onboarding"("employerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_invitation_tokens_tokenHash_key" ON "onboarding_invitation_tokens"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_invitation_tokens_sessionHash_key" ON "onboarding_invitation_tokens"("sessionHash");

-- CreateIndex
CREATE INDEX "onboarding_invitation_tokens_onboardingId_idx" ON "onboarding_invitation_tokens"("onboardingId");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_personal_details_onboardingId_key" ON "onboarding_personal_details"("onboardingId");

-- CreateIndex
CREATE INDEX "onboarding_family_members_onboardingId_idx" ON "onboarding_family_members"("onboardingId");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_addresses_onboardingId_type_key" ON "onboarding_addresses"("onboardingId", "type");

-- CreateIndex
CREATE INDEX "onboarding_experience_onboardingId_idx" ON "onboarding_experience"("onboardingId");

-- CreateIndex
CREATE INDEX "onboarding_documents_onboardingId_category_idx" ON "onboarding_documents"("onboardingId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_joining_details_onboardingId_key" ON "onboarding_joining_details"("onboardingId");

-- CreateIndex
CREATE INDEX "onboarding_activity_logs_onboardingId_createdAt_idx" ON "onboarding_activity_logs"("onboardingId", "createdAt");

-- CreateIndex
CREATE INDEX "onboarding_review_comments_onboardingId_idx" ON "onboarding_review_comments"("onboardingId");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_submissions_referenceNumber_key" ON "onboarding_submissions"("referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_submissions_onboardingId_version_key" ON "onboarding_submissions"("onboardingId", "version");

-- CreateIndex
CREATE INDEX "job_impressions_jobId_createdAt_idx" ON "job_impressions"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "job_impressions_jobId_visitorKey_idx" ON "job_impressions"("jobId", "visitorKey");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_jobCode_key" ON "jobs"("jobCode");

-- CreateIndex
CREATE UNIQUE INDEX "applications_aiSessionId_key" ON "applications"("aiSessionId");

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_aiSessionId_fkey" FOREIGN KEY ("aiSessionId") REFERENCES "ai_interview_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interviews" ADD CONSTRAINT "ai_interviews_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_onboarding" ADD CONSTRAINT "employee_onboarding_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_onboarding" ADD CONSTRAINT "employee_onboarding_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_onboarding" ADD CONSTRAINT "employee_onboarding_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "employer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_invitation_tokens" ADD CONSTRAINT "onboarding_invitation_tokens_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_personal_details" ADD CONSTRAINT "onboarding_personal_details_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_family_members" ADD CONSTRAINT "onboarding_family_members_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_addresses" ADD CONSTRAINT "onboarding_addresses_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_experience" ADD CONSTRAINT "onboarding_experience_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_documents" ADD CONSTRAINT "onboarding_documents_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_joining_details" ADD CONSTRAINT "onboarding_joining_details_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_activity_logs" ADD CONSTRAINT "onboarding_activity_logs_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_review_comments" ADD CONSTRAINT "onboarding_review_comments_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_submissions" ADD CONSTRAINT "onboarding_submissions_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "employee_onboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_impressions" ADD CONSTRAINT "job_impressions_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

