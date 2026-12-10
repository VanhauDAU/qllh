-- Kho tài liệu (feat/m04-library): xóa vĩnh viễn tài liệu = ẩn khỏi kho.
-- Hàng Document/DocumentVersion giữ lại vì chia sẻ, buổi, nhật ký đã đăng và
-- CompletionMaterial tham chiếu tới (FK Restrict, thiết kế 8.6 STORAGE-044).
ALTER TABLE "Document" ADD COLUMN "purgedAt" TIMESTAMPTZ;
ALTER TABLE "Document"
  ADD CONSTRAINT "document_purged" CHECK ("purgedAt" IS NULL OR "trashedAt" IS NOT NULL);
