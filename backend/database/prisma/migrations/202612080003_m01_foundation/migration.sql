-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('PENDING_ACTIVATION', 'ACTIVE', 'LOCKED', 'DELETION_PENDING', 'DELETED');

-- CreateEnum
CREATE TYPE "ThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "WorkspaceStatus" AS ENUM ('ACTIVE', 'LOCKED', 'CLOSURE_PENDING', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProvisioningStatus" AS ENUM ('PENDING', 'SENT', 'ACTIVATED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RoleChangeStatus" AS ENUM ('DRAFT', 'CHECKED', 'AWAITING_USER_CONSENT', 'READY', 'EXECUTED', 'REJECTED', 'BLOCKED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeletionRequestStatus" AS ENUM ('PENDING', 'CANCELLED', 'PROCESSING', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MediaPurpose" AS ENUM ('AVATAR', 'SUPPORT_ATTACHMENT');

-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('PENDING', 'UPLOADED', 'SCANNING', 'READY', 'REJECTED', 'ORPHANED', 'DELETED');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AnnouncementAudience" AS ENUM ('ALL', 'ADMIN', 'TEACHER', 'STUDENT');

-- CreateEnum
CREATE TYPE "MaintenanceMode" AS ENUM ('OFF', 'READ_ONLY', 'BLOCK_ALL');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'SKIPPED', 'FAILED_RETRYABLE', 'FAILED_FINAL');

-- CreateEnum
CREATE TYPE "SettingScope" AS ENUM ('SYSTEM', 'WORKSPACE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "credentialVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "phoneE164" VARCHAR(16),
ADD COLUMN     "status" "UserStatus" NOT NULL DEFAULT 'PENDING_ACTIVATION',
ADD COLUMN     "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "credentialVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "lastActivityAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "revokedAt" TIMESTAMPTZ,
ADD COLUMN     "revokedReason" VARCHAR(100);

-- AlterTable. Preserve the scaffold lock state and backfill updatedAt before
-- applying NOT NULL so this migration is safe even when local fixtures exist.
ALTER TABLE "Workspace"
ADD COLUMN "slugChangedAt" TIMESTAMPTZ,
ADD COLUMN "status" "WorkspaceStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "closureRequestedAt" TIMESTAMPTZ,
ADD COLUMN "closureEffectiveAt" TIMESTAMPTZ,
ADD COLUMN "updatedAt" TIMESTAMPTZ;

UPDATE "Workspace"
SET "status" = CASE WHEN "locked" THEN 'LOCKED'::"WorkspaceStatus" ELSE 'ACTIVE'::"WorkspaceStatus" END,
    "updatedAt" = COALESCE("createdAt", CURRENT_TIMESTAMP);

ALTER TABLE "Workspace"
DROP COLUMN "locked",
ALTER COLUMN "updatedAt" SET NOT NULL,
ALTER COLUMN "name" SET DATA TYPE VARCHAR(100),
ALTER COLUMN "slug" SET DATA TYPE VARCHAR(50);

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" TEXT NOT NULL,
    "chineseName" VARCHAR(50),
    "birthDate" DATE,
    "bio" VARCHAR(2000),
    "locale" VARCHAR(10) NOT NULL DEFAULT 'vi',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "theme" "ThemePreference" NOT NULL DEFAULT 'SYSTEM',
    "avatarAssetId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TwoFactor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ,

    CONSTRAINT "TwoFactor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherPublicProfileDraft" (
    "userId" TEXT NOT NULL,
    "introduction" VARCHAR(2000),
    "experience" VARCHAR(5000),
    "credentials" JSONB,
    "specialties" JSONB,
    "teachingLanguages" JSONB,
    "publicContact" JSONB,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TeacherPublicProfileDraft_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AccountLock" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" VARCHAR(50) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ,
    "releasedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "releasedById" TEXT,
    "releaseReason" VARCHAR(1000),
    "workspaceStatusBeforeLock" "WorkspaceStatus",

    CONSTRAINT "AccountLock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleChangeRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromRole" "Role" NOT NULL,
    "toRole" "Role" NOT NULL,
    "status" "RoleChangeStatus" NOT NULL DEFAULT 'DRAFT',
    "reason" VARCHAR(1000) NOT NULL,
    "checks" JSONB,
    "consentTokenHash" TEXT,
    "expiresAt" TIMESTAMPTZ,
    "consentedAt" TIMESTAMPTZ,
    "executedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "RoleChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountDeletionRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "DeletionRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelUntil" TIMESTAMPTZ NOT NULL,
    "cancelledAt" TIMESTAMPTZ,
    "processedAt" TIMESTAMPTZ,
    "legalHoldSummary" VARCHAR(1000),
    "reason" VARCHAR(1000),

    CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceProfile" (
    "workspaceId" TEXT NOT NULL,
    "shortDescription" VARCHAR(500),
    "introduction" VARCHAR(10000),
    "contactEmail" VARCHAR(254),
    "contactPhone" VARCHAR(16),
    "address" VARCHAR(300),
    "socialLinks" JSONB,
    "publicFields" JSONB,
    "brandColor" VARCHAR(20),
    "logoAssetId" TEXT,
    "coverAssetId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkspaceProfile_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "WorkspaceSlugHistory" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "slug" VARCHAR(50) NOT NULL,
    "validUntil" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceSlugHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceLimit" (
    "workspaceId" TEXT NOT NULL,
    "courseLimit" INTEGER NOT NULL DEFAULT 100,
    "classLimit" INTEGER NOT NULL DEFAULT 50,
    "studentsPerClass" INTEGER NOT NULL DEFAULT 100,
    "activeStudentLimit" INTEGER NOT NULL DEFAULT 500,
    "storageBytes" BIGINT NOT NULL DEFAULT 5368709120,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkspaceLimit_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "WorkspaceUsage" (
    "workspaceId" TEXT NOT NULL,
    "courseCount" INTEGER NOT NULL DEFAULT 0,
    "classCount" INTEGER NOT NULL DEFAULT 0,
    "studentCount" INTEGER NOT NULL DEFAULT 0,
    "readyBytes" BIGINT NOT NULL DEFAULT 0,
    "reservedBytes" BIGINT NOT NULL DEFAULT 0,
    "mediaBytes" BIGINT NOT NULL DEFAULT 0,
    "documentBytes" BIGINT NOT NULL DEFAULT 0,
    "submissionBytes" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reconciledAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkspaceUsage_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "TeacherProvisioning" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "status" "ProvisioningStatus" NOT NULL DEFAULT 'PENDING',
    "tokenHash" TEXT NOT NULL,
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "sentAt" TIMESTAMPTZ,
    "activatedAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TeacherProvisioning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherReferral" (
    "id" TEXT NOT NULL,
    "referrerUserId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phoneE164" VARCHAR(16) NOT NULL,
    "workspaceName" VARCHAR(100) NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(1000),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TeacherReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" VARCHAR(100) NOT NULL,
    "targetType" VARCHAR(100) NOT NULL,
    "targetId" VARCHAR(191),
    "workspaceId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" VARCHAR(1000),
    "requestId" VARCHAR(100) NOT NULL,
    "ipHash" VARCHAR(128),
    "userAgent" VARCHAR(500),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "type" VARCHAR(100) NOT NULL,
    "payload" JSONB NOT NULL,
    "dedupeKey" VARCHAR(191) NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "operation" VARCHAR(100) NOT NULL,
    "key" VARCHAR(191) NOT NULL,
    "requestHash" VARCHAR(128) NOT NULL,
    "result" JSONB,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSettingOverride" (
    "id" TEXT NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "scope" "SettingScope" NOT NULL DEFAULT 'SYSTEM',
    "scopeId" TEXT,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reason" VARCHAR(1000) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SystemSettingOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "workspaceId" TEXT,
    "purpose" "MediaPurpose" NOT NULL,
    "status" "MediaStatus" NOT NULL DEFAULT 'PENDING',
    "objectKey" VARCHAR(500) NOT NULL,
    "derivedObjectKey" VARCHAR(500),
    "originalName" VARCHAR(255),
    "extension" VARCHAR(20) NOT NULL,
    "declaredMime" VARCHAR(100) NOT NULL,
    "detectedMime" VARCHAR(100),
    "bytes" BIGINT,
    "checksumSha256" VARCHAR(64),
    "width" INTEGER,
    "height" INTEGER,
    "scanResult" VARCHAR(100),
    "rejectionCode" VARCHAR(100),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "readyAt" TIMESTAMPTZ,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportRequest" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "content" VARCHAR(10000) NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "resolvedAt" TIMESTAMPTZ,

    CONSTRAINT "SupportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAttachment" (
    "supportRequestId" TEXT NOT NULL,
    "mediaAssetId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportAttachment_pkey" PRIMARY KEY ("supportRequestId","mediaAssetId")
);

-- CreateTable
CREATE TABLE "SystemAnnouncement" (
    "id" TEXT NOT NULL,
    "audience" "AnnouncementAudience" NOT NULL DEFAULT 'ALL',
    "content" JSONB NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SystemAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "mode" "MaintenanceMode" NOT NULL DEFAULT 'OFF',
    "message" JSONB,
    "startsAt" TIMESTAMPTZ,
    "endsAt" TIMESTAMPTZ,
    "changedById" TEXT,
    "reason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MaintenanceState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDelivery" (
    "id" TEXT NOT NULL,
    "outboxEventId" TEXT NOT NULL,
    "templateKey" VARCHAR(100) NOT NULL,
    "recipientHash" VARCHAR(128) NOT NULL,
    "recipientMask" VARCHAR(254) NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMPTZ,
    "lastErrorCode" VARCHAR(100),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupRunSummary" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ NOT NULL,
    "completedAt" TIMESTAMPTZ,
    "status" VARCHAR(50) NOT NULL,
    "manifestStatus" VARCHAR(50),
    "checksumStatus" VARCHAR(50),
    "locationAlias" VARCHAR(100),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupRunSummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_avatarAssetId_key" ON "UserProfile"("avatarAssetId");

-- CreateIndex
CREATE INDEX "TwoFactor_secret_idx" ON "TwoFactor"("secret");

-- CreateIndex
CREATE INDEX "TwoFactor_userId_idx" ON "TwoFactor"("userId");

-- CreateIndex
CREATE INDEX "AccountLock_userId_releasedAt_expiresAt_idx" ON "AccountLock"("userId", "releasedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "RoleChangeRequest_userId_status_idx" ON "RoleChangeRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "AccountDeletionRequest_userId_status_idx" ON "AccountDeletionRequest"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceSlugHistory_slug_key" ON "WorkspaceSlugHistory"("slug");

-- CreateIndex
CREATE INDEX "WorkspaceSlugHistory_validUntil_idx" ON "WorkspaceSlugHistory"("validUntil");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherProvisioning_tokenHash_key" ON "TeacherProvisioning"("tokenHash");

-- CreateIndex
CREATE INDEX "TeacherProvisioning_userId_status_idx" ON "TeacherProvisioning"("userId", "status");

-- CreateIndex
CREATE INDEX "TeacherProvisioning_expiresAt_status_idx" ON "TeacherProvisioning"("expiresAt", "status");

-- CreateIndex
CREATE INDEX "TeacherReferral_referrerUserId_status_idx" ON "TeacherReferral"("referrerUserId", "status");

-- CreateIndex
CREATE INDEX "TeacherReferral_email_status_idx" ON "TeacherReferral"("email", "status");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_workspaceId_createdAt_idx" ON "AuditEvent"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_targetType_targetId_createdAt_idx" ON "AuditEvent"("targetType", "targetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_dedupeKey_key" ON "OutboxEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_publishedAt_occurredAt_idx" ON "OutboxEvent"("publishedAt", "occurredAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_actorId_operation_key_key" ON "IdempotencyRecord"("actorId", "operation", "key");

-- CreateIndex
CREATE UNIQUE INDEX "SystemSettingOverride_key_scope_scopeId_key" ON "SystemSettingOverride"("key", "scope", "scopeId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_objectKey_key" ON "MediaAsset"("objectKey");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_derivedObjectKey_key" ON "MediaAsset"("derivedObjectKey");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerUserId_purpose_status_idx" ON "MediaAsset"("ownerUserId", "purpose", "status");

-- CreateIndex
CREATE INDEX "MediaAsset_workspaceId_status_idx" ON "MediaAsset"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "SupportRequest_requesterId_createdAt_idx" ON "SupportRequest"("requesterId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_status_createdAt_idx" ON "SupportRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportAttachment_mediaAssetId_key" ON "SupportAttachment"("mediaAssetId");

-- CreateIndex
CREATE INDEX "SystemAnnouncement_audience_startsAt_expiresAt_idx" ON "SystemAnnouncement"("audience", "startsAt", "expiresAt");

-- CreateIndex
CREATE INDEX "EmailDelivery_status_nextRetryAt_idx" ON "EmailDelivery"("status", "nextRetryAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDelivery_outboxEventId_templateKey_recipientHash_key" ON "EmailDelivery"("outboxEventId", "templateKey", "recipientHash");

-- CreateIndex
CREATE INDEX "BackupRunSummary_startedAt_idx" ON "BackupRunSummary"("startedAt");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Account_providerId_accountId_key" ON "Account"("providerId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_ownerId_key" ON "Workspace"("ownerId");

-- CreateIndex
CREATE INDEX "Workspace_status_createdAt_idx" ON "Workspace"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_avatarAssetId_fkey" FOREIGN KEY ("avatarAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherPublicProfileDraft" ADD CONSTRAINT "TeacherPublicProfileDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TwoFactor" ADD CONSTRAINT "TwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountLock" ADD CONSTRAINT "AccountLock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountLock" ADD CONSTRAINT "AccountLock_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountLock" ADD CONSTRAINT "AccountLock_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleChangeRequest" ADD CONSTRAINT "RoleChangeRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleChangeRequest" ADD CONSTRAINT "RoleChangeRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountDeletionRequest" ADD CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceProfile" ADD CONSTRAINT "WorkspaceProfile_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceSlugHistory" ADD CONSTRAINT "WorkspaceSlugHistory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceLimit" ADD CONSTRAINT "WorkspaceLimit_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceUsage" ADD CONSTRAINT "WorkspaceUsage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherProvisioning" ADD CONSTRAINT "TeacherProvisioning_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherProvisioning" ADD CONSTRAINT "TeacherProvisioning_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherProvisioning" ADD CONSTRAINT "TeacherProvisioning_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherReferral" ADD CONSTRAINT "TeacherReferral_referrerUserId_fkey" FOREIGN KEY ("referrerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherReferral" ADD CONSTRAINT "TeacherReferral_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemSettingOverride" ADD CONSTRAINT "SystemSettingOverride_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemSettingOverride" ADD CONSTRAINT "SystemSettingOverride_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemAnnouncement" ADD CONSTRAINT "SystemAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- M01 invariants that Prisma cannot represent directly.
CREATE UNIQUE INDEX "User_single_admin_active_key"
ON "User" (("role"))
WHERE "role" = 'ADMIN'::"Role" AND "status" <> 'DELETED'::"UserStatus";

CREATE UNIQUE INDEX "TeacherProvisioning_one_current_per_user_key"
ON "TeacherProvisioning" ("userId")
WHERE "status" IN ('PENDING'::"ProvisioningStatus", 'SENT'::"ProvisioningStatus");

CREATE UNIQUE INDEX "TeacherReferral_one_pending_email_key"
ON "TeacherReferral" (lower("email"))
WHERE "status" = 'PENDING'::"ReferralStatus";

CREATE UNIQUE INDEX "AccountDeletionRequest_one_pending_user_key"
ON "AccountDeletionRequest" ("userId")
WHERE "status" = 'PENDING'::"DeletionRequestStatus";

CREATE UNIQUE INDEX "RoleChangeRequest_one_current_user_key"
ON "RoleChangeRequest" ("userId")
WHERE "status" IN (
  'DRAFT'::"RoleChangeStatus",
  'CHECKED'::"RoleChangeStatus",
  'AWAITING_USER_CONSENT'::"RoleChangeStatus",
  'READY'::"RoleChangeStatus"
);

CREATE UNIQUE INDEX "SystemSettingOverride_system_key"
ON "SystemSettingOverride" ("key")
WHERE "scope" = 'SYSTEM'::"SettingScope" AND "scopeId" IS NULL;

ALTER TABLE "User" ADD CONSTRAINT "User_email_normalized_check"
CHECK ("email" = lower(btrim("email")) AND char_length("email") <= 254);
ALTER TABLE "User" ADD CONSTRAINT "User_phone_e164_check"
CHECK ("phoneE164" IS NULL OR "phoneE164" ~ '^\+[1-9][0-9]{7,14}$');
ALTER TABLE "User" ADD CONSTRAINT "User_active_identity_check"
CHECK ("status" <> 'ACTIVE'::"UserStatus" OR ("emailVerified" = true AND "phoneE164" IS NOT NULL));
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_birth_date_check"
CHECK ("birthDate" IS NULL OR "birthDate" <= CURRENT_DATE);
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_locale_check"
CHECK ("locale" IN ('vi', 'en', 'zh-CN'));
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_slug_check"
CHECK ("slug" ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$');
ALTER TABLE "WorkspaceLimit" ADD CONSTRAINT "WorkspaceLimit_positive_check"
CHECK ("courseLimit" >= 0 AND "classLimit" >= 0 AND "studentsPerClass" >= 0 AND "activeStudentLimit" >= 0 AND "storageBytes" >= 0);
ALTER TABLE "WorkspaceUsage" ADD CONSTRAINT "WorkspaceUsage_nonnegative_check"
CHECK ("courseCount" >= 0 AND "classCount" >= 0 AND "studentCount" >= 0 AND "readyBytes" >= 0 AND "reservedBytes" >= 0 AND "mediaBytes" >= 0 AND "documentBytes" >= 0 AND "submissionBytes" >= 0);
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_bytes_nonnegative_check"
CHECK ("bytes" IS NULL OR "bytes" >= 0);
ALTER TABLE "MaintenanceState" ADD CONSTRAINT "MaintenanceState_singleton_check"
CHECK ("id" = 1);

CREATE FUNCTION qllh_check_workspace_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE owner_role "Role";
BEGIN
  SELECT "role" INTO owner_role FROM "User" WHERE id = NEW."ownerId";
  IF NEW."status" <> 'ARCHIVED'::"WorkspaceStatus" AND owner_role <> 'TEACHER'::"Role" THEN
    RAISE EXCEPTION 'non-archived workspace owner must be TEACHER';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER workspace_owner_role_guard
AFTER INSERT OR UPDATE ON "Workspace"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION qllh_check_workspace_owner();

CREATE FUNCTION qllh_check_role_change_workspace() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."role" <> 'TEACHER'::"Role" AND EXISTS (
    SELECT 1 FROM "Workspace"
    WHERE "ownerId" = NEW.id AND "status" <> 'ARCHIVED'::"WorkspaceStatus"
  ) THEN
    RAISE EXCEPTION 'role change requires every owned workspace to be ARCHIVED';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER user_role_workspace_guard
AFTER UPDATE ON "User"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION qllh_check_role_change_workspace();

-- Replace the scaffold policy with role-aware M01 policies. Missing context is
-- always deny; Admin sees only the technical Workspace row, never tenant data.
DROP POLICY IF EXISTS workspace_owner ON "Workspace";
ALTER TABLE "Workspace" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_owner_select ON "Workspace" FOR SELECT
USING (
  ("ownerId" = current_setting('app.user_id', true) AND id = current_setting('app.workspace_id', true))
  OR current_setting('app.actor_role', true) = 'ADMIN'
);
CREATE POLICY workspace_owner_update ON "Workspace" FOR UPDATE
USING (
  ("ownerId" = current_setting('app.user_id', true) AND id = current_setting('app.workspace_id', true))
  OR current_setting('app.actor_role', true) = 'ADMIN'
)
WITH CHECK (
  ("ownerId" = current_setting('app.user_id', true) AND id = current_setting('app.workspace_id', true))
  OR current_setting('app.actor_role', true) = 'ADMIN'
);
CREATE POLICY workspace_admin_insert ON "Workspace" FOR INSERT
WITH CHECK (current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "UserProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserProfile" FORCE ROW LEVEL SECURITY;
CREATE POLICY user_profile_self ON "UserProfile" FOR ALL
USING ("userId" = current_setting('app.user_id', true))
WITH CHECK ("userId" = current_setting('app.user_id', true));

ALTER TABLE "TeacherPublicProfileDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeacherPublicProfileDraft" FORCE ROW LEVEL SECURITY;
CREATE POLICY teacher_public_draft_self ON "TeacherPublicProfileDraft" FOR ALL
USING ("userId" = current_setting('app.user_id', true))
WITH CHECK ("userId" = current_setting('app.user_id', true));

ALTER TABLE "WorkspaceProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceProfile" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_profile_owner ON "WorkspaceProfile" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true));

ALTER TABLE "WorkspaceSlugHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceSlugHistory" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_slug_owner ON "WorkspaceSlugHistory" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true));

ALTER TABLE "WorkspaceLimit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceLimit" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_limit_read ON "WorkspaceLimit" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');
CREATE POLICY workspace_limit_admin_write ON "WorkspaceLimit" FOR ALL
USING (current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK (current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "WorkspaceUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceUsage" FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_usage_read ON "WorkspaceUsage" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');
CREATE POLICY workspace_usage_write ON "WorkspaceUsage" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "MediaAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MediaAsset" FORCE ROW LEVEL SECURITY;
CREATE POLICY media_asset_owner ON "MediaAsset" FOR ALL
USING (
  "ownerUserId" = current_setting('app.user_id', true)
  OR ("workspaceId" IS NOT NULL AND "workspaceId" = current_setting('app.workspace_id', true))
)
WITH CHECK (
  "ownerUserId" = current_setting('app.user_id', true)
  OR ("workspaceId" IS NOT NULL AND "workspaceId" = current_setting('app.workspace_id', true))
);
CREATE POLICY media_admin_support_select ON "MediaAsset" FOR SELECT
USING (
  current_setting('app.actor_role', true) = 'ADMIN'
  AND "purpose" = 'SUPPORT_ATTACHMENT'::"MediaPurpose"
  AND EXISTS (
    SELECT 1 FROM "SupportAttachment" sa WHERE sa."mediaAssetId" = id
  )
);

ALTER TABLE "TeacherReferral" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeacherReferral" FORCE ROW LEVEL SECURITY;
CREATE POLICY teacher_referral_access ON "TeacherReferral" FOR ALL
USING ("referrerUserId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK ("referrerUserId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "AccountDeletionRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccountDeletionRequest" FORCE ROW LEVEL SECURITY;
CREATE POLICY deletion_request_access ON "AccountDeletionRequest" FOR ALL
USING ("userId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK ("userId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "SupportRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportRequest" FORCE ROW LEVEL SECURITY;
CREATE POLICY support_request_access ON "SupportRequest" FOR ALL
USING ("requesterId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK ("requesterId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN');

ALTER TABLE "SupportAttachment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportAttachment" FORCE ROW LEVEL SECURITY;
CREATE POLICY support_attachment_access ON "SupportAttachment" FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM "SupportRequest" sr
    WHERE sr.id = "supportRequestId"
      AND (sr."requesterId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM "SupportRequest" sr
    WHERE sr.id = "supportRequestId"
      AND (sr."requesterId" = current_setting('app.user_id', true) OR current_setting('app.actor_role', true) = 'ADMIN')
  )
);

-- Runtime grants: audit is append-only; other tables are still constrained by
-- RLS and service authorization.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "UserProfile", "TeacherPublicProfileDraft", "TwoFactor", "AccountLock", "RoleChangeRequest",
  "AccountDeletionRequest", "WorkspaceProfile", "WorkspaceSlugHistory",
  "WorkspaceLimit", "WorkspaceUsage", "TeacherProvisioning",
  "TeacherReferral", "OutboxEvent", "IdempotencyRecord",
  "SystemSettingOverride", "MediaAsset", "SupportRequest",
  "SupportAttachment", "SystemAnnouncement", "MaintenanceState",
  "EmailDelivery", "BackupRunSummary"
TO qllh_app;
GRANT SELECT, INSERT ON "AuditEvent" TO qllh_app;

INSERT INTO "MaintenanceState" ("id", "mode", "version", "updatedAt")
VALUES (1, 'OFF', 1, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
