-- CreateEnum
CREATE TYPE "CourseStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ClassStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AdmissionStatus" AS ENUM ('NOT_OPEN', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "LessonMode" AS ENUM ('ONLINE', 'IN_PERSON');

-- CreateEnum
CREATE TYPE "SeatDisplay" AS ENUM ('EXACT', 'STATUS_ONLY');

-- CreateEnum
CREATE TYPE "CompletionMode" AS ENUM ('RESULTS_ONLY', 'MATERIALS_AND_RESULTS');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'WAITLISTED', 'INVITED', 'ENROLLED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApplicationTokenPurpose" AS ENUM ('VERIFY', 'ACCESS');

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'INVITED', 'WITHDRAWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "InvitationSource" AS ENUM ('APPLICATION', 'DIRECT', 'WAITLIST', 'EXISTING_STUDENT', 'REJOIN');

-- CreateEnum
CREATE TYPE "InvitationDeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'RETRYING', 'FAILED');

-- CreateEnum
CREATE TYPE "SeatHoldStatus" AS ENUM ('HELD', 'CONSUMED', 'RELEASED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'PAUSED', 'TRANSFERRED', 'WITHDRAWN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AgeBand" AS ENUM ('SELF_CONSENT_ELIGIBLE', 'GUARDIAN_REQUIRED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('ADMISSION_TERMS', 'PRIVACY', 'MARKETING', 'CLASS_ENROLMENT', 'GUARDIAN_ENROLMENT');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('GRANTED', 'REVOKED', 'DENIED');

-- AlterEnum
ALTER TYPE "MediaPurpose" ADD VALUE 'CLASS_IMAGE';

-- CreateTable
CREATE TABLE "CodeCounter" (
    "workspaceId" TEXT NOT NULL,
    "series" VARCHAR(8) NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CodeCounter_pkey" PRIMARY KEY ("workspaceId","series")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "normalizedName" VARCHAR(150) NOT NULL,
    "searchText" VARCHAR(400) NOT NULL,
    "description" VARCHAR(5000),
    "status" "CourseStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "archivedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Classroom" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "normalizedName" VARCHAR(150) NOT NULL,
    "searchText" VARCHAR(600) NOT NULL,
    "description" VARCHAR(5000),
    "imageAssetId" TEXT,
    "capacity" INTEGER NOT NULL,
    "mode" "LessonMode" NOT NULL,
    "location" VARCHAR(300),
    "meetingUrlCipher" BYTEA,
    "meetingUrlKeyVer" INTEGER,
    "expectedStart" DATE,
    "expectedEnd" DATE,
    "baseFee" BIGINT NOT NULL DEFAULT 0,
    "timezone" VARCHAR(64) NOT NULL,
    "status" "ClassStatus" NOT NULL DEFAULT 'DRAFT',
    "admissionStatus" "AdmissionStatus" NOT NULL DEFAULT 'NOT_OPEN',
    "admissionOpensAt" TIMESTAMPTZ,
    "admissionClosesAt" TIMESTAMPTZ,
    "publicEnabled" BOOLEAN NOT NULL DEFAULT false,
    "seatDisplay" "SeatDisplay" NOT NULL DEFAULT 'STATUS_ONLY',
    "showFee" BOOLEAN NOT NULL DEFAULT false,
    "completionMode" "CompletionMode",
    "completedAt" TIMESTAMPTZ,
    "archivedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Classroom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPrivateNote" (
    "classId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "body" VARCHAR(5000) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClassPrivateNote_pkey" PRIMARY KEY ("classId")
);

-- CreateTable
CREATE TABLE "AdmissionFormVersion" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdmissionFormVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "formVersionId" TEXT NOT NULL,
    "code" VARCHAR(20),
    "userId" TEXT,
    "emailNormalized" VARCHAR(254) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "phoneE164" VARCHAR(16) NOT NULL,
    "chineseName" VARCHAR(50),
    "birthDate" DATE,
    "level" VARCHAR(20),
    "goals" VARCHAR(1000),
    "experience" VARCHAR(1000),
    "availability" VARCHAR(500),
    "questions" VARCHAR(1000),
    "customAnswers" JSONB,
    "searchText" VARCHAR(600) NOT NULL,
    "privacyVersion" VARCHAR(50) NOT NULL,
    "termsAcceptedAt" TIMESTAMPTZ NOT NULL,
    "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "locale" VARCHAR(10) NOT NULL DEFAULT 'vi',
    "status" "ApplicationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "verifiedAt" TIMESTAMPTZ,
    "submittedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ,
    "reviewedById" TEXT,
    "publicReason" VARCHAR(1000),
    "internalReason" VARCHAR(1000),
    "privateNote" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "payload" JSONB NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationToken" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "purpose" "ApplicationTokenPurpose" NOT NULL,
    "tokenHash" VARCHAR(64),
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "lastSentAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "positionKey" BIGINT NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "applicationId" TEXT,
    "waitlistEntryId" TEXT,
    "replacesId" TEXT,
    "code" VARCHAR(20) NOT NULL,
    "source" "InvitationSource" NOT NULL,
    "emailNormalized" VARCHAR(254) NOT NULL,
    "recipientName" VARCHAR(100),
    "userId" TEXT,
    "message" VARCHAR(1000),
    "feeSnapshot" BIGINT NOT NULL,
    "feeReason" VARCHAR(1000),
    "waitlistBypassReason" VARCHAR(1000),
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "issuedAt" TIMESTAMPTZ NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "tokenHash" VARCHAR(64),
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "tokenUsedAt" TIMESTAMPTZ,
    "manualResendCount" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMPTZ,
    "deliveryStatus" "InvitationDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "acceptedAt" TIMESTAMPTZ,
    "endedAt" TIMESTAMPTZ,
    "endReason" VARCHAR(1000),
    "issuedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatHold" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "invitationId" TEXT,
    "transferId" TEXT,
    "personKey" VARCHAR(300) NOT NULL,
    "emailNormalized" VARCHAR(254) NOT NULL,
    "userId" TEXT,
    "status" "SeatHoldStatus" NOT NULL DEFAULT 'HELD',
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "endedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeatHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceStudent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT,
    "code" VARCHAR(20) NOT NULL,
    "joinedAt" TIMESTAMPTZ NOT NULL,
    "anonymizedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceStudent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "invitationId" TEXT,
    "status" "MembershipStatus" NOT NULL,
    "keepSeat" BOOLEAN NOT NULL DEFAULT false,
    "alias" VARCHAR(100),
    "joinedAt" TIMESTAMPTZ NOT NULL,
    "endedAt" TIMESTAMPTZ,
    "completionMode" "CompletionMode",
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipChange" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "fromStatus" "MembershipStatus",
    "toStatus" "MembershipStatus" NOT NULL,
    "keepSeat" BOOLEAN NOT NULL DEFAULT false,
    "reason" VARCHAR(1000),
    "source" VARCHAR(50) NOT NULL,
    "effectiveAt" TIMESTAMPTZ NOT NULL,
    "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,

    CONSTRAINT "MembershipChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompletionSnapshot" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ NOT NULL,
    "mode" "CompletionMode" NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompletionSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receivable" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "originalFee" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'VND',
    "feeReason" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgeAssessment" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "applicationId" TEXT,
    "band" "AgeBand" NOT NULL,
    "policyVersion" VARCHAR(50) NOT NULL,
    "method" VARCHAR(30) NOT NULL DEFAULT 'SELF_DECLARED',
    "assessedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgeAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "applicationId" TEXT,
    "invitationId" TEXT,
    "purpose" "ConsentPurpose" NOT NULL,
    "policyVersion" VARCHAR(50) NOT NULL,
    "status" "ConsentStatus" NOT NULL,
    "guardianName" VARCHAR(100),
    "guardianContactCipher" BYTEA,
    "guardianRelationship" VARCHAR(50),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "category" VARCHAR(30) NOT NULL,
    "kind" VARCHAR(100) NOT NULL,
    "targetType" VARCHAR(50) NOT NULL,
    "targetId" VARCHAR(191) NOT NULL,
    "params" JSONB,
    "outboxEventId" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Course_workspaceId_status_normalizedName_idx" ON "Course"("workspaceId", "status", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "Course_workspaceId_id_key" ON "Course"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Course_workspaceId_code_key" ON "Course"("workspaceId", "code");

-- CreateIndex
CREATE INDEX "Classroom_workspaceId_courseId_status_idx" ON "Classroom"("workspaceId", "courseId", "status");

-- CreateIndex
CREATE INDEX "Classroom_workspaceId_status_admissionStatus_idx" ON "Classroom"("workspaceId", "status", "admissionStatus");

-- CreateIndex
CREATE INDEX "Classroom_imageAssetId_idx" ON "Classroom"("imageAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Classroom_workspaceId_id_key" ON "Classroom"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Classroom_workspaceId_code_key" ON "Classroom"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ClassPrivateNote_workspaceId_classId_key" ON "ClassPrivateNote"("workspaceId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "AdmissionFormVersion_workspaceId_id_key" ON "AdmissionFormVersion"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AdmissionFormVersion_workspaceId_classId_version_key" ON "AdmissionFormVersion"("workspaceId", "classId", "version");

-- CreateIndex
CREATE INDEX "Application_workspaceId_classId_status_submittedAt_idx" ON "Application"("workspaceId", "classId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "Application_workspaceId_classId_emailNormalized_idx" ON "Application"("workspaceId", "classId", "emailNormalized");

-- CreateIndex
CREATE INDEX "Application_workspaceId_formVersionId_idx" ON "Application"("workspaceId", "formVersionId");

-- CreateIndex
CREATE INDEX "Application_userId_idx" ON "Application"("userId");

-- CreateIndex
CREATE INDEX "Application_status_submittedAt_idx" ON "Application"("status", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_workspaceId_id_key" ON "Application"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Application_workspaceId_code_key" ON "Application"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationRevision_workspaceId_applicationId_revision_key" ON "ApplicationRevision"("workspaceId", "applicationId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationToken_tokenHash_key" ON "ApplicationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ApplicationToken_expiresAt_idx" ON "ApplicationToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationToken_workspaceId_applicationId_purpose_key" ON "ApplicationToken"("workspaceId", "applicationId", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_applicationId_key" ON "WaitlistEntry"("applicationId");

-- CreateIndex
CREATE INDEX "WaitlistEntry_workspaceId_classId_status_positionKey_idx" ON "WaitlistEntry"("workspaceId", "classId", "status", "positionKey");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_workspaceId_id_key" ON "WaitlistEntry"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_workspaceId_applicationId_key" ON "WaitlistEntry"("workspaceId", "applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_replacesId_key" ON "Invitation"("replacesId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_workspaceId_classId_status_expiresAt_idx" ON "Invitation"("workspaceId", "classId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "Invitation_workspaceId_classId_emailNormalized_status_idx" ON "Invitation"("workspaceId", "classId", "emailNormalized", "status");

-- CreateIndex
CREATE INDEX "Invitation_workspaceId_applicationId_idx" ON "Invitation"("workspaceId", "applicationId");

-- CreateIndex
CREATE INDEX "Invitation_status_expiresAt_idx" ON "Invitation"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Invitation_emailNormalized_status_idx" ON "Invitation"("emailNormalized", "status");

-- CreateIndex
CREATE INDEX "Invitation_userId_idx" ON "Invitation"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_workspaceId_id_key" ON "Invitation"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_workspaceId_code_key" ON "Invitation"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "SeatHold_invitationId_key" ON "SeatHold"("invitationId");

-- CreateIndex
CREATE UNIQUE INDEX "SeatHold_transferId_key" ON "SeatHold"("transferId");

-- CreateIndex
CREATE INDEX "SeatHold_workspaceId_classId_status_expiresAt_idx" ON "SeatHold"("workspaceId", "classId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "SeatHold_workspaceId_status_expiresAt_idx" ON "SeatHold"("workspaceId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SeatHold_workspaceId_id_key" ON "SeatHold"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SeatHold_workspaceId_invitationId_key" ON "SeatHold"("workspaceId", "invitationId");

-- CreateIndex
CREATE INDEX "WorkspaceStudent_userId_idx" ON "WorkspaceStudent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceStudent_workspaceId_id_key" ON "WorkspaceStudent"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceStudent_workspaceId_userId_key" ON "WorkspaceStudent"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceStudent_workspaceId_code_key" ON "WorkspaceStudent"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_invitationId_key" ON "Membership"("invitationId");

-- CreateIndex
CREATE INDEX "Membership_workspaceId_classId_status_idx" ON "Membership"("workspaceId", "classId", "status");

-- CreateIndex
CREATE INDEX "Membership_workspaceId_studentId_status_idx" ON "Membership"("workspaceId", "studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_workspaceId_id_key" ON "Membership"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_workspaceId_invitationId_key" ON "Membership"("workspaceId", "invitationId");

-- CreateIndex
CREATE INDEX "MembershipChange_workspaceId_membershipId_effectiveAt_idx" ON "MembershipChange"("workspaceId", "membershipId", "effectiveAt");

-- CreateIndex
CREATE INDEX "CompletionSnapshot_workspaceId_membershipId_completedAt_idx" ON "CompletionSnapshot"("workspaceId", "membershipId", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_workspaceId_id_key" ON "Receivable"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_workspaceId_membershipId_key" ON "Receivable"("workspaceId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_workspaceId_code_key" ON "Receivable"("workspaceId", "code");

-- CreateIndex
CREATE INDEX "AgeAssessment_userId_assessedAt_idx" ON "AgeAssessment"("userId", "assessedAt");

-- CreateIndex
CREATE INDEX "AgeAssessment_applicationId_idx" ON "AgeAssessment"("applicationId");

-- CreateIndex
CREATE INDEX "ConsentRecord_userId_purpose_createdAt_idx" ON "ConsentRecord"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "ConsentRecord_applicationId_idx" ON "ConsentRecord"("applicationId");

-- CreateIndex
CREATE INDEX "ConsentRecord_invitationId_idx" ON "ConsentRecord"("invitationId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_outboxEventId_userId_kind_key" ON "Notification"("outboxEventId", "userId", "kind");

-- AddForeignKey
ALTER TABLE "CodeCounter" ADD CONSTRAINT "CodeCounter_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classroom" ADD CONSTRAINT "Classroom_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classroom" ADD CONSTRAINT "Classroom_workspaceId_courseId_fkey" FOREIGN KEY ("workspaceId", "courseId") REFERENCES "Course"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classroom" ADD CONSTRAINT "Classroom_imageAssetId_fkey" FOREIGN KEY ("imageAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPrivateNote" ADD CONSTRAINT "ClassPrivateNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPrivateNote" ADD CONSTRAINT "ClassPrivateNote_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionFormVersion" ADD CONSTRAINT "AdmissionFormVersion_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionFormVersion" ADD CONSTRAINT "AdmissionFormVersion_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_workspaceId_formVersionId_fkey" FOREIGN KEY ("workspaceId", "formVersionId") REFERENCES "AdmissionFormVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationRevision" ADD CONSTRAINT "ApplicationRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationRevision" ADD CONSTRAINT "ApplicationRevision_workspaceId_applicationId_fkey" FOREIGN KEY ("workspaceId", "applicationId") REFERENCES "Application"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationToken" ADD CONSTRAINT "ApplicationToken_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationToken" ADD CONSTRAINT "ApplicationToken_workspaceId_applicationId_fkey" FOREIGN KEY ("workspaceId", "applicationId") REFERENCES "Application"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_workspaceId_applicationId_fkey" FOREIGN KEY ("workspaceId", "applicationId") REFERENCES "Application"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_applicationId_fkey" FOREIGN KEY ("workspaceId", "applicationId") REFERENCES "Application"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_waitlistEntryId_fkey" FOREIGN KEY ("workspaceId", "waitlistEntryId") REFERENCES "WaitlistEntry"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatHold" ADD CONSTRAINT "SeatHold_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatHold" ADD CONSTRAINT "SeatHold_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatHold" ADD CONSTRAINT "SeatHold_workspaceId_invitationId_fkey" FOREIGN KEY ("workspaceId", "invitationId") REFERENCES "Invitation"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceStudent" ADD CONSTRAINT "WorkspaceStudent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceStudent" ADD CONSTRAINT "WorkspaceStudent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_studentId_fkey" FOREIGN KEY ("workspaceId", "studentId") REFERENCES "WorkspaceStudent"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_invitationId_fkey" FOREIGN KEY ("workspaceId", "invitationId") REFERENCES "Invitation"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipChange" ADD CONSTRAINT "MembershipChange_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipChange" ADD CONSTRAINT "MembershipChange_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompletionSnapshot" ADD CONSTRAINT "CompletionSnapshot_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompletionSnapshot" ADD CONSTRAINT "CompletionSnapshot_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgeAssessment" ADD CONSTRAINT "AgeAssessment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===========================================================================
-- M02 — ràng buộc, trigger, RLS, GRANT viết tay (Prisma không biểu diễn được).
-- Thiết kế: docs/02-tong-quan/m02-thiet-ke-chi-tiet.md mục 6; ADR 0004.
-- Ngữ cảnh: app.actor_role ∈ TEACHER | STUDENT | SYSTEM | PUBLIC_ADMISSION |
-- APPLICANT | INVITATION_ACCEPT; app.workspace_id, app.user_id, app.user_email,
-- app.application_id do service đặt sau khi xác thực/kiểm tra quyền.
-- ===========================================================================

-- --- Partial unique (bất biến) ---------------------------------------------
CREATE UNIQUE INDEX "course_name_live" ON "Course" ("workspaceId", "normalizedName") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "class_name_live" ON "Classroom" ("workspaceId", "courseId", "normalizedName") WHERE "status" IN ('DRAFT', 'ACTIVE');
CREATE UNIQUE INDEX "application_email_open" ON "Application" ("workspaceId", "classId", "emailNormalized") WHERE "status" IN ('UNVERIFIED', 'PENDING', 'WAITLISTED', 'INVITED');
CREATE UNIQUE INDEX "application_user_open" ON "Application" ("workspaceId", "classId", "userId") WHERE "userId" IS NOT NULL AND "status" IN ('UNVERIFIED', 'PENDING', 'WAITLISTED', 'INVITED');
CREATE UNIQUE INDEX "invitation_email_pending" ON "Invitation" ("workspaceId", "classId", "emailNormalized") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "invitation_user_pending" ON "Invitation" ("workspaceId", "classId", "userId") WHERE "userId" IS NOT NULL AND "status" = 'PENDING';
CREATE UNIQUE INDEX "seat_hold_person_live" ON "SeatHold" ("workspaceId", "classId", "personKey") WHERE "status" = 'HELD';
CREATE UNIQUE INDEX "membership_live" ON "Membership" ("workspaceId", "classId", "studentId") WHERE "status" IN ('ACTIVE', 'PAUSED');

-- --- CHECK -------------------------------------------------------------------
ALTER TABLE "CodeCounter" ADD CONSTRAINT "code_counter_series" CHECK ("series" IN ('KH', 'L', 'DK', 'LM', 'HV', 'HP') AND "nextValue" >= 1);
ALTER TABLE "Course" ADD CONSTRAINT "course_name_length" CHECK (char_length(btrim("name")) BETWEEN 2 AND 150);
ALTER TABLE "Classroom"
  ADD CONSTRAINT "class_name_length" CHECK (char_length(btrim("name")) BETWEEN 2 AND 150),
  ADD CONSTRAINT "class_capacity_range" CHECK ("capacity" BETWEEN 1 AND 100),
  ADD CONSTRAINT "class_base_fee_nonnegative" CHECK ("baseFee" >= 0),
  ADD CONSTRAINT "class_expected_dates" CHECK ("expectedEnd" IS NULL OR "expectedStart" IS NULL OR "expectedEnd" >= "expectedStart"),
  ADD CONSTRAINT "class_admission_window" CHECK ("admissionClosesAt" IS NULL OR "admissionOpensAt" IS NULL OR "admissionClosesAt" > "admissionOpensAt"),
  ADD CONSTRAINT "class_meeting_url_online" CHECK ("meetingUrlCipher" IS NULL OR "mode" = 'ONLINE'),
  ADD CONSTRAINT "class_completed_fields" CHECK (("status" IN ('COMPLETED', 'ARCHIVED')) = ("completedAt" IS NOT NULL));
ALTER TABLE "Application"
  ADD CONSTRAINT "application_email_normalized" CHECK ("emailNormalized" = lower(btrim("emailNormalized"))),
  ADD CONSTRAINT "application_reject_reason" CHECK ("status" <> 'REJECTED' OR "internalReason" IS NOT NULL),
  ADD CONSTRAINT "application_code_when_verified" CHECK ("status" = 'UNVERIFIED' OR "status" = 'CANCELLED' OR "code" IS NOT NULL),
  ADD CONSTRAINT "application_level" CHECK ("level" IS NULL OR "level" IN ('BEGINNER','BASIC','HSK1','HSK2','HSK3','HSK4','HSK5','HSK6','ADVANCED','HSK7_9','UNKNOWN','OTHER'));
ALTER TABLE "Invitation"
  ADD CONSTRAINT "invitation_email_normalized" CHECK ("emailNormalized" = lower(btrim("emailNormalized"))),
  ADD CONSTRAINT "invitation_fee_nonnegative" CHECK ("feeSnapshot" >= 0),
  ADD CONSTRAINT "invitation_expiry_after_issue" CHECK ("expiresAt" > "issuedAt"),
  ADD CONSTRAINT "invitation_resend_range" CHECK ("manualResendCount" BETWEEN 0 AND 3),
  ADD CONSTRAINT "invitation_revoke_reason" CHECK ("status" <> 'REVOKED' OR "endReason" IS NOT NULL);
ALTER TABLE "SeatHold"
  ADD CONSTRAINT "seat_hold_one_source" CHECK (num_nonnulls("invitationId", "transferId") = 1),
  ADD CONSTRAINT "seat_hold_person_key" CHECK ("personKey" ~ '^(u|e):.+$');
ALTER TABLE "Membership" ADD CONSTRAINT "membership_keep_seat_paused" CHECK ("keepSeat" = false OR "status" = 'PAUSED');
ALTER TABLE "Receivable"
  ADD CONSTRAINT "receivable_fee_nonnegative" CHECK ("originalFee" >= 0),
  ADD CONSTRAINT "receivable_currency" CHECK ("currency" = 'VND');
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "consent_subject" CHECK (num_nonnulls("userId", "applicationId", "invitationId") >= 1);
ALTER TABLE "AgeAssessment" ADD CONSTRAINT "age_assessment_subject" CHECK (num_nonnulls("userId", "applicationId") >= 1);

-- --- Cột bất biến ------------------------------------------------------------
CREATE OR REPLACE FUNCTION m02_guard_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE col text;
BEGIN
  FOREACH col IN ARRAY TG_ARGV LOOP
    IF (to_jsonb(OLD) -> col) IS DISTINCT FROM (to_jsonb(NEW) -> col)
       AND (to_jsonb(OLD) -> col) <> 'null'::jsonb THEN
      RAISE EXCEPTION 'M02_IMMUTABLE_COLUMN %.%', TG_TABLE_NAME, col USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

CREATE TRIGGER course_immutable BEFORE UPDATE ON "Course" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'code', 'createdById');
CREATE TRIGGER class_immutable BEFORE UPDATE ON "Classroom" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'code', 'createdById');
CREATE TRIGGER form_version_immutable BEFORE UPDATE ON "AdmissionFormVersion" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'version', 'config');
CREATE TRIGGER application_immutable BEFORE UPDATE ON "Application" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'formVersionId', 'code', 'emailNormalized', 'submittedAt');
CREATE TRIGGER invitation_immutable BEFORE UPDATE ON "Invitation" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'code', 'emailNormalized', 'feeSnapshot', 'issuedAt', 'expiresAt', 'source', 'issuedById');
CREATE TRIGGER seat_hold_immutable BEFORE UPDATE ON "SeatHold" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'invitationId', 'transferId', 'expiresAt', 'emailNormalized');
CREATE TRIGGER workspace_student_immutable BEFORE UPDATE ON "WorkspaceStudent" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'code', 'joinedAt');
CREATE TRIGGER membership_immutable BEFORE UPDATE ON "Membership" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'studentId', 'invitationId', 'joinedAt');

-- --- Nhất quán chéo thực thể (hoãn tới cuối transaction) --------------------
CREATE OR REPLACE FUNCTION m02_check_links() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Application' THEN
    IF NOT EXISTS (SELECT 1 FROM "AdmissionFormVersion" f WHERE f.id = NEW."formVersionId" AND f."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH application.formVersion' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'WaitlistEntry' THEN
    IF NOT EXISTS (SELECT 1 FROM "Application" a WHERE a.id = NEW."applicationId" AND a."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH waitlist.application' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Invitation' THEN
    IF NEW."applicationId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Application" a WHERE a.id = NEW."applicationId" AND a."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH invitation.application' USING ERRCODE = '23514';
    END IF;
    IF NEW."waitlistEntryId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WaitlistEntry" w WHERE w.id = NEW."waitlistEntryId" AND w."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH invitation.waitlist' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'SeatHold' THEN
    IF NEW."invitationId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Invitation" i WHERE i.id = NEW."invitationId" AND i."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH seatHold.invitation' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Membership' THEN
    IF NEW."invitationId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Invitation" i WHERE i.id = NEW."invitationId" AND i."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M02_LINK_MISMATCH membership.invitation' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER application_links AFTER INSERT OR UPDATE ON "Application" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m02_check_links();
CREATE CONSTRAINT TRIGGER waitlist_links AFTER INSERT OR UPDATE ON "WaitlistEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m02_check_links();
CREATE CONSTRAINT TRIGGER invitation_links AFTER INSERT OR UPDATE ON "Invitation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m02_check_links();
CREATE CONSTRAINT TRIGGER seat_hold_links AFTER INSERT OR UPDATE ON "SeatHold" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m02_check_links();
CREATE CONSTRAINT TRIGGER membership_links AFTER INSERT OR UPDATE ON "Membership" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m02_check_links();

-- --- RLS: bảng tenant ---------------------------------------------------------
-- Ghi theo workspace: giáo viên chủ sở hữu, worker (SYSTEM có workspace) và
-- coordinator nhận lời (INVITATION_ACCEPT) — workspace luôn do server đặt.
CREATE OR REPLACE FUNCTION m02_workspace_writer() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT current_setting('app.workspace_id', true) <> ''
     AND current_setting('app.actor_role', true) IN ('TEACHER', 'SYSTEM', 'INVITATION_ACCEPT')
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['CodeCounter','Course','Classroom','ClassPrivateNote','AdmissionFormVersion',
    'Application','ApplicationRevision','ApplicationToken','WaitlistEntry','Invitation','SeatHold',
    'WorkspaceStudent','Membership','MembershipChange','CompletionSnapshot','Receivable'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND m02_workspace_writer()) WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND m02_workspace_writer())',
      lower(t) || '_workspace', t);
  END LOOP;
END $$;

-- Ghi chú riêng của lớp: chỉ giáo viên (không cho ngữ cảnh khác đọc).
DROP POLICY "classprivatenote_workspace" ON "ClassPrivateNote";
CREATE POLICY "class_note_teacher" ON "ClassPrivateNote" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER')
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER');

-- Worker quét xuyên workspace (lời mời hết hạn, đơn chưa xác minh): chỉ đọc.
CREATE POLICY "invitation_system_scan" ON "Invitation" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');
CREATE POLICY "application_system_scan" ON "Application" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');

-- Khách gửi đơn (PUBLIC_ADMISSION): đọc dữ liệu cần kiểm tra trong workspace
-- đã resolve từ slug; chỉ chèn đơn UNVERIFIED và bản ghi kèm theo.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Course','Classroom','AdmissionFormVersion','Application','WaitlistEntry',
    'SeatHold','Membership','WorkspaceStudent'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (current_setting(''app.actor_role'', true) = ''PUBLIC_ADMISSION'' AND "workspaceId" = current_setting(''app.workspace_id'', true))',
      lower(t) || '_public_read', t);
  END LOOP;
END $$;
CREATE POLICY "application_public_insert" ON "Application" FOR INSERT
WITH CHECK (current_setting('app.actor_role', true) = 'PUBLIC_ADMISSION'
  AND "workspaceId" = current_setting('app.workspace_id', true) AND "status" = 'UNVERIFIED' AND "userId" IS NULL);
CREATE POLICY "application_revision_public_insert" ON "ApplicationRevision" FOR INSERT
WITH CHECK (current_setting('app.actor_role', true) = 'PUBLIC_ADMISSION' AND "workspaceId" = current_setting('app.workspace_id', true));
CREATE POLICY "application_token_public" ON "ApplicationToken" FOR ALL
USING (current_setting('app.actor_role', true) = 'PUBLIC_ADMISSION' AND "workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'PUBLIC_ADMISSION' AND "workspaceId" = current_setting('app.workspace_id', true));

-- Người nộp đơn đã xác thực bằng liên kết email (APPLICANT): đúng một đơn.
CREATE POLICY "application_applicant" ON "Application" FOR ALL
USING (current_setting('app.actor_role', true) = 'APPLICANT' AND id = current_setting('app.application_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'APPLICANT' AND id = current_setting('app.application_id', true));
CREATE POLICY "application_revision_applicant" ON "ApplicationRevision" FOR ALL
USING (current_setting('app.actor_role', true) = 'APPLICANT' AND "applicationId" = current_setting('app.application_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'APPLICANT' AND "applicationId" = current_setting('app.application_id', true));
CREATE POLICY "waitlist_applicant_read" ON "WaitlistEntry" FOR SELECT
USING (current_setting('app.actor_role', true) = 'APPLICANT' AND "workspaceId" = current_setting('app.workspace_id', true));
CREATE POLICY "classroom_applicant_read" ON "Classroom" FOR SELECT
USING (current_setting('app.actor_role', true) = 'APPLICANT' AND "workspaceId" = current_setting('app.workspace_id', true));
CREATE POLICY "form_version_applicant_read" ON "AdmissionFormVersion" FOR SELECT
USING (current_setting('app.actor_role', true) = 'APPLICANT' AND "workspaceId" = current_setting('app.workspace_id', true));

-- Học viên: chỉ đọc dữ liệu của chính mình.
CREATE POLICY "application_student_read" ON "Application" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND "userId" = current_setting('app.user_id', true));
CREATE POLICY "invitation_student_read" ON "Invitation" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND (
  "userId" = current_setting('app.user_id', true)
  OR "emailNormalized" = current_setting('app.user_email', true)));
CREATE POLICY "workspace_student_self" ON "WorkspaceStudent" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND "userId" = current_setting('app.user_id', true));
CREATE POLICY "membership_student_self" ON "Membership" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND "studentId" IN (
  SELECT ws.id FROM "WorkspaceStudent" ws WHERE ws."userId" = current_setting('app.user_id', true)));
CREATE POLICY "receivable_student_self" ON "Receivable" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND "membershipId" IN (SELECT m.id FROM "Membership" m));
CREATE POLICY "waitlist_student_read" ON "WaitlistEntry" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND "classId" IN (
  SELECT a."classId" FROM "Application" a));
CREATE POLICY "classroom_student_read" ON "Classroom" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND (
  id IN (SELECT m."classId" FROM "Membership" m)
  OR id IN (SELECT i."classId" FROM "Invitation" i)
  OR id IN (SELECT a."classId" FROM "Application" a)));
CREATE POLICY "course_student_read" ON "Course" FOR SELECT
USING (current_setting('app.actor_role', true) = 'STUDENT' AND id IN (SELECT c."courseId" FROM "Classroom" c));

-- Workspace (M01): cho phép đọc + khóa FOR UPDATE trong ngữ cảnh đã resolve,
-- không cho sửa dữ liệu workspace ngoài chủ sở hữu/Admin.
CREATE POLICY "workspace_m02_context_select" ON "Workspace" FOR SELECT
USING (id = current_setting('app.workspace_id', true)
  AND current_setting('app.actor_role', true) IN ('SYSTEM', 'INVITATION_ACCEPT', 'PUBLIC_ADMISSION', 'APPLICANT'));
CREATE POLICY "workspace_m02_context_lock" ON "Workspace" FOR UPDATE
USING (id = current_setting('app.workspace_id', true)
  AND current_setting('app.actor_role', true) IN ('SYSTEM', 'INVITATION_ACCEPT', 'PUBLIC_ADMISSION', 'APPLICANT'))
WITH CHECK (false);

-- --- RLS: bảng theo người dùng -------------------------------------------------
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" FORCE ROW LEVEL SECURITY;
CREATE POLICY "notification_owner" ON "Notification" FOR SELECT
USING ("userId" = current_setting('app.user_id', true));
CREATE POLICY "notification_owner_mark_read" ON "Notification" FOR UPDATE
USING ("userId" = current_setting('app.user_id', true))
WITH CHECK ("userId" = current_setting('app.user_id', true));
CREATE POLICY "notification_system_insert" ON "Notification" FOR INSERT
WITH CHECK (current_setting('app.actor_role', true) = 'SYSTEM');

ALTER TABLE "AgeAssessment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgeAssessment" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ConsentRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConsentRecord" FORCE ROW LEVEL SECURITY;
CREATE POLICY "age_assessment_self" ON "AgeAssessment" FOR SELECT
USING ("userId" = current_setting('app.user_id', true));
CREATE POLICY "age_assessment_insert" ON "AgeAssessment" FOR INSERT
WITH CHECK (("userId" IS NOT NULL AND "userId" = current_setting('app.user_id', true))
  OR current_setting('app.actor_role', true) IN ('PUBLIC_ADMISSION', 'INVITATION_ACCEPT', 'SYSTEM'));
CREATE POLICY "age_assessment_context_read" ON "AgeAssessment" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('INVITATION_ACCEPT', 'SYSTEM'));
CREATE POLICY "consent_self" ON "ConsentRecord" FOR SELECT
USING ("userId" = current_setting('app.user_id', true));
CREATE POLICY "consent_insert" ON "ConsentRecord" FOR INSERT
WITH CHECK (("userId" IS NOT NULL AND "userId" = current_setting('app.user_id', true))
  OR current_setting('app.actor_role', true) IN ('PUBLIC_ADMISSION', 'APPLICANT', 'INVITATION_ACCEPT', 'SYSTEM'));
CREATE POLICY "consent_context_read" ON "ConsentRecord" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('INVITATION_ACCEPT', 'SYSTEM'));

-- --- Tra cứu trước khi có ngữ cảnh (SECURITY DEFINER, search_path cố định) ----
-- Chỉ trả khóa định danh tối thiểu; service đặt ngữ cảnh rồi mới đọc dữ liệu.
-- Policy dành riêng cho role sở hữu (role chạy migration) để hàm thấy hàng khi
-- bảng FORCE RLS; role ứng dụng qllh_app không được hưởng policy này.
DO $$
BEGIN
  EXECUTE format('CREATE POLICY "workspace_owner_lookup" ON "Workspace" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "classroom_owner_lookup" ON "Classroom" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "application_token_owner_lookup" ON "ApplicationToken" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "invitation_owner_lookup" ON "Invitation" FOR SELECT TO %I USING (true)', current_user);
END $$;

CREATE OR REPLACE FUNCTION m02_public_class(p_slug text, p_class_code text)
RETURNS TABLE ("workspaceId" text, "classId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.id, c.id
  FROM "Workspace" w JOIN "Classroom" c ON c."workspaceId" = w.id
  WHERE w.slug = lower(p_slug) AND w.status = 'ACTIVE'
    AND c.code = upper(p_class_code) AND c."publicEnabled" = true AND c.status = 'ACTIVE'
$$;

CREATE OR REPLACE FUNCTION m02_application_token(p_hash text)
RETURNS TABLE ("workspaceId" text, "applicationId" text, purpose "ApplicationTokenPurpose",
  "tokenVersion" integer, "expiresAt" timestamptz, "usedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t."workspaceId", t."applicationId", t.purpose, t."tokenVersion", t."expiresAt", t."usedAt"
  FROM "ApplicationToken" t WHERE t."tokenHash" = p_hash
$$;

CREATE OR REPLACE FUNCTION m02_invitation_token(p_hash text)
RETURNS TABLE ("workspaceId" text, "invitationId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i."workspaceId", i.id FROM "Invitation" i WHERE i."tokenHash" = p_hash
$$;

REVOKE ALL ON FUNCTION m02_public_class(text, text), m02_application_token(text), m02_invitation_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m02_public_class(text, text), m02_application_token(text), m02_invitation_token(text) TO qllh_app;

-- --- GRANT ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "CodeCounter", "Course", "Classroom", "ClassPrivateNote", "AdmissionFormVersion", "Application",
  "ApplicationToken", "WaitlistEntry", "Invitation", "SeatHold", "WorkspaceStudent", "Membership",
  "Notification"
TO qllh_app;
-- Append-only: không UPDATE/DELETE bằng role ứng dụng.
GRANT SELECT, INSERT ON
  "ApplicationRevision", "MembershipChange", "CompletionSnapshot", "Receivable", "AgeAssessment", "ConsentRecord"
TO qllh_app;
