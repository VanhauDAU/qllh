-- M05 — Bài tập, bài nộp, chấm điểm (ADR 0011; thiết kế M05 mục 5, 6).
-- @rollback safe: bảng, hàm, policy mới; CHECK trên bảng cũ chỉ nới thêm mã BT/BN và siết mục đích tệp bản trước không ghi.
-- Phần 1: bảng do Prisma sinh. Phần 2: ràng buộc, bất biến, RLS, hàm.

-- CreateEnum
CREATE TYPE "AssignmentKind" AS ENUM ('VOCABULARY', 'GRAMMAR', 'LISTENING', 'SPEAKING', 'READING', 'WRITING', 'MIXED', 'OTHER');

-- CreateEnum
CREATE TYPE "AssignmentScope" AS ENUM ('CLASS', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AssignmentCloseReason" AS ENUM ('MANUAL', 'CLASS_COMPLETED');

-- CreateEnum
CREATE TYPE "AssignmentChangeKind" AS ENUM ('INITIAL', 'MINOR', 'MAJOR');

-- CreateEnum
CREATE TYPE "SubmissionForm" AS ENUM ('TEXT', 'FILE', 'LINK');

-- CreateEnum
CREATE TYPE "TargetSource" AS ENUM ('PUBLISH', 'INDIVIDUAL', 'JOINED', 'RETURNED');

-- CreateEnum
CREATE TYPE "DueChangeKind" AS ENUM ('CLASS', 'INDIVIDUAL', 'RESUBMIT');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'SUPERSEDED', 'RETAINED');

-- CreateEnum
CREATE TYPE "ResubmitStatus" AS ENUM ('OPEN', 'FULFILLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GradeMode" AS ENUM ('NUMERIC', 'FEEDBACK_ONLY', 'PASS_FAIL');

-- CreateEnum
CREATE TYPE "GradeStatus" AS ENUM ('DRAFT', 'RETURNED');

-- CreateEnum
CREATE TYPE "GradeDisputeStatus" AS ENUM ('PENDING', 'KEPT', 'CORRECTED', 'WITHDRAWN');

-- AlterEnum

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "lessonId" TEXT,
    "code" VARCHAR(20) NOT NULL,
    "kind" "AssignmentKind" NOT NULL DEFAULT 'MIXED',
    "scope" "AssignmentScope" NOT NULL DEFAULT 'CLASS',
    "status" "AssignmentStatus" NOT NULL DEFAULT 'DRAFT',
    "draftRevisionId" TEXT,
    "currentRevisionId" TEXT,
    "allowedForms" "SubmissionForm"[],
    "dueAt" TIMESTAMPTZ,
    "allowLate" BOOLEAN NOT NULL DEFAULT false,
    "draftMembershipIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scheduledPublishAt" TIMESTAMPTZ,
    "scheduledById" TEXT,
    "notifyOnPublish" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMPTZ,
    "closedAt" TIMESTAMPTZ,
    "closeReason" "AssignmentCloseReason",
    "withdrawnAt" TIMESTAMPTZ,
    "withdrawReason" VARCHAR(1000),
    "searchText" VARCHAR(400) NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL DEFAULT '',
    "body" VARCHAR(30000) NOT NULL DEFAULT '',
    "links" JSONB NOT NULL DEFAULT '[]',
    "gradeMode" "GradeMode" NOT NULL DEFAULT 'NUMERIC',
    "maxScore" DECIMAL(7,2),
    "changeKind" "AssignmentChangeKind" NOT NULL DEFAULT 'INITIAL',
    "changeNote" VARCHAR(1000),
    "publishedAt" TIMESTAMPTZ,
    "publishedById" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AssignmentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentAttachment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "caption" VARCHAR(200),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssignmentAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentTarget" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "source" "TargetSource" NOT NULL,
    "assignedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "individualDueAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,
    "revokeReason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AssignmentTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentDueChange" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "targetId" TEXT,
    "resubmitRequestId" TEXT,
    "kind" "DueChangeKind" NOT NULL,
    "fromDueAt" TIMESTAMPTZ,
    "toDueAt" TIMESTAMPTZ,
    "reason" VARCHAR(1000),
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssignmentDueChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "draftAttemptId" TEXT,
    "currentAttemptId" TEXT,
    "replacementCount" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionAttempt" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "revisionId" TEXT NOT NULL,
    "state" "AttemptStatus" NOT NULL DEFAULT 'DRAFT',
    "text" VARCHAR(20000) NOT NULL DEFAULT '',
    "links" JSONB NOT NULL DEFAULT '[]',
    "submittedAt" TIMESTAMPTZ,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "resubmitRequestId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SubmissionAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionFile" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubmissionFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResubmitRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "previousAttemptId" TEXT NOT NULL,
    "dueAt" TIMESTAMPTZ,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "ResubmitStatus" NOT NULL DEFAULT 'OPEN',
    "createdById" TEXT NOT NULL,
    "resolvedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ResubmitRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "state" "GradeStatus" NOT NULL DEFAULT 'DRAFT',
    "mode" "GradeMode" NOT NULL,
    "score" DECIMAL(7,2),
    "maxScore" DECIMAL(7,2),
    "passed" BOOLEAN,
    "feedback" VARCHAR(10000) NOT NULL DEFAULT '',
    "changeReason" VARCHAR(1000),
    "graderId" TEXT NOT NULL,
    "returnedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "GradeRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeAttachment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "gradeRevisionId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradeAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradePrivateNote" (
    "attemptId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "body" VARCHAR(5000) NOT NULL DEFAULT '',
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "GradePrivateNote_pkey" PRIMARY KEY ("attemptId")
);

-- CreateTable
CREATE TABLE "GradeDispute" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "gradeRevisionId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "status" "GradeDisputeStatus" NOT NULL DEFAULT 'PENDING',
    "response" VARCHAR(2000),
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMPTZ,
    "resultingRevisionId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "GradeDispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalEvaluation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "state" "GradeStatus" NOT NULL DEFAULT 'DRAFT',
    "score" DECIMAL(7,2),
    "maxScore" DECIMAL(7,2),
    "passed" BOOLEAN,
    "comment" VARCHAR(5000) NOT NULL DEFAULT '',
    "changeReason" VARCHAR(1000),
    "graderId" TEXT NOT NULL,
    "returnedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "FinalEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Assignment_workspaceId_classId_status_dueAt_idx" ON "Assignment"("workspaceId", "classId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "Assignment_workspaceId_lessonId_idx" ON "Assignment"("workspaceId", "lessonId");

-- CreateIndex
CREATE INDEX "Assignment_status_scheduledPublishAt_idx" ON "Assignment"("status", "scheduledPublishAt");

-- CreateIndex
CREATE INDEX "Assignment_status_dueAt_idx" ON "Assignment"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_workspaceId_id_key" ON "Assignment"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_workspaceId_code_key" ON "Assignment"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_workspaceId_draftRevisionId_key" ON "Assignment"("workspaceId", "draftRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_workspaceId_currentRevisionId_key" ON "Assignment"("workspaceId", "currentRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentRevision_workspaceId_id_key" ON "AssignmentRevision"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentRevision_workspaceId_assignmentId_number_key" ON "AssignmentRevision"("workspaceId", "assignmentId", "number");

-- CreateIndex
CREATE INDEX "AssignmentAttachment_workspaceId_versionId_idx" ON "AssignmentAttachment"("workspaceId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentAttachment_workspaceId_id_key" ON "AssignmentAttachment"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentAttachment_workspaceId_revisionId_versionId_key" ON "AssignmentAttachment"("workspaceId", "revisionId", "versionId");

-- CreateIndex
CREATE INDEX "AssignmentTarget_workspaceId_membershipId_revokedAt_idx" ON "AssignmentTarget"("workspaceId", "membershipId", "revokedAt");

-- CreateIndex
CREATE INDEX "AssignmentTarget_individualDueAt_idx" ON "AssignmentTarget"("individualDueAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentTarget_workspaceId_id_key" ON "AssignmentTarget"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentTarget_workspaceId_assignmentId_membershipId_key" ON "AssignmentTarget"("workspaceId", "assignmentId", "membershipId");

-- CreateIndex
CREATE INDEX "AssignmentDueChange_workspaceId_assignmentId_createdAt_idx" ON "AssignmentDueChange"("workspaceId", "assignmentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentDueChange_workspaceId_id_key" ON "AssignmentDueChange"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_workspaceId_id_key" ON "Submission"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_workspaceId_targetId_key" ON "Submission"("workspaceId", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_workspaceId_code_key" ON "Submission"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_workspaceId_draftAttemptId_key" ON "Submission"("workspaceId", "draftAttemptId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_workspaceId_currentAttemptId_key" ON "Submission"("workspaceId", "currentAttemptId");

-- CreateIndex
CREATE INDEX "SubmissionAttempt_workspaceId_state_submittedAt_idx" ON "SubmissionAttempt"("workspaceId", "state", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionAttempt_workspaceId_id_key" ON "SubmissionAttempt"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionAttempt_workspaceId_submissionId_number_key" ON "SubmissionAttempt"("workspaceId", "submissionId", "number");

-- CreateIndex
CREATE INDEX "SubmissionFile_workspaceId_assetId_idx" ON "SubmissionFile"("workspaceId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionFile_workspaceId_id_key" ON "SubmissionFile"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionFile_workspaceId_attemptId_assetId_key" ON "SubmissionFile"("workspaceId", "attemptId", "assetId");

-- CreateIndex
CREATE INDEX "ResubmitRequest_workspaceId_targetId_createdAt_idx" ON "ResubmitRequest"("workspaceId", "targetId", "createdAt");

-- CreateIndex
CREATE INDEX "ResubmitRequest_status_dueAt_idx" ON "ResubmitRequest"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ResubmitRequest_workspaceId_id_key" ON "ResubmitRequest"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "GradeRevision_workspaceId_state_returnedAt_idx" ON "GradeRevision"("workspaceId", "state", "returnedAt");

-- CreateIndex
CREATE UNIQUE INDEX "GradeRevision_workspaceId_id_key" ON "GradeRevision"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GradeRevision_workspaceId_attemptId_number_key" ON "GradeRevision"("workspaceId", "attemptId", "number");

-- CreateIndex
CREATE INDEX "GradeAttachment_workspaceId_assetId_idx" ON "GradeAttachment"("workspaceId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "GradeAttachment_workspaceId_id_key" ON "GradeAttachment"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GradeAttachment_workspaceId_gradeRevisionId_assetId_key" ON "GradeAttachment"("workspaceId", "gradeRevisionId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "GradePrivateNote_workspaceId_attemptId_key" ON "GradePrivateNote"("workspaceId", "attemptId");

-- CreateIndex
CREATE INDEX "GradeDispute_workspaceId_status_createdAt_idx" ON "GradeDispute"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "GradeDispute_workspaceId_gradeRevisionId_idx" ON "GradeDispute"("workspaceId", "gradeRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "GradeDispute_workspaceId_id_key" ON "GradeDispute"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinalEvaluation_workspaceId_id_key" ON "FinalEvaluation"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinalEvaluation_workspaceId_membershipId_number_key" ON "FinalEvaluation"("workspaceId", "membershipId", "number");

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_workspaceId_draftRevisionId_fkey" FOREIGN KEY ("workspaceId", "draftRevisionId") REFERENCES "AssignmentRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_workspaceId_currentRevisionId_fkey" FOREIGN KEY ("workspaceId", "currentRevisionId") REFERENCES "AssignmentRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentRevision" ADD CONSTRAINT "AssignmentRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentRevision" ADD CONSTRAINT "AssignmentRevision_workspaceId_assignmentId_fkey" FOREIGN KEY ("workspaceId", "assignmentId") REFERENCES "Assignment"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentAttachment" ADD CONSTRAINT "AssignmentAttachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentAttachment" ADD CONSTRAINT "AssignmentAttachment_workspaceId_revisionId_fkey" FOREIGN KEY ("workspaceId", "revisionId") REFERENCES "AssignmentRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentAttachment" ADD CONSTRAINT "AssignmentAttachment_workspaceId_versionId_fkey" FOREIGN KEY ("workspaceId", "versionId") REFERENCES "DocumentVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentTarget" ADD CONSTRAINT "AssignmentTarget_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentTarget" ADD CONSTRAINT "AssignmentTarget_workspaceId_assignmentId_fkey" FOREIGN KEY ("workspaceId", "assignmentId") REFERENCES "Assignment"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentTarget" ADD CONSTRAINT "AssignmentTarget_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentDueChange" ADD CONSTRAINT "AssignmentDueChange_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentDueChange" ADD CONSTRAINT "AssignmentDueChange_workspaceId_assignmentId_fkey" FOREIGN KEY ("workspaceId", "assignmentId") REFERENCES "Assignment"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentDueChange" ADD CONSTRAINT "AssignmentDueChange_workspaceId_targetId_fkey" FOREIGN KEY ("workspaceId", "targetId") REFERENCES "AssignmentTarget"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_workspaceId_targetId_fkey" FOREIGN KEY ("workspaceId", "targetId") REFERENCES "AssignmentTarget"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_workspaceId_draftAttemptId_fkey" FOREIGN KEY ("workspaceId", "draftAttemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_workspaceId_currentAttemptId_fkey" FOREIGN KEY ("workspaceId", "currentAttemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionAttempt" ADD CONSTRAINT "SubmissionAttempt_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionAttempt" ADD CONSTRAINT "SubmissionAttempt_workspaceId_submissionId_fkey" FOREIGN KEY ("workspaceId", "submissionId") REFERENCES "Submission"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionAttempt" ADD CONSTRAINT "SubmissionAttempt_workspaceId_revisionId_fkey" FOREIGN KEY ("workspaceId", "revisionId") REFERENCES "AssignmentRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionAttempt" ADD CONSTRAINT "SubmissionAttempt_workspaceId_resubmitRequestId_fkey" FOREIGN KEY ("workspaceId", "resubmitRequestId") REFERENCES "ResubmitRequest"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionFile" ADD CONSTRAINT "SubmissionFile_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionFile" ADD CONSTRAINT "SubmissionFile_workspaceId_attemptId_fkey" FOREIGN KEY ("workspaceId", "attemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionFile" ADD CONSTRAINT "SubmissionFile_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "MediaAsset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResubmitRequest" ADD CONSTRAINT "ResubmitRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResubmitRequest" ADD CONSTRAINT "ResubmitRequest_workspaceId_targetId_fkey" FOREIGN KEY ("workspaceId", "targetId") REFERENCES "AssignmentTarget"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResubmitRequest" ADD CONSTRAINT "ResubmitRequest_workspaceId_previousAttemptId_fkey" FOREIGN KEY ("workspaceId", "previousAttemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRevision" ADD CONSTRAINT "GradeRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRevision" ADD CONSTRAINT "GradeRevision_workspaceId_attemptId_fkey" FOREIGN KEY ("workspaceId", "attemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeAttachment" ADD CONSTRAINT "GradeAttachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeAttachment" ADD CONSTRAINT "GradeAttachment_workspaceId_gradeRevisionId_fkey" FOREIGN KEY ("workspaceId", "gradeRevisionId") REFERENCES "GradeRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeAttachment" ADD CONSTRAINT "GradeAttachment_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "MediaAsset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradePrivateNote" ADD CONSTRAINT "GradePrivateNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradePrivateNote" ADD CONSTRAINT "GradePrivateNote_workspaceId_attemptId_fkey" FOREIGN KEY ("workspaceId", "attemptId") REFERENCES "SubmissionAttempt"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeDispute" ADD CONSTRAINT "GradeDispute_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeDispute" ADD CONSTRAINT "GradeDispute_workspaceId_gradeRevisionId_fkey" FOREIGN KEY ("workspaceId", "gradeRevisionId") REFERENCES "GradeRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeDispute" ADD CONSTRAINT "GradeDispute_workspaceId_resultingRevisionId_fkey" FOREIGN KEY ("workspaceId", "resultingRevisionId") REFERENCES "GradeRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalEvaluation" ADD CONSTRAINT "FinalEvaluation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalEvaluation" ADD CONSTRAINT "FinalEvaluation_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Phần 2
-- ============================================================================

-- --- 2.1 Ràng buộc trên bảng cũ ----------------------------------------------
ALTER TABLE "CodeCounter" DROP CONSTRAINT "code_counter_series";
ALTER TABLE "CodeCounter" ADD CONSTRAINT "code_counter_series" CHECK (
  "series" IN ('KH', 'L', 'DK', 'LM', 'HV', 'HP', 'BV', 'TL', 'BT', 'BN') AND "nextValue" >= 1);

ALTER TABLE "MediaAsset" DROP CONSTRAINT "media_m04_ready_verified";
ALTER TABLE "MediaAsset" DROP CONSTRAINT "media_m04_workspace";
ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "media_m04_ready_verified" CHECK (
    "status" <> 'READY' OR "purpose" NOT IN ('DOCUMENT_FILE', 'DOCUMENT_THUMB', 'JOURNAL_IMAGE', 'SUBMISSION_FILE', 'GRADE_FILE')
    OR ("detectedMime" IS NOT NULL AND "bytes" IS NOT NULL AND "checksumSha256" IS NOT NULL AND "formatGroup" IS NOT NULL)) NOT VALID,
  ADD CONSTRAINT "media_m04_workspace" CHECK (
    "purpose" NOT IN ('DOCUMENT_FILE', 'DOCUMENT_THUMB', 'JOURNAL_IMAGE', 'ASSIGNMENT_FILE', 'SUBMISSION_FILE', 'TUITION_RECEIPT', 'GRADE_FILE')
    OR "workspaceId" IS NOT NULL) NOT VALID;

-- --- 2.2 CHECK và partial unique ---------------------------------------------
ALTER TABLE "Assignment"
  ADD CONSTRAINT "assignment_code" CHECK ("code" ~ '^BT[0-9]{3,}$'),
  ADD CONSTRAINT "assignment_published" CHECK (
    ("status" = 'DRAFT') = ("publishedAt" IS NULL) AND ("status" = 'DRAFT') = ("currentRevisionId" IS NULL)),
  ADD CONSTRAINT "assignment_draft_revision" CHECK ("status" <> 'DRAFT' OR "draftRevisionId" IS NULL OR "currentRevisionId" IS NULL),
  ADD CONSTRAINT "assignment_forms" CHECK ("status" = 'DRAFT' OR cardinality("allowedForms") >= 1),
  ADD CONSTRAINT "assignment_due" CHECK ("dueAt" IS NULL OR "publishedAt" IS NULL OR "dueAt" > "publishedAt"),
  ADD CONSTRAINT "assignment_closed" CHECK ("status" <> 'CLOSED' OR ("closedAt" IS NOT NULL AND "closeReason" IS NOT NULL)),
  ADD CONSTRAINT "assignment_withdrawn" CHECK (
    ("status" = 'WITHDRAWN') = ("withdrawnAt" IS NOT NULL) AND ("status" <> 'WITHDRAWN' OR "withdrawReason" IS NOT NULL)),
  ADD CONSTRAINT "assignment_schedule" CHECK (
    "scheduledPublishAt" IS NULL OR ("status" = 'DRAFT' AND "scheduledById" IS NOT NULL));
ALTER TABLE "AssignmentRevision"
  ADD CONSTRAINT "assignment_revision_grade" CHECK (
    CASE WHEN "gradeMode" = 'NUMERIC' THEN "maxScore" IS NOT NULL AND "maxScore" > 0 AND "maxScore" <= 1000
         ELSE "maxScore" IS NULL END),
  ADD CONSTRAINT "assignment_revision_links" CHECK (jsonb_typeof("links") = 'array' AND jsonb_array_length("links") <= 10),
  ADD CONSTRAINT "assignment_revision_published" CHECK (
    "publishedAt" IS NULL OR ("publishedById" IS NOT NULL AND char_length(btrim("title")) >= 1)),
  ADD CONSTRAINT "assignment_revision_kind" CHECK (("number" = 1) = ("changeKind" = 'INITIAL') AND "number" >= 1),
  ADD CONSTRAINT "assignment_revision_note" CHECK (
    "publishedAt" IS NULL OR "changeKind" <> 'MAJOR' OR "changeNote" IS NOT NULL);
ALTER TABLE "AssignmentTarget"
  ADD CONSTRAINT "target_revoked" CHECK ("revokedAt" IS NOT NULL OR "revokeReason" IS NULL);
ALTER TABLE "AssignmentDueChange"
  ADD CONSTRAINT "due_change_scope" CHECK (
    ("kind" = 'CLASS') = ("targetId" IS NULL) AND ("kind" = 'RESUBMIT') = ("resubmitRequestId" IS NOT NULL));
ALTER TABLE "Submission"
  ADD CONSTRAINT "submission_code" CHECK ("code" ~ '^BN[0-9]{3,}$'),
  ADD CONSTRAINT "submission_replacements" CHECK ("replacementCount" >= 0),
  ADD CONSTRAINT "submission_pointers" CHECK (
    "draftAttemptId" IS NULL OR "currentAttemptId" IS NULL OR "draftAttemptId" <> "currentAttemptId");
ALTER TABLE "SubmissionAttempt"
  ADD CONSTRAINT "attempt_submitted" CHECK (("state" = 'DRAFT') = ("submittedAt" IS NULL)),
  ADD CONSTRAINT "attempt_draft_late" CHECK ("state" <> 'DRAFT' OR NOT "late"),
  ADD CONSTRAINT "attempt_links" CHECK (jsonb_typeof("links") = 'array' AND jsonb_array_length("links") <= 5),
  ADD CONSTRAINT "attempt_number" CHECK ("number" >= 1);
ALTER TABLE "ResubmitRequest"
  ADD CONSTRAINT "resubmit_resolved" CHECK (("status" = 'OPEN') = ("resolvedAt" IS NULL)),
  ADD CONSTRAINT "resubmit_reason" CHECK (char_length(btrim("reason")) >= 1);
-- DB-16: kết quả theo đúng chế độ; bản đã trả phải đủ phần bắt buộc.
ALTER TABLE "GradeRevision"
  ADD CONSTRAINT "grade_mode_shape" CHECK (
    CASE "mode"
      WHEN 'NUMERIC' THEN "maxScore" IS NOT NULL AND "passed" IS NULL AND ("score" IS NULL OR ("score" >= 0 AND "score" <= "maxScore"))
      WHEN 'PASS_FAIL' THEN "score" IS NULL AND "maxScore" IS NULL
      ELSE "score" IS NULL AND "maxScore" IS NULL AND "passed" IS NULL END),
  ADD CONSTRAINT "grade_returned" CHECK (
    ("state" = 'RETURNED') = ("returnedAt" IS NOT NULL)
    AND ("state" = 'DRAFT' OR CASE "mode"
      WHEN 'NUMERIC' THEN "score" IS NOT NULL
      WHEN 'PASS_FAIL' THEN "passed" IS NOT NULL
      ELSE char_length(btrim("feedback")) >= 1 END)),
  ADD CONSTRAINT "grade_change_reason" CHECK ("state" = 'DRAFT' OR "number" = 1 OR "changeReason" IS NOT NULL),
  ADD CONSTRAINT "grade_number" CHECK ("number" >= 1);
ALTER TABLE "GradeDispute"
  ADD CONSTRAINT "grade_dispute_body" CHECK (char_length(btrim("body")) >= 1),
  ADD CONSTRAINT "grade_dispute_resolved" CHECK (
    ("status" = 'PENDING') = ("resolvedAt" IS NULL)
    AND ("status" <> 'KEPT' OR ("response" IS NOT NULL AND "resolvedById" IS NOT NULL))
    AND ("status" <> 'CORRECTED' OR ("resultingRevisionId" IS NOT NULL AND "resolvedById" IS NOT NULL)));
ALTER TABLE "FinalEvaluation"
  ADD CONSTRAINT "final_evaluation_score" CHECK (
    ("score" IS NULL OR "maxScore" IS NOT NULL)
    AND ("maxScore" IS NULL OR ("maxScore" > 0 AND "maxScore" <= 1000))
    AND ("score" IS NULL OR ("score" >= 0 AND "score" <= "maxScore"))),
  ADD CONSTRAINT "final_evaluation_returned" CHECK (
    ("state" = 'RETURNED') = ("returnedAt" IS NOT NULL)
    AND ("state" = 'DRAFT' OR "score" IS NOT NULL OR "passed" IS NOT NULL OR char_length(btrim("comment")) >= 1)),
  ADD CONSTRAINT "final_evaluation_reason" CHECK ("state" = 'DRAFT' OR "number" = 1 OR "changeReason" IS NOT NULL),
  ADD CONSTRAINT "final_evaluation_number" CHECK ("number" >= 1);

CREATE UNIQUE INDEX "resubmit_open" ON "ResubmitRequest" ("workspaceId", "targetId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "attempt_one_draft" ON "SubmissionAttempt" ("workspaceId", "submissionId") WHERE "state" = 'DRAFT';
CREATE UNIQUE INDEX "attempt_one_submitted" ON "SubmissionAttempt" ("workspaceId", "submissionId") WHERE "state" = 'SUBMITTED';
CREATE UNIQUE INDEX "grade_one_draft" ON "GradeRevision" ("workspaceId", "attemptId") WHERE "state" = 'DRAFT';
CREATE UNIQUE INDEX "grade_dispute_pending" ON "GradeDispute" ("workspaceId", "gradeRevisionId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "final_evaluation_one_draft" ON "FinalEvaluation" ("workspaceId", "membershipId") WHERE "state" = 'DRAFT';

-- --- 2.3 Cột bất biến --------------------------------------------------------
CREATE TRIGGER assignment_immutable BEFORE UPDATE ON "Assignment" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'code', 'createdById', 'publishedAt');
CREATE TRIGGER assignment_target_immutable BEFORE UPDATE ON "AssignmentTarget" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'assignmentId', 'membershipId');
CREATE TRIGGER assignment_revision_identity BEFORE UPDATE ON "AssignmentRevision" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'assignmentId', 'number', 'createdById');
CREATE TRIGGER submission_immutable BEFORE UPDATE ON "Submission" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'targetId', 'code');
CREATE TRIGGER attempt_identity BEFORE UPDATE ON "SubmissionAttempt" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'submissionId', 'number', 'submittedAt');
CREATE TRIGGER resubmit_immutable BEFORE UPDATE ON "ResubmitRequest" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'targetId', 'previousAttemptId', 'reason', 'createdById', 'resolvedAt');
CREATE TRIGGER grade_identity BEFORE UPDATE ON "GradeRevision" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'attemptId', 'number', 'mode', 'maxScore');
CREATE TRIGGER grade_note_immutable BEFORE UPDATE ON "GradePrivateNote" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'attemptId');
CREATE TRIGGER grade_dispute_immutable BEFORE UPDATE ON "GradeDispute" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'gradeRevisionId', 'requestedById', 'body', 'resolvedAt');
CREATE TRIGGER final_evaluation_identity BEFORE UPDATE ON "FinalEvaluation" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'membershipId', 'number');
CREATE TRIGGER due_change_append_only BEFORE UPDATE ON "AssignmentDueChange" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();

-- Máy trạng thái (thiết kế mục 7) và nội dung đóng băng. SECURITY DEFINER vì
-- trigger con phải đọc bản cha kể cả khi ngữ cảnh hiện tại không được đọc.
CREATE OR REPLACE FUNCTION m05_guard_state() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME = 'Assignment' THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD."status" <> 'DRAFT' THEN RAISE EXCEPTION 'M05_FROZEN Assignment' USING ERRCODE = '23514'; END IF;
      RETURN OLD;
    END IF;
    IF NEW."status" <> OLD."status" AND NOT (
      (OLD."status" = 'DRAFT' AND NEW."status" = 'PUBLISHED')
      OR (OLD."status" = 'PUBLISHED' AND NEW."status" IN ('CLOSED', 'WITHDRAWN'))
      OR (OLD."status" = 'CLOSED' AND NEW."status" IN ('PUBLISHED', 'WITHDRAWN'))) THEN
      RAISE EXCEPTION 'M05_STATE Assignment % -> %', OLD."status", NEW."status" USING ERRCODE = '23514';
    END IF;
    IF OLD."status" <> 'DRAFT' AND NEW."scope" <> OLD."scope" THEN
      RAISE EXCEPTION 'M05_FROZEN Assignment.scope' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'AssignmentRevision' THEN
    IF OLD."publishedAt" IS NOT NULL THEN RAISE EXCEPTION 'M05_FROZEN AssignmentRevision' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME IN ('GradeRevision', 'FinalEvaluation') THEN
    IF OLD."state" = 'RETURNED' THEN RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'SubmissionAttempt' THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD."state" <> 'DRAFT' THEN RAISE EXCEPTION 'M05_FROZEN SubmissionAttempt' USING ERRCODE = '23514'; END IF;
      RETURN OLD;
    END IF;
    IF NEW."state" <> OLD."state" AND NOT (
      (OLD."state" = 'DRAFT' AND NEW."state" = 'SUBMITTED')
      OR (OLD."state" = 'SUBMITTED' AND NEW."state" IN ('SUPERSEDED', 'RETAINED'))) THEN
      RAISE EXCEPTION 'M05_STATE SubmissionAttempt % -> %', OLD."state", NEW."state" USING ERRCODE = '23514';
    END IF;
    IF OLD."state" <> 'DRAFT' AND (NEW."text", NEW."links", NEW."revisionId", NEW."late", NEW."resubmitRequestId")
       IS DISTINCT FROM (OLD."text", OLD."links", OLD."revisionId", OLD."late", OLD."resubmitRequestId") THEN
      RAISE EXCEPTION 'M05_FROZEN SubmissionAttempt' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'ResubmitRequest' THEN
    IF OLD."status" <> 'OPEN' THEN RAISE EXCEPTION 'M05_STATE ResubmitRequest' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'GradeDispute' THEN
    IF OLD."status" <> 'PENDING' THEN RAISE EXCEPTION 'M05_STATE GradeDispute' USING ERRCODE = '23514'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assignment_state BEFORE UPDATE OR DELETE ON "Assignment" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER assignment_revision_state BEFORE UPDATE OR DELETE ON "AssignmentRevision" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER grade_state BEFORE UPDATE OR DELETE ON "GradeRevision" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER final_evaluation_state BEFORE UPDATE OR DELETE ON "FinalEvaluation" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER attempt_state BEFORE UPDATE OR DELETE ON "SubmissionAttempt" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER resubmit_state BEFORE UPDATE ON "ResubmitRequest" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();
CREATE TRIGGER grade_dispute_state BEFORE UPDATE ON "GradeDispute" FOR EACH ROW EXECUTE FUNCTION m05_guard_state();

-- Tệp đính kèm của bản đã đóng băng không thêm/sửa/xóa được.
CREATE OR REPLACE FUNCTION m05_guard_children() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_row jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  v_frozen boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) - 'position' - 'caption') <> (to_jsonb(NEW) - 'position' - 'caption') THEN
    RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'AssignmentAttachment' THEN
    SELECT r."publishedAt" IS NOT NULL INTO v_frozen FROM "AssignmentRevision" r WHERE r.id = v_row->>'revisionId';
  ELSIF TG_TABLE_NAME = 'SubmissionFile' THEN
    SELECT a."state" <> 'DRAFT' INTO v_frozen FROM "SubmissionAttempt" a WHERE a.id = v_row->>'attemptId';
  ELSE
    SELECT g."state" <> 'DRAFT' INTO v_frozen FROM "GradeRevision" g WHERE g.id = v_row->>'gradeRevisionId';
  END IF;
  IF v_frozen THEN RAISE EXCEPTION 'M05_FROZEN %', TG_TABLE_NAME USING ERRCODE = '23514'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assignment_attachment_frozen BEFORE INSERT OR UPDATE OR DELETE ON "AssignmentAttachment" FOR EACH ROW EXECUTE FUNCTION m05_guard_children();
CREATE TRIGGER submission_file_frozen BEFORE INSERT OR UPDATE OR DELETE ON "SubmissionFile" FOR EACH ROW EXECUTE FUNCTION m05_guard_children();
CREATE TRIGGER grade_attachment_frozen BEFORE INSERT OR UPDATE OR DELETE ON "GradeAttachment" FOR EACH ROW EXECUTE FUNCTION m05_guard_children();

-- --- 2.4 Nhất quán chéo (hoãn tới cuối transaction, DB-15) -------------------
-- Con trỏ được đọc lại theo hàng HIỆN TẠI: một transaction có thể sửa nhiều lần.
CREATE OR REPLACE FUNCTION m05_check_links() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_assignment "Assignment"%ROWTYPE;
  v_submission "Submission"%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'Assignment' THEN
    SELECT * INTO v_assignment FROM "Assignment" a WHERE a.id = NEW.id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF v_assignment."lessonId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "Lesson" l WHERE l.id = v_assignment."lessonId" AND l."classId" = v_assignment."classId") THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH assignment.lesson' USING ERRCODE = '23514';
    END IF;
    IF v_assignment."draftRevisionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "AssignmentRevision" r WHERE r.id = v_assignment."draftRevisionId"
        AND r."assignmentId" = v_assignment.id AND r."publishedAt" IS NULL) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH assignment.draftRevision' USING ERRCODE = '23514';
    END IF;
    IF v_assignment."currentRevisionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "AssignmentRevision" r WHERE r.id = v_assignment."currentRevisionId"
        AND r."assignmentId" = v_assignment.id AND r."publishedAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH assignment.currentRevision' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'AssignmentTarget' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "Assignment" a JOIN "Membership" m ON m."classId" = a."classId"
      WHERE a.id = NEW."assignmentId" AND m.id = NEW."membershipId"
        AND (a."scope" = 'CLASS' OR NEW."source" = 'INDIVIDUAL')) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH target.membership' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Submission' THEN
    SELECT * INTO v_submission FROM "Submission" s WHERE s.id = NEW.id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF v_submission."draftAttemptId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "SubmissionAttempt" t WHERE t.id = v_submission."draftAttemptId"
        AND t."submissionId" = v_submission.id AND t."state" = 'DRAFT') THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH submission.draftAttempt' USING ERRCODE = '23514';
    END IF;
    IF v_submission."currentAttemptId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "SubmissionAttempt" t WHERE t.id = v_submission."currentAttemptId"
        AND t."submissionId" = v_submission.id AND t."state" IN ('SUBMITTED', 'RETAINED')) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH submission.currentAttempt' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'SubmissionAttempt' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "Submission" s JOIN "AssignmentTarget" g ON g.id = s."targetId"
        JOIN "AssignmentRevision" r ON r."assignmentId" = g."assignmentId"
      WHERE s.id = NEW."submissionId" AND r.id = NEW."revisionId" AND r."publishedAt" IS NOT NULL
        AND (NEW."resubmitRequestId" IS NULL OR EXISTS (
          SELECT 1 FROM "ResubmitRequest" q WHERE q.id = NEW."resubmitRequestId" AND q."targetId" = g.id))) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH attempt.revision' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'SubmissionFile' THEN
    IF NOT EXISTS (SELECT 1 FROM "MediaAsset" a WHERE a.id = NEW."assetId" AND a.purpose = 'SUBMISSION_FILE') THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH submissionFile.asset' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'GradeAttachment' THEN
    IF NOT EXISTS (SELECT 1 FROM "MediaAsset" a WHERE a.id = NEW."assetId" AND a.purpose = 'GRADE_FILE') THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH gradeAttachment.asset' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'ResubmitRequest' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "SubmissionAttempt" t JOIN "Submission" s ON s.id = t."submissionId"
      WHERE t.id = NEW."previousAttemptId" AND s."targetId" = NEW."targetId" AND t."state" = 'RETAINED') THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH resubmit.previousAttempt' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'GradeRevision' THEN
    -- Chế độ/thang theo đúng bản đề mà lần nộp ghim; không chấm nháp của học viên.
    IF NOT EXISTS (
      SELECT 1 FROM "SubmissionAttempt" t JOIN "AssignmentRevision" r ON r.id = t."revisionId"
      WHERE t.id = NEW."attemptId" AND t."state" <> 'DRAFT'
        AND r."gradeMode" = NEW."mode" AND r."maxScore" IS NOT DISTINCT FROM NEW."maxScore") THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH grade.attempt' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'GradeDispute' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "GradeRevision" g WHERE g.id = NEW."gradeRevisionId" AND g."state" = 'RETURNED'
        AND (NEW."resultingRevisionId" IS NULL OR EXISTS (
          SELECT 1 FROM "GradeRevision" n WHERE n.id = NEW."resultingRevisionId" AND n."attemptId" = g."attemptId"))) THEN
      RAISE EXCEPTION 'M05_LINK_MISMATCH dispute.grade' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Assignment','AssignmentTarget','Submission','SubmissionAttempt','SubmissionFile',
    'GradeAttachment','GradeRevision','GradeDispute'] LOOP
    EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m05_check_links()',
      lower(t) || '_links', t);
  END LOOP;
END $$;
CREATE CONSTRAINT TRIGGER resubmitrequest_links AFTER INSERT ON "ResubmitRequest"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m05_check_links();

-- --- 2.5 RLS -----------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Assignment','AssignmentRevision','AssignmentAttachment','AssignmentTarget','AssignmentDueChange',
    'Submission','SubmissionAttempt','SubmissionFile','ResubmitRequest','GradeRevision','GradeAttachment',
    'GradePrivateNote','GradeDispute','FinalEvaluation'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    -- Chủ bảng chỉ chạy mã qua hàm SECURITY DEFINER bên dưới (không phải role ứng dụng).
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', lower(t) || '_owner', t, current_user);
  END LOOP;
  -- Giáo viên + worker có workspace.
  FOREACH t IN ARRAY ARRAY['Assignment','AssignmentRevision','AssignmentAttachment','AssignmentTarget','AssignmentDueChange','ResubmitRequest'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer()) WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer())',
      lower(t) || '_workspace', t);
  END LOOP;
  -- Chỉ giáo viên: kết quả, ghi chú riêng, đề nghị xem lại, tổng kết.
  FOREACH t IN ARRAY ARRAY['GradeRevision','GradeAttachment','GradePrivateNote','GradeDispute','FinalEvaluation'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'') WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'')',
      lower(t) || '_teacher', t);
  END LOOP;
  -- Worker: nhắc hạn, dọn nháp và tệp mồ côi của bài nộp.
  FOREACH t IN ARRAY ARRAY['Submission','SubmissionAttempt','SubmissionFile'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND "workspaceId" <> '''' AND current_setting(''app.actor_role'', true) = ''SYSTEM'') WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''SYSTEM'')',
      lower(t) || '_system', t);
  END LOOP;
  -- Quét xuyên workspace (SYSTEM chưa gắn workspace): chỉ đọc để tìm việc đến hạn.
  FOREACH t IN ARRAY ARRAY['Assignment','AssignmentTarget','ResubmitRequest'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (current_setting(''app.actor_role'', true) = ''SYSTEM'' AND current_setting(''app.workspace_id'', true) = '''')',
      lower(t) || '_system_scan', t);
  END LOOP;
END $$;
CREATE POLICY "gradeattachment_system_read" ON "GradeAttachment" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'SYSTEM');
-- Lượt tải tệp chữa hết hạn: worker gỡ khỏi bản chấm nháp (bản đã trả bị trigger chặn).
CREATE POLICY "gradeattachment_system_delete" ON "GradeAttachment" FOR DELETE
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'SYSTEM');

-- Giáo viên với bài nộp: đọc lần ĐÃ NỘP, không bao giờ thấy nháp (ASSIGNMENT-009);
-- UPDATE trên Submission chỉ để khóa hàng, trên lần nộp chỉ để giữ lại khi yêu cầu nộp lại.
CREATE POLICY "submission_teacher_read" ON "Submission" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER');
CREATE POLICY "submission_teacher_lock" ON "Submission" FOR UPDATE
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER')
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER');
CREATE POLICY "submissionattempt_teacher_read" ON "SubmissionAttempt" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER' AND "state" <> 'DRAFT');
CREATE POLICY "submissionattempt_teacher_retain" ON "SubmissionAttempt" FOR UPDATE
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER' AND "state" = 'SUBMITTED')
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER' AND "state" = 'RETAINED');
CREATE POLICY "submissionfile_teacher_read" ON "SubmissionFile" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER'
  AND EXISTS (SELECT 1 FROM "SubmissionAttempt" t WHERE t.id = "SubmissionFile"."attemptId"));

-- Học viên cấp mã BN cho bài nộp đầu tiên của mình.
CREATE POLICY "code_counter_member_bn" ON "CodeCounter" FOR ALL
USING (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "series" = 'BN')
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "series" = 'BN');

-- Hàm khóa `Membership FOR SHARE` (nộp ∥ tạm nghỉ) cần quyền UPDATE của chủ bảng.
CREATE POLICY "membership_owner_lock" ON "Membership" FOR UPDATE TO CURRENT_USER USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON "Assignment", "AssignmentRevision", "AssignmentAttachment", "AssignmentTarget",
  "GradeRevision", "GradeAttachment", "GradePrivateNote", "FinalEvaluation" TO qllh_app;
GRANT SELECT, INSERT ON "AssignmentDueChange" TO qllh_app;
GRANT SELECT, INSERT, UPDATE ON "ResubmitRequest" TO qllh_app;
-- Không INSERT: bài nộp và đề nghị xem lại chỉ tạo qua hàm m05_member_*.
GRANT SELECT, UPDATE, DELETE ON "Submission", "SubmissionAttempt", "SubmissionFile" TO qllh_app;
GRANT SELECT, UPDATE ON "GradeDispute" TO qllh_app;

-- --- 2.6 Học viên đọc (projection, M05-D11) ----------------------------------
-- Phạm vi đọc theo membership (mục 8.14). Cùng bảng ca với memberReadMode ở
-- services/m05/shared/member-access.ts. p_membership_id NULL = mọi lớp của mình.
--   FULL      — ACTIVE/PAUSED, hoặc COMPLETED + MATERIALS_AND_RESULTS;
--   RESULTS   — COMPLETED + RESULTS_ONLY: tiêu đề, bài nộp, kết quả (Q12);
--   SUBMITTED — TRANSFERRED/WITHDRAWN: chỉ bài đã nộp.
CREATE OR REPLACE FUNCTION m05_member_scope(p_membership_id text)
RETURNS TABLE ("membershipId" text, "workspaceId" text, "classId" text, "membershipStatus" "MembershipStatus",
  "classStatus" "ClassStatus", mode text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.id, m."workspaceId", m."classId", m.status, c.status,
    CASE
      WHEN m.status IN ('ACTIVE', 'PAUSED') THEN 'FULL'
      WHEN m.status = 'COMPLETED' AND snap.mode = 'MATERIALS_AND_RESULTS' THEN 'FULL'
      WHEN m.status = 'COMPLETED' THEN 'RESULTS'
      ELSE 'SUBMITTED'
    END
  FROM "WorkspaceStudent" ws
  JOIN "Membership" m ON m."studentId" = ws.id
  JOIN "Classroom" c ON c.id = m."classId"
  JOIN "Workspace" w ON w.id = m."workspaceId"
  JOIN "User" u ON u.id = ws."userId"
  LEFT JOIN LATERAL (
    SELECT cs.mode FROM "CompletionSnapshot" cs WHERE cs."membershipId" = m.id
    ORDER BY cs."completedAt" DESC, cs."createdAt" DESC LIMIT 1) snap ON true
  WHERE ws."userId" = NULLIF(current_setting('app.user_id', true), '')
    AND (p_membership_id IS NULL OR m.id = p_membership_id)
    AND u.status = 'ACTIVE' AND w.status = 'ACTIVE'
$$;

-- Bài nhìn thấy được: target chưa thu hồi. Bài bị thu hồi chỉ còn với người đã nộp.
CREATE OR REPLACE FUNCTION m05_member_targets(p_membership_id text)
RETURNS TABLE ("membershipId" text, "classId" text, "membershipStatus" "MembershipStatus", "classStatus" "ClassStatus",
  "targetId" text, "assignmentId" text, "submissionId" text, "contentReadable" boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT sc."membershipId", sc."classId", sc."membershipStatus", sc."classStatus", t.id, a.id, s.id,
    sc.mode = 'FULL' AND a.status IN ('PUBLISHED', 'CLOSED')
  FROM m05_member_scope(p_membership_id) sc
  JOIN "AssignmentTarget" t ON t."membershipId" = sc."membershipId" AND t."revokedAt" IS NULL
  JOIN "Assignment" a ON a.id = t."assignmentId" AND a.status <> 'DRAFT'
  LEFT JOIN "Submission" s ON s."targetId" = t.id
  WHERE s."currentAttemptId" IS NOT NULL OR (a.status <> 'WITHDRAWN' AND sc.mode IN ('FULL', 'RESULTS'))
$$;

-- Bản đề học viên mở được: bản hiện hành và bản ghim bởi lần đã nộp của mình.
CREATE OR REPLACE FUNCTION m05_member_revisions(p_membership_id text)
RETURNS TABLE ("assignmentId" text, "revisionId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT v."assignmentId", a."currentRevisionId"
  FROM m05_member_targets(p_membership_id) v JOIN "Assignment" a ON a.id = v."assignmentId"
  WHERE v."contentReadable"
  UNION
  SELECT v."assignmentId", t."revisionId"
  FROM m05_member_targets(p_membership_id) v JOIN "SubmissionAttempt" t ON t."submissionId" = v."submissionId"
  WHERE v."contentReadable" AND t.state <> 'DRAFT'
$$;

-- Điểm chính thức (mục 8.10) — cùng thuật toán với officialGrade ở domain/m05-grade.ts.
CREATE OR REPLACE FUNCTION m05_official_grade_id(p_target_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT g.id FROM "Submission" s
  JOIN "SubmissionAttempt" t ON t."submissionId" = s.id AND t.state IN ('SUBMITTED', 'RETAINED')
  JOIN "GradeRevision" g ON g."attemptId" = t.id AND g.state = 'RETURNED'
  WHERE s."targetId" = p_target_id
  ORDER BY t.number DESC, g.number DESC LIMIT 1
$$;

-- Danh sách bài của mình. Không trả số người được giao hay tên người khác (AT-024).
CREATE OR REPLACE FUNCTION member_assignments(p_membership_id text)
RETURNS TABLE (
  "assignmentId" text, "targetId" text, "membershipId" text, "classId" text, "className" text, timezone text,
  "membershipStatus" "MembershipStatus", "classStatus" "ClassStatus", "lessonId" text,
  code text, title text, kind "AssignmentKind", status "AssignmentStatus", "allowedForms" "SubmissionForm"[],
  "gradeMode" "GradeMode", "maxScore" numeric, "allowLate" boolean, "dueAt" timestamptz, "individualDueAt" timestamptz,
  "assignedAt" timestamptz, "publishedAt" timestamptz, "contentReadable" boolean,
  "resubmitRequestId" text, "resubmitDueAt" timestamptz, "resubmitReason" text,
  "submissionCode" text, "hasDraft" boolean, "replacementCount" integer,
  "currentAttemptId" text, "currentNumber" integer, "currentState" "AttemptStatus", "submittedAt" timestamptz, late boolean,
  "currentReturned" boolean, "changedAfterSubmit" boolean,
  "gradeId" text, "officialMode" "GradeMode", "officialScore" numeric, "officialMaxScore" numeric, "officialPassed" boolean,
  "officialReturnedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT a.id, v."targetId", v."membershipId", v."classId", c.name::text, c.timezone::text,
    v."membershipStatus", v."classStatus", a."lessonId",
    a.code::text, r.title::text, a.kind, a.status, a."allowedForms",
    r."gradeMode", r."maxScore", a."allowLate", a."dueAt", tg."individualDueAt",
    tg."assignedAt", a."publishedAt", v."contentReadable",
    q.id, q."dueAt", q.reason::text,
    s.code::text, s."draftAttemptId" IS NOT NULL, COALESCE(s."replacementCount", 0),
    cur.id, cur.number, cur.state, cur."submittedAt", COALESCE(cur.late, false),
    EXISTS (SELECT 1 FROM "GradeRevision" x WHERE x."attemptId" = cur.id AND x.state = 'RETURNED'),
    EXISTS (SELECT 1 FROM "AssignmentRevision" n JOIN "AssignmentRevision" pinned ON pinned.id = cur."revisionId"
      WHERE n."assignmentId" = a.id AND n."publishedAt" IS NOT NULL AND n."changeKind" = 'MAJOR' AND n.number > pinned.number),
    g.id, g.mode, g.score, g."maxScore", g.passed, g."returnedAt"
  FROM m05_member_targets(p_membership_id) v
  JOIN "AssignmentTarget" tg ON tg.id = v."targetId"
  JOIN "Assignment" a ON a.id = v."assignmentId"
  JOIN "AssignmentRevision" r ON r.id = a."currentRevisionId"
  JOIN "Classroom" c ON c.id = v."classId"
  LEFT JOIN "Submission" s ON s.id = v."submissionId"
  LEFT JOIN "SubmissionAttempt" cur ON cur.id = s."currentAttemptId"
  LEFT JOIN "ResubmitRequest" q ON q."targetId" = v."targetId" AND q.status = 'OPEN'
  LEFT JOIN "GradeRevision" g ON g.id = m05_official_grade_id(v."targetId")
$$;

-- Nội dung đề: bản hiện hành trước, rồi các bản mà mình đã nộp theo.
CREATE OR REPLACE FUNCTION member_assignment_detail(p_membership_id text, p_assignment_id text)
RETURNS TABLE (
  "revisionId" text, number integer, "isCurrent" boolean, title text, body text, links jsonb,
  "gradeMode" "GradeMode", "maxScore" numeric, "changeKind" "AssignmentChangeKind", "changeNote" text,
  "publishedAt" timestamptz, attachments jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.id, r.number, r.id = a."currentRevisionId", r.title::text, r.body::text, r.links,
    r."gradeMode", r."maxScore", r."changeKind", r."changeNote"::text, r."publishedAt",
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'versionId', dv.id, 'assetId', dv."assetId", 'name', d.name, 'caption', x.caption,
        'extension', m.extension, 'formatGroup', m."formatGroup", 'bytes', COALESCE(m.bytes, dv.bytes),
        'externalUrl', dv."externalUrl", 'externalProvider', dv."externalProvider",
        'ready', dv."externalUrl" IS NOT NULL OR m.status = 'READY') ORDER BY x.position, x.id)
      FROM "AssignmentAttachment" x
      JOIN "DocumentVersion" dv ON dv.id = x."versionId" JOIN "Document" d ON d.id = dv."documentId"
      LEFT JOIN "MediaAsset" m ON m.id = dv."assetId"
      WHERE x."revisionId" = r.id), '[]'::jsonb)
  FROM m05_member_revisions(p_membership_id) mr
  JOIN "AssignmentRevision" r ON r.id = mr."revisionId"
  JOIN "Assignment" a ON a.id = mr."assignmentId"
  WHERE mr."assignmentId" = p_assignment_id AND p_membership_id IS NOT NULL
  ORDER BY (r.id = a."currentRevisionId") DESC, r.number DESC
$$;

-- Các lần nộp của chính mình, gồm nháp; tệp kèm trạng thái để hiện khay tải lên.
CREATE OR REPLACE FUNCTION member_submission(p_membership_id text, p_assignment_id text)
RETURNS TABLE (
  "submissionId" text, code text, "attemptId" text, number integer, state "AttemptStatus", "isCurrent" boolean,
  "revisionId" text, "revisionNumber" integer, text text, links jsonb, "submittedAt" timestamptz, late boolean,
  version integer, "updatedAt" timestamptz, files jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.id, s.code::text, t.id, t.number, t.state, t.id = s."currentAttemptId",
    t."revisionId", r.number, t.text::text, t.links, t."submittedAt", t.late, t.version, t."updatedAt",
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'assetId', m.id, 'name', m."originalName", 'extension', m.extension, 'formatGroup', m."formatGroup",
        'bytes', COALESCE(m.bytes, m."expectedBytes"), 'status', m.status, 'rejectionCode', m."rejectionCode")
        ORDER BY f.position, f.id)
      FROM "SubmissionFile" f JOIN "MediaAsset" m ON m.id = f."assetId" WHERE f."attemptId" = t.id), '[]'::jsonb)
  FROM m05_member_targets(p_membership_id) v
  JOIN "Submission" s ON s.id = v."submissionId"
  JOIN "SubmissionAttempt" t ON t."submissionId" = s.id
  JOIN "AssignmentRevision" r ON r.id = t."revisionId"
  WHERE v."assignmentId" = p_assignment_id AND p_membership_id IS NOT NULL
  ORDER BY t.number DESC
$$;

-- Kết quả đã trả (không bao giờ nháp, không ghi chú riêng). p_assignment_id NULL = mọi bài.
CREATE OR REPLACE FUNCTION member_results(p_membership_id text, p_assignment_id text)
RETURNS TABLE (
  "gradeId" text, "assignmentId" text, "targetId" text, "membershipId" text, "attemptId" text, "attemptNumber" integer,
  number integer, "isOfficial" boolean, mode "GradeMode", score numeric, "maxScore" numeric, passed boolean,
  feedback text, "changeReason" text, "returnedAt" timestamptz, files jsonb, disputes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT g.id, v."assignmentId", v."targetId", v."membershipId", t.id, t.number,
    g.number, g.id = m05_official_grade_id(v."targetId"), g.mode, g.score, g."maxScore", g.passed,
    g.feedback::text, g."changeReason"::text, g."returnedAt",
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('assetId', m.id, 'name', m."originalName", 'extension', m.extension,
        'formatGroup', m."formatGroup", 'bytes', m.bytes) ORDER BY x.position, x.id)
      FROM "GradeAttachment" x JOIN "MediaAsset" m ON m.id = x."assetId"
      WHERE x."gradeRevisionId" = g.id AND m.status = 'READY'), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'status', d.status, 'body', d.body, 'response', d.response,
        'createdAt', d."createdAt", 'resolvedAt', d."resolvedAt") ORDER BY d."createdAt" DESC)
      FROM "GradeDispute" d WHERE d."gradeRevisionId" = g.id), '[]'::jsonb)
  FROM m05_member_targets(p_membership_id) v
  JOIN "SubmissionAttempt" t ON t."submissionId" = v."submissionId" AND t.state IN ('SUBMITTED', 'RETAINED')
  JOIN "GradeRevision" g ON g."attemptId" = t.id AND g.state = 'RETURNED'
  WHERE p_assignment_id IS NULL OR v."assignmentId" = p_assignment_id
  ORDER BY g."returnedAt" DESC, g.id
$$;

CREATE OR REPLACE FUNCTION member_final_evaluations(p_membership_id text)
RETURNS TABLE ("evaluationId" text, "membershipId" text, number integer, score numeric, "maxScore" numeric, passed boolean,
  comment text, "changeReason" text, "returnedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT e.id, e."membershipId", e.number, e.score, e."maxScore", e.passed, e.comment::text, e."changeReason"::text, e."returnedAt"
  FROM m05_member_scope(p_membership_id) sc JOIN "FinalEvaluation" e ON e."membershipId" = sc."membershipId"
  WHERE e.state = 'RETURNED'
  ORDER BY e."membershipId", e.number DESC
$$;

-- Byte học viên mở được QUA BÀI TẬP: tệp đề (grant đề bài, độc lập với chia sẻ
-- lớp — DOCUMENT-045, R-07), tệp bài nộp của mình, tệp chữa của kết quả đã trả.
-- Tách khỏi member_can_read_object (chia sẻ M04): chia sẻ có thể cấm tải xuống,
-- nên tệp chỉ có chia sẻ không được mở bằng đường của bài tập.
CREATE OR REPLACE FUNCTION m05_member_can_read_file(p_asset_id text, p_membership_id text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_asset "MediaAsset"%ROWTYPE;
  v_ok boolean := false;
BEGIN
  IF p_membership_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_asset FROM "MediaAsset" a WHERE a.id = p_asset_id;
  IF NOT FOUND OR v_asset.status <> 'READY' THEN RETURN NULL; END IF;
  IF v_asset.purpose = 'DOCUMENT_THUMB' THEN
    IF v_asset."parentAssetId" IS NULL THEN RETURN NULL; END IF;
    RETURN m05_member_can_read_file(v_asset."parentAssetId", p_membership_id);
  END IF;
  IF v_asset.purpose = 'DOCUMENT_FILE' THEN
    v_ok := EXISTS (
      SELECT 1 FROM m05_member_revisions(p_membership_id) mr
      JOIN "AssignmentAttachment" x ON x."revisionId" = mr."revisionId"
      JOIN "DocumentVersion" dv ON dv.id = x."versionId"
      WHERE dv."assetId" = p_asset_id);
  ELSIF v_asset.purpose = 'SUBMISSION_FILE' THEN
    v_ok := EXISTS (
      SELECT 1 FROM m05_member_targets(p_membership_id) v
      JOIN "SubmissionAttempt" t ON t."submissionId" = v."submissionId"
      JOIN "SubmissionFile" f ON f."attemptId" = t.id
      WHERE f."assetId" = p_asset_id);
  ELSIF v_asset.purpose = 'GRADE_FILE' THEN
    v_ok := EXISTS (
      SELECT 1 FROM m05_member_targets(p_membership_id) v
      JOIN "SubmissionAttempt" t ON t."submissionId" = v."submissionId" AND t.state IN ('SUBMITTED', 'RETAINED')
      JOIN "GradeRevision" g ON g."attemptId" = t.id AND g.state = 'RETURNED'
      JOIN "GradeAttachment" x ON x."gradeRevisionId" = g.id
      WHERE x."assetId" = p_asset_id);
  END IF;
  RETURN CASE WHEN v_ok THEN v_asset."workspaceId" END;
END $$;

-- Lượt tải của chính học viên thuộc membership nào (NULL nếu không phải của mình
-- hoặc tệp đã bị gỡ khỏi bài làm).
CREATE OR REPLACE FUNCTION m05_member_upload(p_asset_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT g."membershipId" FROM "MediaAsset" a
  JOIN "SubmissionFile" f ON f."assetId" = a.id
  JOIN "SubmissionAttempt" t ON t.id = f."attemptId"
  JOIN "Submission" s ON s.id = t."submissionId"
  JOIN "AssignmentTarget" g ON g.id = s."targetId"
  JOIN "Membership" m ON m.id = g."membershipId"
  JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  WHERE a.id = p_asset_id AND a.purpose = 'SUBMISSION_FILE'
    AND a."createdById" = NULLIF(current_setting('app.user_id', true), '')
    AND ws."userId" = a."createdById"
  LIMIT 1
$$;

-- --- 2.7 Học viên ghi ----------------------------------------------------------
-- Chỉ chạy trong ngữ cảnh MEMBER; membership luôn lấy từ app.membership_id, không
-- nhận từ tham số. Hàm giữ quyền và bất biến; quyết định hạn/muộn do service
-- (canSubmit ở domain/m05-deadline.ts) tính trên trạng thái đã khóa.

-- Khóa theo thứ tự cố định rồi đọc trạng thái mới nhất: Membership → Assignment →
-- Target (FOR SHARE) → Submission (FOR UPDATE). Không có bài → không trả hàng nào.
CREATE OR REPLACE FUNCTION m05_member_lock(p_assignment_id text)
RETURNS TABLE (
  "dbNow" timestamptz, "workspaceId" text, "workspaceStatus" "WorkspaceStatus", "classId" text, "classStatus" "ClassStatus",
  "membershipId" text, "membershipStatus" "MembershipStatus", "assignmentId" text, "assignmentStatus" "AssignmentStatus",
  "allowedForms" "SubmissionForm"[], "dueAt" timestamptz, "allowLate" boolean, "currentRevisionId" text,
  "targetId" text, "individualDueAt" timestamptz, "revokedAt" timestamptz,
  "resubmitRequestId" text, "resubmitDueAt" timestamptz,
  "submissionId" text, "replacementCount" integer, "draftAttemptId" text, "draftVersion" integer,
  "currentAttemptId" text, "currentReturned" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_member text := NULLIF(current_setting('app.membership_id', true), '');
  v_target text;
BEGIN
  IF NOT m03_member_ok() THEN RETURN; END IF;
  SELECT t.id INTO v_target FROM "AssignmentTarget" t JOIN "Assignment" a ON a.id = t."assignmentId"
  WHERE t."assignmentId" = p_assignment_id AND t."membershipId" = v_member AND a.status <> 'DRAFT';
  IF v_target IS NULL THEN RETURN; END IF;
  PERFORM 1 FROM "Membership" m WHERE m.id = v_member FOR SHARE;
  PERFORM 1 FROM "Assignment" a WHERE a.id = p_assignment_id FOR SHARE;
  -- FOR UPDATE trên target: hai lần mở bài đầu tiên cùng lúc chỉ tạo một Submission.
  PERFORM 1 FROM "AssignmentTarget" t WHERE t.id = v_target FOR UPDATE;
  PERFORM 1 FROM "Submission" s WHERE s."targetId" = v_target FOR UPDATE;
  RETURN QUERY
  SELECT clock_timestamp(), m."workspaceId", w.status, m."classId", c.status, m.id, m.status, a.id, a.status,
    a."allowedForms", a."dueAt", a."allowLate", a."currentRevisionId",
    t.id, t."individualDueAt", t."revokedAt", q.id, q."dueAt",
    s.id, COALESCE(s."replacementCount", 0), s."draftAttemptId", d.version, s."currentAttemptId",
    EXISTS (SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = s."currentAttemptId" AND g.state = 'RETURNED')
  FROM "AssignmentTarget" t
  JOIN "Assignment" a ON a.id = t."assignmentId"
  JOIN "Membership" m ON m.id = t."membershipId"
  JOIN "Classroom" c ON c.id = m."classId"
  JOIN "Workspace" w ON w.id = m."workspaceId"
  LEFT JOIN "ResubmitRequest" q ON q."targetId" = t.id AND q.status = 'OPEN'
  LEFT JOIN "Submission" s ON s."targetId" = t.id
  LEFT JOIN "SubmissionAttempt" d ON d.id = s."draftAttemptId"
  WHERE t.id = v_target;
END $$;

-- Mở nháp (tạo bài nộp lần đầu nếu cần). Đã có nháp thì trả nháp đó.
-- p_copy_current: chép chữ, liên kết và tham chiếu tệp của lần hiện hành để sửa tiếp.
CREATE OR REPLACE FUNCTION m05_member_open_draft(
  p_assignment_id text, p_submission_id text, p_attempt_id text, p_code text, p_copy_current boolean)
RETURNS TABLE ("submissionId" text, "attemptId" text, version integer, created boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_state record;
  v_submission text;
BEGIN
  SELECT * INTO v_state FROM m05_member_lock(p_assignment_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'M05_NOT_FOUND' USING ERRCODE = '23514'; END IF;
  IF v_state."draftAttemptId" IS NOT NULL THEN
    RETURN QUERY SELECT v_state."submissionId", v_state."draftAttemptId", v_state."draftVersion", false;
    RETURN;
  END IF;
  v_submission := v_state."submissionId";
  IF v_submission IS NULL THEN
    v_submission := p_submission_id;
    INSERT INTO "Submission" (id, "workspaceId", "targetId", code, "updatedAt")
    VALUES (v_submission, v_state."workspaceId", v_state."targetId", p_code, now());
  END IF;
  INSERT INTO "SubmissionAttempt" (id, "workspaceId", "submissionId", number, "revisionId", text, links, "updatedAt")
  SELECT p_attempt_id, v_state."workspaceId", v_submission,
    COALESCE((SELECT max(t.number) FROM "SubmissionAttempt" t WHERE t."submissionId" = v_submission), 0) + 1,
    v_state."currentRevisionId",
    COALESCE(CASE WHEN p_copy_current THEN cur.text END, ''), COALESCE(CASE WHEN p_copy_current THEN cur.links END, '[]'::jsonb), now()
  FROM (SELECT 1) one LEFT JOIN "SubmissionAttempt" cur ON cur.id = v_state."currentAttemptId";
  IF p_copy_current AND v_state."currentAttemptId" IS NOT NULL THEN
    INSERT INTO "SubmissionFile" (id, "workspaceId", "attemptId", "assetId", position)
    SELECT gen_random_uuid()::text, f."workspaceId", p_attempt_id, f."assetId", f.position
    FROM "SubmissionFile" f WHERE f."attemptId" = v_state."currentAttemptId";
  END IF;
  UPDATE "Submission" s SET "draftAttemptId" = p_attempt_id, version = s.version + 1, "updatedAt" = now() WHERE s.id = v_submission;
  RETURN QUERY SELECT v_submission, p_attempt_id, 0, true;
END $$;

-- Nháp thuộc đúng membership hiện tại (NULL nếu không phải).
CREATE OR REPLACE FUNCTION m05_member_draft(p_attempt_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.id FROM "SubmissionAttempt" t
  JOIN "Submission" s ON s.id = t."submissionId" AND s."draftAttemptId" = t.id
  JOIN "AssignmentTarget" g ON g.id = s."targetId"
  WHERE t.id = p_attempt_id AND t.state = 'DRAFT'
    AND m03_member_ok() AND g."membershipId" = current_setting('app.membership_id', true)
$$;

-- Tự lưu: phiên bản mới; -1 = lệch phiên bản; NULL = không phải nháp của mình.
CREATE OR REPLACE FUNCTION m05_member_save_draft(p_attempt_id text, p_expected_version integer, p_text text, p_links jsonb)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_version integer;
BEGIN
  IF m05_member_draft(p_attempt_id) IS NULL THEN RETURN NULL; END IF;
  UPDATE "SubmissionAttempt" t SET text = p_text, links = p_links, version = t.version + 1, "updatedAt" = now()
  WHERE t.id = p_attempt_id AND t.state = 'DRAFT' AND t.version = p_expected_version
  RETURNING t.version INTO v_version;
  RETURN COALESCE(v_version, -1);
END $$;

-- Gắn tệp do chính mình tải lên vào nháp; gọi lại không tạo trùng.
CREATE OR REPLACE FUNCTION m05_member_attach_file(p_id text, p_attempt_id text, p_asset_id text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_submission text := m05_member_draft(p_attempt_id);
BEGIN
  IF v_submission IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM "Submission" s WHERE s.id = v_submission FOR UPDATE;
  INSERT INTO "SubmissionFile" (id, "workspaceId", "attemptId", "assetId", position)
  SELECT p_id, a."workspaceId", p_attempt_id, a.id,
    COALESCE((SELECT max(f.position) FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id), -1) + 1
  FROM "MediaAsset" a
  WHERE a.id = p_asset_id AND a.purpose = 'SUBMISSION_FILE'
    AND a."workspaceId" = current_setting('app.workspace_id', true)
    AND a."createdById" = current_setting('app.user_id', true)
  ON CONFLICT ("workspaceId", "attemptId", "assetId") DO NOTHING;
  RETURN EXISTS (SELECT 1 FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id AND f."assetId" = p_asset_id);
END $$;

CREATE OR REPLACE FUNCTION m05_member_detach_file(p_attempt_id text, p_asset_id text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF m05_member_draft(p_attempt_id) IS NULL THEN RETURN false; END IF;
  DELETE FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id AND f."assetId" = p_asset_id;
  RETURN FOUND;
END $$;

-- Nộp (mục 8.5). Service phải gọi m05_member_lock + canSubmit trong CÙNG transaction
-- trước. Hàm chặn các bất biến: đúng nháp, đúng phiên bản, có nội dung, mọi tệp READY,
-- không thay bài đã trả kết quả (Q04), chỉ đổi con trỏ khi mọi thứ hợp lệ (R-09).
CREATE OR REPLACE FUNCTION m05_member_submit(p_attempt_id text, p_expected_version integer, p_late boolean)
RETURNS TABLE ("submittedAt" timestamptz, "replacedAttemptId" text, "resubmitRequestId" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_submission "Submission"%ROWTYPE;
  v_attempt "SubmissionAttempt"%ROWTYPE;
  v_current "SubmissionAttempt"%ROWTYPE;
  v_assignment "Assignment"%ROWTYPE;
  v_request text;
  v_replaced text;
  v_now timestamptz;
BEGIN
  SELECT s.* INTO v_submission FROM "Submission" s WHERE s.id = m05_member_draft(p_attempt_id) FOR UPDATE;
  IF NOT FOUND OR v_submission."draftAttemptId" IS DISTINCT FROM p_attempt_id THEN
    RAISE EXCEPTION 'M05_NOT_FOUND' USING ERRCODE = '23514';
  END IF;
  SELECT t.* INTO v_attempt FROM "SubmissionAttempt" t WHERE t.id = p_attempt_id;
  IF v_attempt.version <> p_expected_version THEN RAISE EXCEPTION 'M05_DRAFT_STALE' USING ERRCODE = '23514'; END IF;
  SELECT a.* INTO v_assignment FROM "Assignment" a JOIN "AssignmentTarget" g ON g."assignmentId" = a.id
  WHERE g.id = v_submission."targetId";
  IF v_assignment.status <> 'PUBLISHED' THEN RAISE EXCEPTION 'M05_NOT_OPEN' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "SubmissionFile" f JOIN "MediaAsset" m ON m.id = f."assetId"
             WHERE f."attemptId" = p_attempt_id AND m.status <> 'READY') THEN
    RAISE EXCEPTION 'M05_FILE_NOT_READY' USING ERRCODE = '23514';
  END IF;
  IF btrim(v_attempt.text, E' \n\t') = '' AND jsonb_array_length(v_attempt.links) = 0
     AND NOT EXISTS (SELECT 1 FROM "SubmissionFile" f WHERE f."attemptId" = p_attempt_id) THEN
    RAISE EXCEPTION 'M05_EMPTY' USING ERRCODE = '23514';
  END IF;

  v_now := clock_timestamp();
  SELECT q.id INTO v_request FROM "ResubmitRequest" q WHERE q."targetId" = v_submission."targetId" AND q.status = 'OPEN' FOR UPDATE;
  IF v_submission."currentAttemptId" IS NOT NULL THEN
    SELECT t.* INTO v_current FROM "SubmissionAttempt" t WHERE t.id = v_submission."currentAttemptId";
    IF v_request IS NULL AND EXISTS (
      SELECT 1 FROM "GradeRevision" g WHERE g."attemptId" = v_current.id AND g.state = 'RETURNED') THEN
      RAISE EXCEPTION 'M05_RETURNED' USING ERRCODE = '23514';
    END IF;
    IF v_current.state = 'SUBMITTED' THEN
      UPDATE "SubmissionAttempt" t SET state = 'SUPERSEDED', "updatedAt" = v_now WHERE t.id = v_current.id;
      v_replaced := v_current.id;
    END IF;
  END IF;
  UPDATE "SubmissionAttempt" t SET state = 'SUBMITTED', "submittedAt" = v_now, late = p_late,
    "revisionId" = v_assignment."currentRevisionId", "resubmitRequestId" = v_request,
    version = t.version + 1, "updatedAt" = v_now
  WHERE t.id = p_attempt_id;
  IF v_request IS NOT NULL THEN
    UPDATE "ResubmitRequest" q SET status = 'FULFILLED', "resolvedAt" = v_now, "updatedAt" = v_now WHERE q.id = v_request;
  END IF;
  UPDATE "Submission" s SET "currentAttemptId" = p_attempt_id, "draftAttemptId" = NULL,
    "replacementCount" = s."replacementCount" + CASE WHEN v_replaced IS NULL THEN 0 ELSE 1 END,
    version = s.version + 1, "updatedAt" = v_now
  WHERE s.id = v_submission.id;
  RETURN QUERY SELECT v_now, v_replaced, v_request;
END $$;

-- Đề nghị xem lại: OK | NOT_FOUND | WINDOW_CLOSED | EXISTS. p_window_days 0 = tắt (Q10).
CREATE OR REPLACE FUNCTION m05_member_open_dispute(p_id text, p_grade_id text, p_body text, p_window_days integer)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_grade "GradeRevision"%ROWTYPE;
BEGIN
  IF NOT m03_member_ok() THEN RETURN 'NOT_FOUND'; END IF;
  SELECT g.* INTO v_grade FROM member_results(current_setting('app.membership_id', true), NULL) r
  JOIN "GradeRevision" g ON g.id = r."gradeId" WHERE r."gradeId" = p_grade_id;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF p_window_days <= 0 OR clock_timestamp() > v_grade."returnedAt" + make_interval(days => p_window_days) THEN
    RETURN 'WINDOW_CLOSED';
  END IF;
  INSERT INTO "GradeDispute" (id, "workspaceId", "gradeRevisionId", "requestedById", body, "updatedAt")
  VALUES (p_id, v_grade."workspaceId", v_grade.id, current_setting('app.user_id', true), p_body, now())
  ON CONFLICT ("workspaceId", "gradeRevisionId") WHERE status = 'PENDING' DO NOTHING;
  RETURN CASE WHEN FOUND THEN 'OK' ELSE 'EXISTS' END;
END $$;

-- Rút đề nghị đang chờ: OK | NOT_FOUND | NOT_PENDING.
CREATE OR REPLACE FUNCTION m05_member_withdraw_dispute(p_dispute_id text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_status "GradeDisputeStatus";
BEGIN
  SELECT d.status INTO v_status FROM "GradeDispute" d
  JOIN "GradeRevision" g ON g.id = d."gradeRevisionId" JOIN "SubmissionAttempt" t ON t.id = g."attemptId"
  JOIN "Submission" s ON s.id = t."submissionId" JOIN "AssignmentTarget" a ON a.id = s."targetId"
  WHERE d.id = p_dispute_id AND m03_member_ok() AND a."membershipId" = current_setting('app.membership_id', true)
  FOR UPDATE OF d;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF v_status <> 'PENDING' THEN RETURN 'NOT_PENDING'; END IF;
  UPDATE "GradeDispute" d SET status = 'WITHDRAWN', "resolvedAt" = clock_timestamp(), version = d.version + 1, "updatedAt" = now()
  WHERE d.id = p_dispute_id;
  RETURN 'OK';
END $$;

-- --- 2.8 Giao bài khi membership thành ACTIVE (F-01, mục 8.3) -----------------
-- Gọi từ membership hook trong ngữ cảnh giáo viên, worker hoặc nhận lời mời; lớp
-- đang bị khóa FOR UPDATE bởi coordinator nên không đua với công bố/đóng bài.
CREATE OR REPLACE FUNCTION m05_assign_on_activation(p_membership_id text, p_source "TargetSource")
RETURNS TABLE ("targetId" text, "assignmentId" text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
BEGIN
  IF COALESCE(current_setting('app.actor_role', true), '') NOT IN ('TEACHER', 'SYSTEM', 'INVITATION_ACCEPT')
     OR p_source NOT IN ('JOINED', 'RETURNED') THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  INSERT INTO "AssignmentTarget" (id, "workspaceId", "assignmentId", "membershipId", source, "assignedAt", "updatedAt")
  SELECT gen_random_uuid()::text, a."workspaceId", a.id, m.id, p_source, clock_timestamp(), now()
  FROM "Membership" m JOIN "Assignment" a ON a."workspaceId" = m."workspaceId" AND a."classId" = m."classId"
  WHERE m.id = p_membership_id AND m.status = 'ACTIVE' AND m."workspaceId" = current_setting('app.workspace_id', true)
    AND a.scope = 'CLASS' AND a.status = 'PUBLISHED' AND (a."dueAt" IS NULL OR a."dueAt" > clock_timestamp())
  ON CONFLICT ("workspaceId", "assignmentId", "membershipId") DO NOTHING
  RETURNING id, "assignmentId";
END $$;

-- Tín hiệu đồng bộ của MỘT bài (mục 12.8, cùng định dạng với signalSync ở
-- services/m04/shared/live-sync.ts). Chỉ tới giáo viên và học viên có target chưa
-- thu hồi; `id` là lớp, không phải bài. Học viên phát thì chỉ giáo viên và chính
-- mình nhận. Nháp và ghi chú riêng: p_teacher_only.
CREATE OR REPLACE FUNCTION m05_signal_assignment(p_assignment_id text, p_kind text, p_teacher_only boolean)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role text := COALESCE(current_setting('app.actor_role', true), '');
  v_assignment "Assignment"%ROWTYPE;
  v_user text;
  v_sent integer := 0;
BEGIN
  IF p_kind NOT IN ('assignments_changed', 'grading_changed')
     OR v_role NOT IN ('TEACHER', 'SYSTEM', 'MEMBER', 'INVITATION_ACCEPT') THEN
    RAISE EXCEPTION 'M05_NOT_ALLOWED' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_assignment FROM "Assignment" a
  WHERE a.id = p_assignment_id AND a."workspaceId" = current_setting('app.workspace_id', true);
  IF NOT FOUND THEN RETURN 0; END IF;
  FOR v_user IN
    SELECT w."ownerId" FROM "Workspace" w WHERE w.id = v_assignment."workspaceId"
    UNION
    SELECT ws."userId" FROM "AssignmentTarget" t
    JOIN "Membership" m ON m.id = t."membershipId" JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
    WHERE t."assignmentId" = v_assignment.id AND t."revokedAt" IS NULL AND ws."userId" IS NOT NULL
      AND v_assignment.status <> 'DRAFT' AND NOT p_teacher_only
      AND (v_role IN ('TEACHER', 'SYSTEM') OR ws."userId" = current_setting('app.user_id', true))
  LOOP
    PERFORM pg_notify('qllh_realtime',
      json_build_object('u', v_user, 'id', v_assignment."classId", 'k', p_kind, 'c', 'SYNC')::text);
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $$;

-- --- 2.9 Quyền gọi hàm -------------------------------------------------------
REVOKE ALL ON FUNCTION m05_guard_state(), m05_guard_children(), m05_check_links(),
  m05_member_scope(text), m05_member_targets(text), m05_member_revisions(text), m05_official_grade_id(text), m05_member_draft(text),
  member_assignments(text), member_assignment_detail(text, text), member_submission(text, text), member_results(text, text),
  member_final_evaluations(text), m05_member_lock(text), m05_member_open_draft(text, text, text, text, boolean),
  m05_member_save_draft(text, integer, text, jsonb), m05_member_attach_file(text, text, text), m05_member_detach_file(text, text),
  m05_member_submit(text, integer, boolean), m05_member_open_dispute(text, text, text, integer), m05_member_withdraw_dispute(text),
  m05_assign_on_activation(text, "TargetSource"), m05_member_can_read_file(text, text), m05_member_upload(text),
  m05_signal_assignment(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_assignments(text), member_assignment_detail(text, text), member_submission(text, text),
  member_results(text, text), member_final_evaluations(text), m05_member_lock(text),
  m05_member_open_draft(text, text, text, text, boolean), m05_member_save_draft(text, integer, text, jsonb),
  m05_member_attach_file(text, text, text), m05_member_detach_file(text, text), m05_member_submit(text, integer, boolean),
  m05_member_open_dispute(text, text, text, integer), m05_member_withdraw_dispute(text),
  m05_assign_on_activation(text, "TargetSource"), m05_member_can_read_file(text, text), m05_member_upload(text),
  m05_signal_assignment(text, text, boolean) TO qllh_app;
