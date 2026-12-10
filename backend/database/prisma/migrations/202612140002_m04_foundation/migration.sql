-- M04 nền (thiết kế M04 mục 5–6, ADR 0007). Phần đầu do Prisma sinh từ schema;
-- phần viết tay ở cuối.

-- AlterTable
ALTER TABLE "WorkspaceUsage" ADD COLUMN     "journalBytes" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMPTZ,
ADD COLUMN     "expectedBytes" BIGINT,
ADD COLUMN     "failureCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "formatGroup" "FormatGroup",
ADD COLUMN     "multipartUploadId" VARCHAR(500),
ADD COLUMN     "nextAttemptAt" TIMESTAMPTZ,
ADD COLUMN     "parentAssetId" TEXT,
ADD COLUMN     "trashedAt" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "Classroom" ADD COLUMN     "nextJournalSeq" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "UploadReservation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "status" "UploadReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "settledAt" TIMESTAMPTZ,
    "releasedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "UploadReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Folder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "parentId" TEXT,
    "isRoot" BOOLEAN NOT NULL DEFAULT false,
    "name" VARCHAR(100) NOT NULL,
    "normalizedName" VARCHAR(100) NOT NULL,
    "color" VARCHAR(20),
    "description" VARCHAR(1000),
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "trashedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "normalizedName" VARCHAR(200) NOT NULL,
    "searchText" VARCHAR(6000) NOT NULL,
    "description" VARCHAR(5000),
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "currentVersionId" TEXT,
    "trashedAt" TIMESTAMPTZ,
    "trashedFromFolderId" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentPrivateNote" (
    "documentId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "body" VARCHAR(5000) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DocumentPrivateNote_pkey" PRIMARY KEY ("documentId")
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "assetId" TEXT,
    "externalUrl" VARCHAR(2048),
    "externalProvider" "ExternalProvider",
    "changeNote" VARCHAR(1000),
    "bytes" BIGINT,
    "trashedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentShare" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "title" VARCHAR(200),
    "description" VARCHAR(1000),
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "expiresAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,
    "revokeReason" VARCHAR(1000),
    "revokedById" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DocumentShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonDocument" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "shareId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "attachedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedById" TEXT NOT NULL,
    "removedAt" TIMESTAMPTZ,
    "removedById" TEXT,

    CONSTRAINT "LessonDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Journal" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "status" "JournalStatus" NOT NULL DEFAULT 'DRAFT',
    "draftRevisionId" TEXT,
    "publishedRevisionId" TEXT,
    "scheduledPublishAt" TIMESTAMPTZ,
    "scheduledById" TEXT,
    "scheduledShareVersionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notifyOnPublish" BOOLEAN NOT NULL DEFAULT true,
    "lastPublishedAt" TIMESTAMPTZ,
    "unpublishedAt" TIMESTAMPTZ,
    "unpublishReason" "JournalUnpublishReason",
    "unpublishNote" VARCHAR(1000),
    "everPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Journal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "summary" VARCHAR(1000),
    "objectives" VARCHAR(3000),
    "body" JSONB NOT NULL,
    "keyPoints" VARCHAR(5000),
    "review" VARCHAR(5000),
    "vocabulary" JSONB NOT NULL DEFAULT '[]',
    "grammar" JSONB NOT NULL DEFAULT '[]',
    "searchText" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "changeNote" VARCHAR(1000),
    "correctionReason" VARCHAR(1000),
    "publishedAt" TIMESTAMPTZ,
    "publishedById" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JournalRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalAttachment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "kind" "JournalAttachmentKind" NOT NULL,
    "versionId" TEXT NOT NULL,
    "shareId" TEXT,
    "caption" VARCHAR(200),
    "position" INTEGER NOT NULL DEFAULT 0,
    "vocabKey" VARCHAR(40),

    CONSTRAINT "JournalAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalImage" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "altText" VARCHAR(200),
    "caption" VARCHAR(200),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalRevisionImage" (
    "workspaceId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,

    CONSTRAINT "JournalRevisionImage_pkey" PRIMARY KEY ("revisionId","imageId")
);

-- CreateTable
CREATE TABLE "JournalPrivateNote" (
    "journalId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "evaluation" VARCHAR(5000),
    "uncovered" VARCHAR(5000),
    "difficulty" VARCHAR(5000),
    "improvement" VARCHAR(5000),
    "nextPlan" VARCHAR(5000),
    "other" VARCHAR(10000),
    "objectiveStatus" "JournalObjectiveStatus" NOT NULL DEFAULT 'NOT_ASSESSED',
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JournalPrivateNote_pkey" PRIMARY KEY ("journalId")
);

-- CreateTable
CREATE TABLE "JournalTemplate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "normalizedName" VARCHAR(100) NOT NULL,
    "content" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JournalTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompletionMaterial" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ NOT NULL,
    "kind" "CompletionMaterialKind" NOT NULL,
    "shareId" TEXT,
    "versionId" TEXT,
    "journalId" TEXT,
    "revisionId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompletionMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UploadReservation_assetId_key" ON "UploadReservation"("assetId");

-- CreateIndex
CREATE INDEX "UploadReservation_status_expiresAt_idx" ON "UploadReservation"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "UploadReservation_workspaceId_status_idx" ON "UploadReservation"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "UploadReservation_workspaceId_assetId_key" ON "UploadReservation"("workspaceId", "assetId");

-- CreateIndex
CREATE INDEX "Folder_workspaceId_parentId_idx" ON "Folder"("workspaceId", "parentId");

-- CreateIndex
CREATE UNIQUE INDEX "Folder_workspaceId_id_key" ON "Folder"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "Document_workspaceId_folderId_idx" ON "Document"("workspaceId", "folderId");

-- CreateIndex
CREATE INDEX "Document_workspaceId_trashedAt_idx" ON "Document"("workspaceId", "trashedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Document_workspaceId_id_key" ON "Document"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Document_workspaceId_code_key" ON "Document"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Document_workspaceId_currentVersionId_key" ON "Document"("workspaceId", "currentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPrivateNote_workspaceId_documentId_key" ON "DocumentPrivateNote"("workspaceId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_workspaceId_id_key" ON "DocumentVersion"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_workspaceId_documentId_number_key" ON "DocumentVersion"("workspaceId", "documentId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_workspaceId_assetId_key" ON "DocumentVersion"("workspaceId", "assetId");

-- CreateIndex
CREATE INDEX "DocumentShare_workspaceId_classId_idx" ON "DocumentShare"("workspaceId", "classId");

-- CreateIndex
CREATE INDEX "DocumentShare_workspaceId_versionId_idx" ON "DocumentShare"("workspaceId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentShare_workspaceId_id_key" ON "DocumentShare"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "LessonDocument_workspaceId_lessonId_idx" ON "LessonDocument"("workspaceId", "lessonId");

-- CreateIndex
CREATE INDEX "LessonDocument_workspaceId_versionId_idx" ON "LessonDocument"("workspaceId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonDocument_workspaceId_id_key" ON "LessonDocument"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_lessonId_key" ON "Journal"("lessonId");

-- CreateIndex
CREATE INDEX "Journal_workspaceId_classId_status_idx" ON "Journal"("workspaceId", "classId", "status");

-- CreateIndex
CREATE INDEX "Journal_status_scheduledPublishAt_idx" ON "Journal"("status", "scheduledPublishAt");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_workspaceId_id_key" ON "Journal"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_workspaceId_lessonId_key" ON "Journal"("workspaceId", "lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_workspaceId_classId_code_key" ON "Journal"("workspaceId", "classId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_workspaceId_draftRevisionId_key" ON "Journal"("workspaceId", "draftRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Journal_workspaceId_publishedRevisionId_key" ON "Journal"("workspaceId", "publishedRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalRevision_workspaceId_id_key" ON "JournalRevision"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalRevision_workspaceId_journalId_number_key" ON "JournalRevision"("workspaceId", "journalId", "number");

-- CreateIndex
CREATE INDEX "JournalAttachment_workspaceId_revisionId_idx" ON "JournalAttachment"("workspaceId", "revisionId");

-- CreateIndex
CREATE INDEX "JournalAttachment_workspaceId_versionId_idx" ON "JournalAttachment"("workspaceId", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalAttachment_workspaceId_id_key" ON "JournalAttachment"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "JournalImage_workspaceId_journalId_idx" ON "JournalImage"("workspaceId", "journalId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalImage_workspaceId_id_key" ON "JournalImage"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalImage_workspaceId_assetId_key" ON "JournalImage"("workspaceId", "assetId");

-- CreateIndex
CREATE INDEX "JournalRevisionImage_workspaceId_imageId_idx" ON "JournalRevisionImage"("workspaceId", "imageId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalPrivateNote_workspaceId_journalId_key" ON "JournalPrivateNote"("workspaceId", "journalId");

-- CreateIndex
CREATE INDEX "JournalTemplate_workspaceId_normalizedName_idx" ON "JournalTemplate"("workspaceId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "JournalTemplate_workspaceId_id_key" ON "JournalTemplate"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "CompletionMaterial_workspaceId_classId_completedAt_idx" ON "CompletionMaterial"("workspaceId", "classId", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompletionMaterial_workspaceId_id_key" ON "CompletionMaterial"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "MediaAsset_status_nextAttemptAt_idx" ON "MediaAsset"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "MediaAsset_parentAssetId_idx" ON "MediaAsset"("parentAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_workspaceId_id_key" ON "MediaAsset"("workspaceId", "id");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_parentAssetId_fkey" FOREIGN KEY ("parentAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadReservation" ADD CONSTRAINT "UploadReservation_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "MediaAsset"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_workspaceId_parentId_fkey" FOREIGN KEY ("workspaceId", "parentId") REFERENCES "Folder"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_workspaceId_folderId_fkey" FOREIGN KEY ("workspaceId", "folderId") REFERENCES "Folder"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_workspaceId_currentVersionId_fkey" FOREIGN KEY ("workspaceId", "currentVersionId") REFERENCES "DocumentVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentPrivateNote" ADD CONSTRAINT "DocumentPrivateNote_workspaceId_documentId_fkey" FOREIGN KEY ("workspaceId", "documentId") REFERENCES "Document"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_workspaceId_documentId_fkey" FOREIGN KEY ("workspaceId", "documentId") REFERENCES "Document"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "MediaAsset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentShare" ADD CONSTRAINT "DocumentShare_workspaceId_versionId_fkey" FOREIGN KEY ("workspaceId", "versionId") REFERENCES "DocumentVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentShare" ADD CONSTRAINT "DocumentShare_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonDocument" ADD CONSTRAINT "LessonDocument_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonDocument" ADD CONSTRAINT "LessonDocument_workspaceId_versionId_fkey" FOREIGN KEY ("workspaceId", "versionId") REFERENCES "DocumentVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonDocument" ADD CONSTRAINT "LessonDocument_workspaceId_shareId_fkey" FOREIGN KEY ("workspaceId", "shareId") REFERENCES "DocumentShare"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_workspaceId_draftRevisionId_fkey" FOREIGN KEY ("workspaceId", "draftRevisionId") REFERENCES "JournalRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Journal" ADD CONSTRAINT "Journal_workspaceId_publishedRevisionId_fkey" FOREIGN KEY ("workspaceId", "publishedRevisionId") REFERENCES "JournalRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalRevision" ADD CONSTRAINT "JournalRevision_workspaceId_journalId_fkey" FOREIGN KEY ("workspaceId", "journalId") REFERENCES "Journal"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAttachment" ADD CONSTRAINT "JournalAttachment_workspaceId_revisionId_fkey" FOREIGN KEY ("workspaceId", "revisionId") REFERENCES "JournalRevision"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAttachment" ADD CONSTRAINT "JournalAttachment_workspaceId_versionId_fkey" FOREIGN KEY ("workspaceId", "versionId") REFERENCES "DocumentVersion"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAttachment" ADD CONSTRAINT "JournalAttachment_workspaceId_shareId_fkey" FOREIGN KEY ("workspaceId", "shareId") REFERENCES "DocumentShare"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalImage" ADD CONSTRAINT "JournalImage_workspaceId_journalId_fkey" FOREIGN KEY ("workspaceId", "journalId") REFERENCES "Journal"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalImage" ADD CONSTRAINT "JournalImage_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "MediaAsset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalRevisionImage" ADD CONSTRAINT "JournalRevisionImage_workspaceId_revisionId_fkey" FOREIGN KEY ("workspaceId", "revisionId") REFERENCES "JournalRevision"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalRevisionImage" ADD CONSTRAINT "JournalRevisionImage_workspaceId_imageId_fkey" FOREIGN KEY ("workspaceId", "imageId") REFERENCES "JournalImage"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalPrivateNote" ADD CONSTRAINT "JournalPrivateNote_workspaceId_journalId_fkey" FOREIGN KEY ("workspaceId", "journalId") REFERENCES "Journal"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalTemplate" ADD CONSTRAINT "JournalTemplate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompletionMaterial" ADD CONSTRAINT "CompletionMaterial_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompletionMaterial" ADD CONSTRAINT "CompletionMaterial_workspaceId_shareId_fkey" FOREIGN KEY ("workspaceId", "shareId") REFERENCES "DocumentShare"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompletionMaterial" ADD CONSTRAINT "CompletionMaterial_workspaceId_revisionId_fkey" FOREIGN KEY ("workspaceId", "revisionId") REFERENCES "JournalRevision"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ===========================================================================
-- M04 — ràng buộc, trigger, RLS, hàm projection viết tay (Prisma không biểu
-- diễn được). Thiết kế: docs/02-tong-quan/m04-thiet-ke-chi-tiet.md mục 5–8;
-- ADR 0007. Không thêm role mới: giáo viên (TEACHER), worker (SYSTEM), học
-- viên chỉ đọc qua hàm SECURITY DEFINER (M04-D08).
-- ===========================================================================

-- --- Thư mục gốc cho workspace hiện có (thiết kế 8.8) — trước khi bật RLS ---
INSERT INTO "Folder" ("id", "workspaceId", "parentId", "isRoot", "name", "normalizedName", "depth", "createdById", "updatedAt")
SELECT 'root_' || md5(w.id), w.id, NULL, true, 'Tài liệu', 'tài liệu', 0, w."ownerId", now()
FROM "Workspace" w
ON CONFLICT DO NOTHING;

-- --- Partial unique / index đặc biệt -----------------------------------------
CREATE UNIQUE INDEX "folder_root" ON "Folder" ("workspaceId") WHERE "isRoot";
-- Anh em không trùng tên khi chưa vào thùng rác (root có parentId null, chỉ một).
CREATE UNIQUE INDEX "folder_sibling_name" ON "Folder" ("workspaceId", "parentId", "normalizedName")
  WHERE "trashedAt" IS NULL AND NOT "isRoot";
-- Tối đa một chia sẻ chưa thu hồi cho mỗi (phiên bản, lớp) (DOCUMENT-035).
CREATE UNIQUE INDEX "document_share_live" ON "DocumentShare" ("workspaceId", "versionId", "classId")
  WHERE "revokedAt" IS NULL;
CREATE UNIQUE INDEX "lesson_document_live" ON "LessonDocument" ("workspaceId", "lessonId", "versionId")
  WHERE "removedAt" IS NULL;
CREATE INDEX "document_tags" ON "Document" USING gin ("tags");
CREATE INDEX "journal_scheduled" ON "Journal" ("scheduledPublishAt") WHERE "scheduledPublishAt" IS NOT NULL;

-- --- CHECK -------------------------------------------------------------------
ALTER TABLE "CodeCounter" DROP CONSTRAINT "code_counter_series";
ALTER TABLE "CodeCounter" ADD CONSTRAINT "code_counter_series" CHECK ("series" IN ('KH', 'L', 'DK', 'LM', 'HV', 'HP', 'BV', 'TL') AND "nextValue" >= 1);
ALTER TABLE "Classroom" ADD CONSTRAINT "class_next_journal_seq" CHECK ("nextJournalSeq" >= 1);
ALTER TABLE "WorkspaceUsage" ADD CONSTRAINT "usage_journal_bytes" CHECK ("journalBytes" >= 0);

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "media_expected_bytes" CHECK ("expectedBytes" IS NULL OR "expectedBytes" > 0),
  ADD CONSTRAINT "media_failure_count" CHECK ("failureCount" BETWEEN 0 AND 100),
  ADD CONSTRAINT "media_parent_not_self" CHECK ("parentAssetId" IS NULL OR "parentAssetId" <> "id"),
  -- Đối tượng M04 chỉ READY khi đã xác minh đủ (thiết kế 7.1); NOT VALID để
  -- không đụng hàng M01/M02 cũ, áp cho mọi hàng ghi mới.
  ADD CONSTRAINT "media_m04_ready_verified" CHECK (
    "status" <> 'READY' OR "purpose" NOT IN ('DOCUMENT_FILE', 'DOCUMENT_THUMB', 'JOURNAL_IMAGE')
    OR ("detectedMime" IS NOT NULL AND "bytes" IS NOT NULL AND "checksumSha256" IS NOT NULL AND "formatGroup" IS NOT NULL)) NOT VALID,
  ADD CONSTRAINT "media_m04_workspace" CHECK (
    "purpose" NOT IN ('DOCUMENT_FILE', 'DOCUMENT_THUMB', 'JOURNAL_IMAGE', 'ASSIGNMENT_FILE', 'SUBMISSION_FILE', 'TUITION_RECEIPT')
    OR "workspaceId" IS NOT NULL) NOT VALID,
  ADD CONSTRAINT "media_trashed_at" CHECK ("status" <> 'TRASHED' OR "trashedAt" IS NOT NULL);

ALTER TABLE "UploadReservation"
  ADD CONSTRAINT "reservation_bytes" CHECK ("bytes" > 0),
  ADD CONSTRAINT "reservation_settled" CHECK (("status" = 'SETTLED') = ("settledAt" IS NOT NULL)),
  ADD CONSTRAINT "reservation_released" CHECK (("status" = 'RELEASED') = ("releasedAt" IS NOT NULL));

ALTER TABLE "Folder"
  ADD CONSTRAINT "folder_root_shape" CHECK (("isRoot") = ("parentId" IS NULL) AND (NOT "isRoot" OR ("depth" = 0 AND "trashedAt" IS NULL))),
  ADD CONSTRAINT "folder_depth" CHECK ("depth" BETWEEN 0 AND 10 AND ("isRoot" OR "depth" >= 1)),
  ADD CONSTRAINT "folder_not_self" CHECK ("parentId" IS NULL OR "parentId" <> "id"),
  ADD CONSTRAINT "folder_name" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "folder_color" CHECK ("color" IS NULL OR "color" IN ('gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'));

ALTER TABLE "Document"
  ADD CONSTRAINT "document_code" CHECK ("code" ~ '^TL[0-9]{3,}$'),
  ADD CONSTRAINT "document_name" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  ADD CONSTRAINT "document_tags_max" CHECK (cardinality("tags") <= 10),
  ADD CONSTRAINT "document_trash" CHECK ("trashedAt" IS NOT NULL OR "trashedFromFolderId" IS NULL);

ALTER TABLE "DocumentVersion"
  ADD CONSTRAINT "version_source_xor" CHECK (("assetId" IS NULL) <> ("externalUrl" IS NULL)),
  ADD CONSTRAINT "version_external_https" CHECK ("externalUrl" IS NULL OR "externalUrl" LIKE 'https://%'),
  ADD CONSTRAINT "version_provider" CHECK (("externalProvider" IS NULL) = ("externalUrl" IS NULL)),
  ADD CONSTRAINT "version_number" CHECK ("number" >= 1),
  ADD CONSTRAINT "version_bytes" CHECK ("bytes" IS NULL OR "bytes" >= 0);

ALTER TABLE "DocumentShare"
  ADD CONSTRAINT "share_window" CHECK ("expiresAt" IS NULL OR "expiresAt" > "startsAt"),
  ADD CONSTRAINT "share_revoke_reason" CHECK ("revokedAt" IS NULL OR "revokeReason" IS NOT NULL);

ALTER TABLE "LessonDocument"
  ADD CONSTRAINT "lesson_document_removed" CHECK (("removedAt" IS NULL) = ("removedById" IS NULL));

ALTER TABLE "Journal"
  ADD CONSTRAINT "journal_code" CHECK ("code" ~ '^NK[0-9]{3,}$'),
  ADD CONSTRAINT "journal_published" CHECK ("status" <> 'PUBLISHED' OR ("publishedRevisionId" IS NOT NULL AND "everPublished")),
  ADD CONSTRAINT "journal_unpublished" CHECK ("status" <> 'UNPUBLISHED' OR ("unpublishedAt" IS NOT NULL AND "unpublishReason" IS NOT NULL AND "publishedRevisionId" IS NOT NULL)),
  ADD CONSTRAINT "journal_ever_published" CHECK ("everPublished" OR "publishedRevisionId" IS NULL),
  ADD CONSTRAINT "journal_pointers_differ" CHECK ("draftRevisionId" IS NULL OR "draftRevisionId" IS DISTINCT FROM "publishedRevisionId"),
  ADD CONSTRAINT "journal_schedule" CHECK (("scheduledPublishAt" IS NULL) = ("scheduledById" IS NULL)
    AND ("scheduledPublishAt" IS NULL OR "draftRevisionId" IS NOT NULL));

ALTER TABLE "JournalRevision"
  ADD CONSTRAINT "revision_number" CHECK ("number" >= 1),
  ADD CONSTRAINT "revision_body" CHECK (jsonb_typeof("body") = 'object' AND "body" ->> 'type' = 'doc'),
  ADD CONSTRAINT "revision_lists" CHECK (jsonb_typeof("vocabulary") = 'array' AND jsonb_typeof("grammar") = 'array'
    AND jsonb_array_length("vocabulary") <= 200 AND jsonb_array_length("grammar") <= 50),
  ADD CONSTRAINT "revision_body_size" CHECK (octet_length("body"::text) <= 1100000),
  ADD CONSTRAINT "revision_published_by" CHECK (("publishedAt" IS NULL) = ("publishedById" IS NULL));

ALTER TABLE "JournalAttachment"
  ADD CONSTRAINT "attachment_vocab_key" CHECK (("kind" = 'VOCAB_AUDIO') = ("vocabKey" IS NOT NULL)),
  ADD CONSTRAINT "attachment_position" CHECK ("position" >= 0);

ALTER TABLE "JournalTemplate"
  ADD CONSTRAINT "template_name" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "template_content" CHECK (jsonb_typeof("content") = 'object');

ALTER TABLE "CompletionMaterial"
  ADD CONSTRAINT "completion_material_shape" CHECK (
    ("kind" = 'DOCUMENT' AND "shareId" IS NOT NULL AND "versionId" IS NOT NULL AND "journalId" IS NULL AND "revisionId" IS NULL)
    OR ("kind" = 'JOURNAL' AND "journalId" IS NOT NULL AND "revisionId" IS NOT NULL AND "shareId" IS NULL AND "versionId" IS NULL));

-- --- Cột bất biến (m02_guard_immutable: chỉ cho đổi khi giá trị cũ null) ------
CREATE TRIGGER media_asset_immutable BEFORE UPDATE ON "MediaAsset" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('objectKey', 'purpose', 'workspaceId', 'expectedBytes', 'parentAssetId', 'createdById');
CREATE TRIGGER reservation_immutable BEFORE UPDATE ON "UploadReservation" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'assetId', 'bytes', 'settledAt', 'releasedAt');
CREATE TRIGGER folder_immutable BEFORE UPDATE ON "Folder" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'isRoot', 'createdById');
CREATE TRIGGER document_immutable BEFORE UPDATE ON "Document" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'code', 'kind', 'createdById');
CREATE TRIGGER version_immutable BEFORE UPDATE ON "DocumentVersion" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'documentId', 'number', 'assetId', 'externalUrl', 'externalProvider', 'createdById');
CREATE TRIGGER share_immutable BEFORE UPDATE ON "DocumentShare" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'versionId', 'classId', 'createdById', 'revokedAt', 'revokeReason', 'revokedById');
CREATE TRIGGER lesson_document_immutable BEFORE UPDATE ON "LessonDocument" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'versionId', 'attachedAt', 'attachedById', 'removedAt', 'removedById');
CREATE TRIGGER journal_immutable BEFORE UPDATE ON "Journal" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'classId', 'code', 'createdById');
CREATE TRIGGER journal_revision_immutable BEFORE UPDATE ON "JournalRevision" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'journalId', 'number', 'createdById', 'publishedAt', 'publishedById');
CREATE TRIGGER journal_attachment_immutable BEFORE UPDATE ON "JournalAttachment" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'revisionId', 'versionId', 'kind');
CREATE TRIGGER journal_image_immutable BEFORE UPDATE ON "JournalImage" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'journalId', 'assetId', 'createdById');
CREATE TRIGGER journal_template_immutable BEFORE UPDATE ON "JournalTemplate" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'createdById');
CREATE TRIGGER completion_material_append_only BEFORE UPDATE ON "CompletionMaterial" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();

-- --- Thư mục gốc không đổi tên/di chuyển/xóa (thiết kế 5.2) ------------------
CREATE OR REPLACE FUNCTION m04_guard_root_folder() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."isRoot" THEN RAISE EXCEPTION 'M04_ROOT_IMMUTABLE' USING ERRCODE = '23514'; END IF;
    RETURN OLD;
  END IF;
  IF OLD."isRoot" AND (NEW."name" IS DISTINCT FROM OLD."name" OR NEW."parentId" IS DISTINCT FROM OLD."parentId"
      OR NEW."trashedAt" IS DISTINCT FROM OLD."trashedAt" OR NEW."depth" <> OLD."depth") THEN
    RAISE EXCEPTION 'M04_ROOT_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER folder_root_guard BEFORE UPDATE OR DELETE ON "Folder" FOR EACH ROW EXECUTE FUNCTION m04_guard_root_folder();

-- --- Bản nhật ký đã đăng bất biến (JOURNAL-038, M04-D10) ----------------------
CREATE OR REPLACE FUNCTION m04_guard_published_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."publishedAt" IS NOT NULL THEN RAISE EXCEPTION 'M04_REVISION_PUBLISHED' USING ERRCODE = '23514'; END IF;
    RETURN OLD;
  END IF;
  IF OLD."publishedAt" IS NOT NULL AND (
       NEW."title" IS DISTINCT FROM OLD."title" OR NEW."summary" IS DISTINCT FROM OLD."summary"
    OR NEW."objectives" IS DISTINCT FROM OLD."objectives" OR NEW."body" IS DISTINCT FROM OLD."body"
    OR NEW."keyPoints" IS DISTINCT FROM OLD."keyPoints" OR NEW."review" IS DISTINCT FROM OLD."review"
    OR NEW."vocabulary" IS DISTINCT FROM OLD."vocabulary" OR NEW."grammar" IS DISTINCT FROM OLD."grammar"
    OR NEW."searchText" IS DISTINCT FROM OLD."searchText" OR NEW."schemaVersion" <> OLD."schemaVersion"
    OR NEW."changeNote" IS DISTINCT FROM OLD."changeNote" OR NEW."correctionReason" IS DISTINCT FROM OLD."correctionReason") THEN
    RAISE EXCEPTION 'M04_REVISION_PUBLISHED' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_revision_published_guard BEFORE UPDATE OR DELETE ON "JournalRevision" FOR EACH ROW EXECUTE FUNCTION m04_guard_published_revision();

-- Đính kèm và tập ảnh của bản đã đăng cũng bất biến. Ngoại lệ: lúc đăng, chính
-- transaction đăng gán shareId trước khi đặt publishedAt (thứ tự trong service).
CREATE OR REPLACE FUNCTION m04_guard_revision_children() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_revision text := CASE WHEN TG_OP = 'DELETE' THEN OLD."revisionId" ELSE NEW."revisionId" END;
BEGIN
  -- Xóa dây chuyền khi xóa nhật ký chưa từng đăng: bản cha đã/đang bị xóa.
  IF EXISTS (SELECT 1 FROM "JournalRevision" r WHERE r.id = v_revision AND r."publishedAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'M04_REVISION_PUBLISHED %', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."revisionId" <> NEW."revisionId" THEN
    RAISE EXCEPTION 'M04_IMMUTABLE_COLUMN %.revisionId', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER journal_attachment_published_guard BEFORE INSERT OR UPDATE OR DELETE ON "JournalAttachment" FOR EACH ROW EXECUTE FUNCTION m04_guard_revision_children();
CREATE TRIGGER journal_revision_image_published_guard BEFORE INSERT OR UPDATE OR DELETE ON "JournalRevisionImage" FOR EACH ROW EXECUTE FUNCTION m04_guard_revision_children();

-- --- Nhất quán chéo thực thể (hoãn tới cuối transaction, DB-13) ---------------
CREATE OR REPLACE FUNCTION m04_check_links() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Document' THEN
    -- Phiên bản hiện tại thuộc chính tài liệu; tệp phải đã xác minh (DOCUMENT-027).
    IF NEW."currentVersionId" IS NOT NULL AND (TG_OP = 'INSERT' OR NEW."currentVersionId" IS DISTINCT FROM OLD."currentVersionId")
       AND NOT EXISTS (
         SELECT 1 FROM "DocumentVersion" v LEFT JOIN "MediaAsset" a ON a.id = v."assetId"
         WHERE v.id = NEW."currentVersionId" AND v."documentId" = NEW.id AND v."trashedAt" IS NULL
           AND (v."externalUrl" IS NOT NULL OR a.status IN ('READY', 'TRASHED'))) THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH document.currentVersion' USING ERRCODE = '23514';
    END IF;
    IF (NEW."kind" = 'FILE') <> NOT EXISTS (SELECT 1 FROM "DocumentVersion" v WHERE v."documentId" = NEW.id AND v."externalUrl" IS NOT NULL) THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH document.kind' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'DocumentVersion' THEN
    IF NEW."assetId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "MediaAsset" a WHERE a.id = NEW."assetId" AND a.purpose = 'DOCUMENT_FILE') THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH version.asset' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "Document" d WHERE d.id = NEW."documentId"
                   AND (d."kind" = 'LINK') = (NEW."externalUrl" IS NOT NULL)) THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH version.kind' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'LessonDocument' THEN
    IF NEW."shareId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "DocumentShare" s JOIN "Lesson" l ON l."classId" = s."classId"
      WHERE s.id = NEW."shareId" AND l.id = NEW."lessonId" AND s."versionId" = NEW."versionId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH lessonDocument.share' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Journal' THEN
    IF NOT EXISTS (SELECT 1 FROM "Lesson" l WHERE l.id = NEW."lessonId" AND l."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journal.lesson' USING ERRCODE = '23514';
    END IF;
    IF NEW."draftRevisionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "JournalRevision" r WHERE r.id = NEW."draftRevisionId" AND r."journalId" = NEW.id AND r."publishedAt" IS NULL) THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journal.draft' USING ERRCODE = '23514';
    END IF;
    IF NEW."publishedRevisionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "JournalRevision" r WHERE r.id = NEW."publishedRevisionId" AND r."journalId" = NEW.id AND r."publishedAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journal.published' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'JournalAttachment' THEN
    IF NEW."shareId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "DocumentShare" s JOIN "JournalRevision" r ON r.id = NEW."revisionId"
      JOIN "Journal" j ON j.id = r."journalId"
      WHERE s.id = NEW."shareId" AND s."versionId" = NEW."versionId" AND s."classId" = j."classId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journalAttachment.share' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'JournalImage' THEN
    IF NOT EXISTS (SELECT 1 FROM "MediaAsset" a WHERE a.id = NEW."assetId" AND a.purpose = 'JOURNAL_IMAGE') THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journalImage.asset' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'JournalRevisionImage' THEN
    IF NOT EXISTS (SELECT 1 FROM "JournalRevision" r JOIN "JournalImage" i ON i."journalId" = r."journalId"
                   WHERE r.id = NEW."revisionId" AND i.id = NEW."imageId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH journalRevisionImage.journal' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'CompletionMaterial' THEN
    IF NEW."shareId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "DocumentShare" s WHERE s.id = NEW."shareId" AND s."classId" = NEW."classId" AND s."versionId" = NEW."versionId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH completionMaterial.share' USING ERRCODE = '23514';
    END IF;
    IF NEW."revisionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "JournalRevision" r JOIN "Journal" j ON j.id = r."journalId"
      WHERE r.id = NEW."revisionId" AND j.id = NEW."journalId" AND j."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH completionMaterial.journal' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER document_links AFTER INSERT OR UPDATE ON "Document" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER version_links AFTER INSERT ON "DocumentVersion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER lesson_document_links AFTER INSERT OR UPDATE ON "LessonDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER journal_links AFTER INSERT OR UPDATE ON "Journal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER journal_attachment_links AFTER INSERT OR UPDATE ON "JournalAttachment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER journal_image_links AFTER INSERT ON "JournalImage" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER journal_revision_image_links AFTER INSERT ON "JournalRevisionImage" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();
CREATE CONSTRAINT TRIGGER completion_material_links AFTER INSERT ON "CompletionMaterial" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();

-- --- Quyền sở hữu tra cứu cho hàm SECURITY DEFINER ---------------------------
-- (Workspace, Classroom, Membership, MembershipChange, WorkspaceStudent, Lesson
-- đã có policy *_owner_lookup từ M02/M03.)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['MediaAsset','Document','DocumentVersion','DocumentShare','LessonDocument','Journal',
    'JournalRevision','JournalAttachment','JournalImage','JournalRevisionImage','CompletionMaterial','CompletionSnapshot'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO %I USING (true)', lower(t) || '_owner_lookup', t, current_user);
  END LOOP;
END $$;

-- --- Quyền đọc của học viên (một hàm duy nhất, thiết kế 8.9) -----------------
-- Trả chế độ đọc của membership thuộc người dùng hiện tại (app.user_id):
--   LIVE      — ACTIVE/PAUSED: mọi chia sẻ hiệu lực + nhật ký đã đăng của lớp;
--   SNAPSHOT  — COMPLETED + MATERIALS_AND_RESULTS: chỉ mục trong CompletionMaterial
--               của lần kết thúc tương ứng (completedAt);
--   NONE      — còn lại (TRANSFERRED, WITHDRAWN, RESULTS_ONLY, tài khoản/workspace
--               không ACTIVE, membership không thuộc người dùng).
-- Cùng bảng ca với memberAccessMode ở services/m04/shared/member-access.ts.
CREATE OR REPLACE FUNCTION m04_member_access(p_membership_id text)
RETURNS TABLE (mode text, "workspaceId" text, "classId" text, "completedAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT
    CASE
      WHEN u.status <> 'ACTIVE' OR w.status <> 'ACTIVE' THEN 'NONE'
      WHEN m.status IN ('ACTIVE', 'PAUSED') THEN 'LIVE'
      WHEN m.status = 'COMPLETED' AND snap.mode = 'MATERIALS_AND_RESULTS' THEN 'SNAPSHOT'
      ELSE 'NONE'
    END,
    m."workspaceId", m."classId",
    CASE WHEN m.status = 'COMPLETED' THEN snap."completedAt" END
  FROM "Membership" m
  JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  JOIN "User" u ON u.id = ws."userId"
  JOIN "Workspace" w ON w.id = m."workspaceId"
  LEFT JOIN LATERAL (
    SELECT cs.mode, cs."completedAt" FROM "CompletionSnapshot" cs
    WHERE cs."membershipId" = m.id ORDER BY cs."completedAt" DESC, cs."createdAt" DESC LIMIT 1
  ) snap ON true
  WHERE m.id = p_membership_id
    AND ws."userId" = NULLIF(current_setting('app.user_id', true), '')
$$;

-- Chia sẻ đọc được của một membership (STORAGE/DOCUMENT; DOCUMENT-047–051).
-- Cột whitelist: không ghi chú nội bộ, không thư mục, không lịch sử phiên bản.
CREATE OR REPLACE FUNCTION member_documents(p_membership_id text)
RETURNS TABLE (
  "shareId" text, "versionId" text, "documentId" text, "assetId" text, "classId" text, "membershipId" text,
  code text, title text, description text, "versionNumber" integer, kind "DocumentKind",
  "formatGroup" "FormatGroup", bytes bigint, "allowDownload" boolean, "externalUrl" text,
  "externalProvider" "ExternalProvider", "sharedAt" timestamptz, "expiresAt" timestamptz, "lessonIds" text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.id, v.id, d.id, v."assetId", s."classId", p_membership_id,
    d.code, COALESCE(s.title, d.name)::text, s.description::text, v.number, d.kind,
    a."formatGroup", COALESCE(a.bytes, v.bytes), s."allowDownload", v."externalUrl"::text,
    v."externalProvider", GREATEST(s."startsAt", s."createdAt"), s."expiresAt",
    COALESCE((
      SELECT array_agg(ld."lessonId" ORDER BY l."startsAt")
      FROM "LessonDocument" ld JOIN "Lesson" l ON l.id = ld."lessonId"
      WHERE ld."shareId" = s.id AND ld."removedAt" IS NULL
        AND l.status IN ('SCHEDULED', 'COMPLETED') AND l."publishedAt" IS NOT NULL
    ), ARRAY[]::text[])
  FROM m04_member_access(p_membership_id) acc
  JOIN "DocumentShare" s ON s."classId" = acc."classId"
  JOIN "DocumentVersion" v ON v.id = s."versionId"
  JOIN "Document" d ON d.id = v."documentId"
  LEFT JOIN "MediaAsset" a ON a.id = v."assetId"
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
    AND s."revokedAt" IS NULL
    AND s."startsAt" <= now() AND (s."expiresAt" IS NULL OR s."expiresAt" > now())
    AND v."trashedAt" IS NULL
    AND (v."externalUrl" IS NOT NULL OR a.status = 'READY')
    AND (acc.mode = 'LIVE' OR EXISTS (
      SELECT 1 FROM "CompletionMaterial" cm
      WHERE cm."classId" = acc."classId" AND cm."completedAt" = acc."completedAt"
        AND cm.kind = 'DOCUMENT' AND cm."shareId" = s.id))
$$;

-- Chia sẻ đọc được theo ID (dùng cho đính kèm nhật ký): cùng điều kiện trên.
CREATE OR REPLACE FUNCTION m04_member_share_readable(p_membership_id text, p_share_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM member_documents(p_membership_id) md WHERE md."shareId" = p_share_id)
$$;

-- Nhật ký đọc được (JOURNAL-049–054, 062): bản đăng hiện tại, không nháp, không
-- ghi chú riêng. Đính kèm chỉ liệt kê mục có chia sẻ còn đọc được.
CREATE OR REPLACE FUNCTION member_journals(p_membership_id text)
RETURNS TABLE (
  "journalId" text, "revisionId" text, "classId" text, "membershipId" text, "lessonId" text,
  code text, "lessonCode" text, "lessonStartsAt" timestamptz, "lessonEndsAt" timestamptz, "lessonTimezone" text,
  title text, summary text, objectives text, body jsonb, "keyPoints" text, review text,
  vocabulary jsonb, grammar jsonb, "searchText" text, "publishedAt" timestamptz,
  "imageIds" text[], attachments jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT j.id, r.id, j."classId", p_membership_id, j."lessonId",
    j.code, l.code, l."startsAt", l."endsAt", l.timezone::text,
    r.title::text, r.summary::text, r.objectives::text, r.body, r."keyPoints"::text, r.review::text,
    r.vocabulary, r.grammar, r."searchText", r."publishedAt",
    COALESCE((SELECT array_agg(ri."imageId" ORDER BY ri."imageId") FROM "JournalRevisionImage" ri WHERE ri."revisionId" = r.id), ARRAY[]::text[]),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ja.id, 'kind', ja.kind, 'versionId', ja."versionId", 'shareId', ja."shareId",
        'caption', ja.caption, 'position', ja.position, 'vocabKey', ja."vocabKey",
        'title', md.title, 'code', md.code, 'documentKind', md.kind, 'formatGroup', md."formatGroup",
        'bytes', md.bytes, 'allowDownload', md."allowDownload",
        'externalUrl', md."externalUrl", 'externalProvider', md."externalProvider")
        ORDER BY ja.position, ja.id)
      FROM "JournalAttachment" ja
      JOIN member_documents(p_membership_id) md ON md."shareId" = ja."shareId"
      WHERE ja."revisionId" = r.id
    ), '[]'::jsonb)
  FROM m04_member_access(p_membership_id) acc
  JOIN "Journal" j ON j."classId" = acc."classId"
  JOIN "JournalRevision" r ON r.id = j."publishedRevisionId"
  JOIN "Lesson" l ON l.id = j."lessonId"
  WHERE acc.mode IN ('LIVE', 'SNAPSHOT')
    AND j.status = 'PUBLISHED'
    AND r."publishedAt" IS NOT NULL
    AND l.status IN ('SCHEDULED', 'COMPLETED') AND l."publishedAt" IS NOT NULL
    AND (acc.mode = 'LIVE' OR EXISTS (
      SELECT 1 FROM "CompletionMaterial" cm
      WHERE cm."classId" = acc."classId" AND cm."completedAt" = acc."completedAt"
        AND cm.kind = 'JOURNAL' AND cm."journalId" = j.id))
$$;

-- Học viên được đọc byte của đối tượng khi (thiết kế 6.3, 8.4):
--   • là tệp của phiên bản thuộc một chia sẻ đọc được; hoặc
--   • là ảnh nhật ký nằm trong bản đăng đọc được; hoặc
--   • là ảnh thu nhỏ (DOCUMENT_THUMB) của một đối tượng đọc được.
-- Đối tượng phải READY. Kiểm tra allowDownload là việc của route tải xuống.
CREATE OR REPLACE FUNCTION member_can_read_object(p_asset_id text, p_membership_id text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_asset "MediaAsset"%ROWTYPE;
BEGIN
  SELECT * INTO v_asset FROM "MediaAsset" a WHERE a.id = p_asset_id;
  IF NOT FOUND OR v_asset.status <> 'READY' THEN RETURN false; END IF;
  IF v_asset.purpose = 'DOCUMENT_THUMB' THEN
    IF v_asset."parentAssetId" IS NULL THEN RETURN false; END IF;
    RETURN member_can_read_object(v_asset."parentAssetId", p_membership_id);
  END IF;
  IF v_asset.purpose = 'DOCUMENT_FILE' THEN
    RETURN EXISTS (SELECT 1 FROM member_documents(p_membership_id) md WHERE md."assetId" = p_asset_id);
  END IF;
  IF v_asset.purpose = 'JOURNAL_IMAGE' THEN
    RETURN EXISTS (
      SELECT 1 FROM member_journals(p_membership_id) mj
      JOIN "JournalImage" i ON i."assetId" = p_asset_id
      WHERE i.id = ANY (mj."imageIds"));
  END IF;
  RETURN false;
END $$;

REVOKE ALL ON FUNCTION m04_member_access(text), member_documents(text), m04_member_share_readable(text, text),
  member_journals(text), member_can_read_object(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m04_member_access(text), member_documents(text), m04_member_share_readable(text, text),
  member_journals(text), member_can_read_object(text, text) TO qllh_app;

-- --- RLS ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['UploadReservation','Folder','Document','DocumentPrivateNote','DocumentVersion','DocumentShare',
    'LessonDocument','Journal','JournalRevision','JournalAttachment','JournalImage','JournalRevisionImage',
    'JournalPrivateNote','JournalTemplate','CompletionMaterial'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  -- Giáo viên + worker có workspace: đọc/ghi trong workspace (m03_workspace_writer
  -- loại STUDENT/MEMBER và mọi ngữ cảnh M02).
  FOREACH t IN ARRAY ARRAY['UploadReservation','Folder','Document','DocumentVersion','DocumentShare','LessonDocument',
    'Journal','JournalRevision','JournalAttachment','JournalImage','JournalRevisionImage','JournalTemplate','CompletionMaterial'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer()) WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer())',
      lower(t) || '_workspace', t);
  END LOOP;
  -- Chỉ giáo viên (ghi chú riêng): không cho worker hay ngữ cảnh khác.
  FOREACH t IN ARRAY ARRAY['DocumentPrivateNote','JournalPrivateNote'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'') WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'')',
      lower(t) || '_teacher', t);
  END LOOP;
END $$;

-- Sweeper quét xuyên workspace (SYSTEM, chưa gắn workspace): chỉ đọc để tìm
-- dự trữ hết hạn và nhật ký hẹn giờ; xử lý từng hàng trong ngữ cảnh workspace.
CREATE POLICY "upload_reservation_system_scan" ON "UploadReservation" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');
CREATE POLICY "journal_system_scan" ON "Journal" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');

-- MediaAsset: học viên (STUDENT/MEMBER) KHÔNG đọc bảng (M04-D08). Ngữ cảnh MEMBER
-- của M03 có gắn app.workspace_id của giáo viên nên phải loại tường minh.
DROP POLICY media_asset_owner ON "MediaAsset";
CREATE POLICY media_asset_owner ON "MediaAsset" FOR ALL
USING (
  "ownerUserId" = current_setting('app.user_id', true)
  OR ("workspaceId" IS NOT NULL AND "workspaceId" = current_setting('app.workspace_id', true)
      AND COALESCE(current_setting('app.actor_role', true), '') NOT IN ('STUDENT', 'MEMBER'))
)
WITH CHECK (
  "ownerUserId" = current_setting('app.user_id', true)
  OR ("workspaceId" IS NOT NULL AND "workspaceId" = current_setting('app.workspace_id', true)
      AND COALESCE(current_setting('app.actor_role', true), '') NOT IN ('STUDENT', 'MEMBER'))
);

-- --- GRANT -------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "UploadReservation", "Folder", "Document", "DocumentPrivateNote", "DocumentVersion", "DocumentShare",
  "LessonDocument", "Journal", "JournalRevision", "JournalAttachment", "JournalImage", "JournalRevisionImage",
  "JournalPrivateNote", "JournalTemplate"
TO qllh_app;
-- Chỉ ghi thêm.
GRANT SELECT, INSERT ON "CompletionMaterial" TO qllh_app;
