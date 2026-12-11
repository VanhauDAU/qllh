-- ADR 0013 (đợt 2): xóa nhật ký buổi học, thêm Nhận xét theo buổi.
-- Thiết kế: docs/02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md mục 3 và 6.
-- Chạy bằng owner (giống các migration trước). Bảng có FORCE RLS nên tạm
-- NO FORCE khi sửa dữ liệu rồi bật lại.

-- --- 1. Dữ liệu nhật ký trước khi xóa bảng -----------------------------------
-- Ảnh nhật ký → ORPHANED quá hạn: job hằng ngày (sweepOrphans) đánh dấu xóa,
-- xóa object trên bucket và trừ dung lượng như mọi ảnh mồ côi khác.
ALTER TABLE "MediaAsset" NO FORCE ROW LEVEL SECURITY;
UPDATE "MediaAsset"
SET status = 'ORPHANED', "updatedAt" = now() - interval '3650 days'
WHERE purpose = 'JOURNAL_IMAGE' AND status IN ('READY', 'TRASHED', 'ORPHANED') AND "deletedAt" IS NULL;
ALTER TABLE "MediaAsset" FORCE ROW LEVEL SECURITY;

-- Byte ảnh nhật ký còn lại chuyển sang nhóm chung (mediaBytes); tổng readyBytes không đổi.
ALTER TABLE "WorkspaceUsage" NO FORCE ROW LEVEL SECURITY;
UPDATE "WorkspaceUsage" SET "mediaBytes" = "mediaBytes" + "journalBytes" WHERE "journalBytes" <> 0;
ALTER TABLE "WorkspaceUsage" FORCE ROW LEVEL SECURITY;

-- Tài liệu giữ lại cho học viên đã kết thúc: bỏ mục nhật ký.
ALTER TABLE "CompletionMaterial" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "CompletionMaterial" WHERE kind = 'JOURNAL';
ALTER TABLE "CompletionMaterial" FORCE ROW LEVEL SECURITY;
ALTER TABLE "CompletionMaterial" DROP CONSTRAINT "completion_material_shape";
ALTER TABLE "CompletionMaterial"
  ADD CONSTRAINT "completion_material_shape" CHECK ("kind" = 'DOCUMENT' AND "shareId" IS NOT NULL AND "versionId" IS NOT NULL);

-- --- 2. Hàm/projection phụ thuộc bảng nhật ký --------------------------------
DROP FUNCTION IF EXISTS member_can_read_object(text, text);
DROP FUNCTION IF EXISTS member_journals(text);
ALTER TABLE "Classroom" DROP CONSTRAINT IF EXISTS "class_next_journal_seq";
ALTER TABLE "WorkspaceUsage" DROP CONSTRAINT IF EXISTS "usage_journal_bytes";

-- CreateEnum
CREATE TYPE "FeedbackRating" AS ENUM ('NEEDS_EFFORT', 'OK', 'GREAT', 'EXCELLENT');

-- DropForeignKey
ALTER TABLE "CompletionMaterial" DROP CONSTRAINT "CompletionMaterial_workspaceId_revisionId_fkey";

-- DropForeignKey
ALTER TABLE "Journal" DROP CONSTRAINT "Journal_workspaceId_classId_fkey";

-- DropForeignKey
ALTER TABLE "Journal" DROP CONSTRAINT "Journal_workspaceId_draftRevisionId_fkey";

-- DropForeignKey
ALTER TABLE "Journal" DROP CONSTRAINT "Journal_workspaceId_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "Journal" DROP CONSTRAINT "Journal_workspaceId_publishedRevisionId_fkey";

-- DropForeignKey
ALTER TABLE "JournalAttachment" DROP CONSTRAINT "JournalAttachment_workspaceId_revisionId_fkey";

-- DropForeignKey
ALTER TABLE "JournalAttachment" DROP CONSTRAINT "JournalAttachment_workspaceId_shareId_fkey";

-- DropForeignKey
ALTER TABLE "JournalAttachment" DROP CONSTRAINT "JournalAttachment_workspaceId_versionId_fkey";

-- DropForeignKey
ALTER TABLE "JournalImage" DROP CONSTRAINT "JournalImage_workspaceId_assetId_fkey";

-- DropForeignKey
ALTER TABLE "JournalImage" DROP CONSTRAINT "JournalImage_workspaceId_journalId_fkey";

-- DropForeignKey
ALTER TABLE "JournalPrivateNote" DROP CONSTRAINT "JournalPrivateNote_workspaceId_journalId_fkey";

-- DropForeignKey
ALTER TABLE "JournalRevision" DROP CONSTRAINT "JournalRevision_workspaceId_journalId_fkey";

-- DropForeignKey
ALTER TABLE "JournalRevisionImage" DROP CONSTRAINT "JournalRevisionImage_workspaceId_imageId_fkey";

-- DropForeignKey
ALTER TABLE "JournalRevisionImage" DROP CONSTRAINT "JournalRevisionImage_workspaceId_revisionId_fkey";

-- DropForeignKey
ALTER TABLE "JournalTemplate" DROP CONSTRAINT "JournalTemplate_workspaceId_fkey";

-- AlterTable
ALTER TABLE "Classroom" DROP COLUMN "nextJournalSeq";

-- AlterTable
ALTER TABLE "CompletionMaterial" DROP COLUMN "journalId",
DROP COLUMN "revisionId";

-- AlterTable
ALTER TABLE "WorkspaceUsage" DROP COLUMN "journalBytes";

-- DropTable
DROP TABLE "Journal";

-- DropTable
DROP TABLE "JournalAttachment";

-- DropTable
DROP TABLE "JournalImage";

-- DropTable
DROP TABLE "JournalPrivateNote";

-- DropTable
DROP TABLE "JournalRevision";

-- DropTable
DROP TABLE "JournalRevisionImage";

-- DropTable
DROP TABLE "JournalTemplate";

-- DropEnum
DROP TYPE "JournalAttachmentKind";

-- DropEnum
DROP TYPE "JournalObjectiveStatus";

-- DropEnum
DROP TYPE "JournalStatus";

-- DropEnum
DROP TYPE "JournalUnpublishReason";

-- CreateTable
CREATE TABLE "LessonFeedback" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "rating" "FeedbackRating",
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "message" VARCHAR(2000) NOT NULL DEFAULT '',
    "sentRating" "FeedbackRating",
    "sentTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sentCustomTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sentMessage" VARCHAR(2000),
    "sentAt" TIMESTAMPTZ,
    "sentById" TEXT,
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "hiddenAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LessonFeedback_workspaceId_membershipId_idx" ON "LessonFeedback"("workspaceId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonFeedback_workspaceId_id_key" ON "LessonFeedback"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LessonFeedback_workspaceId_lessonId_membershipId_key" ON "LessonFeedback"("workspaceId", "lessonId", "membershipId");

-- AddForeignKey
ALTER TABLE "LessonFeedback" ADD CONSTRAINT "LessonFeedback_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonFeedback" ADD CONSTRAINT "LessonFeedback_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonFeedback" ADD CONSTRAINT "LessonFeedback_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP FUNCTION IF EXISTS m04_guard_published_revision();
DROP FUNCTION IF EXISTS m04_guard_revision_children();

-- --- 3. Kiểm tra liên kết M04 không còn nhánh nhật ký ------------------------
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
  ELSIF TG_TABLE_NAME = 'CompletionMaterial' THEN
    IF NEW."shareId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "DocumentShare" s WHERE s.id = NEW."shareId" AND s."classId" = NEW."classId" AND s."versionId" = NEW."versionId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH completionMaterial.share' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'LessonFeedback' THEN
    -- Học viên thuộc đúng lớp của buổi.
    IF NOT EXISTS (
      SELECT 1 FROM "Lesson" l JOIN "Membership" m ON m."classId" = l."classId"
      WHERE l.id = NEW."lessonId" AND m.id = NEW."membershipId") THEN
      RAISE EXCEPTION 'M04_LINK_MISMATCH lessonFeedback.membership' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- Học viên đọc object: chỉ còn tài liệu (ảnh nhật ký ngừng dùng).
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
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION member_can_read_object(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_can_read_object(text, text) TO qllh_app;

-- --- 4. LessonFeedback: ràng buộc, bất biến, RLS -----------------------------
ALTER TABLE "LessonFeedback"
  ADD CONSTRAINT "feedback_custom_tags" CHECK (cardinality("customTags") <= 5 AND cardinality("sentCustomTags") <= 5),
  ADD CONSTRAINT "feedback_tags" CHECK (cardinality("tags") <= 20 AND cardinality("sentTags") <= 20),
  ADD CONSTRAINT "feedback_send_count" CHECK ("sendCount" >= 0),
  ADD CONSTRAINT "feedback_sent" CHECK (("sentAt" IS NULL) = ("sentRating" IS NULL) AND ("sentAt" IS NULL) = ("sentById" IS NULL)
    AND ("sentAt" IS NULL) = ("sendCount" = 0));
CREATE TRIGGER lesson_feedback_immutable BEFORE UPDATE ON "LessonFeedback" FOR EACH ROW
  EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'membershipId', 'createdById');
CREATE CONSTRAINT TRIGGER lesson_feedback_links AFTER INSERT ON "LessonFeedback"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m04_check_links();

ALTER TABLE "LessonFeedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LessonFeedback" FORCE ROW LEVEL SECURITY;
-- Giáo viên + worker (gửi thông báo) trong workspace.
CREATE POLICY "lessonfeedback_workspace" ON "LessonFeedback" FOR ALL
  USING ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer())
  WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer());
CREATE POLICY "lessonfeedback_owner_lookup" ON "LessonFeedback" FOR SELECT TO CURRENT_USER USING (true);
GRANT SELECT, INSERT, UPDATE ON "LessonFeedback" TO qllh_app;

-- --- 5. Projection cho học viên (Q01) ----------------------------------------
-- Chỉ bản ĐÃ GỬI, của chính membership, chưa ẩn, buổi không bị hủy. Nhận xét là
-- kết quả học tập nên học viên đã kết thúc lớp (COMPLETED) vẫn xem được.
CREATE OR REPLACE FUNCTION member_lesson_feedback(p_membership_id text)
RETURNS TABLE (
  "lessonId" text, "lessonCode" text, "lessonTitle" text, "startsAt" timestamptz,
  rating "FeedbackRating", tags text[], "customTags" text[], message text,
  "sentAt" timestamptz, "sendCount" integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT f."lessonId", l.code, l.title, l."startsAt",
    f."sentRating", f."sentTags", f."sentCustomTags", f."sentMessage"::text,
    f."sentAt", f."sendCount"
  FROM "Membership" m
  JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  JOIN "User" u ON u.id = ws."userId"
  JOIN "Workspace" w ON w.id = m."workspaceId"
  JOIN "LessonFeedback" f ON f."membershipId" = m.id
  JOIN "Lesson" l ON l.id = f."lessonId"
  WHERE m.id = p_membership_id
    AND ws."userId" = NULLIF(current_setting('app.user_id', true), '')
    AND u.status = 'ACTIVE' AND w.status = 'ACTIVE'
    AND m.status IN ('ACTIVE', 'PAUSED', 'COMPLETED')
    AND f."sentAt" IS NOT NULL AND f."hiddenAt" IS NULL
    AND l.status IN ('SCHEDULED', 'COMPLETED')
  ORDER BY l."startsAt" DESC, l.id
$$;
REVOKE ALL ON FUNCTION member_lesson_feedback(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_lesson_feedback(text) TO qllh_app;
