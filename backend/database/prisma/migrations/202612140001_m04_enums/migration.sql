-- M04 (thiết kế M04 mục 5.1, ADR 0007): enum mới và giá trị enum mới.
-- Tách khỏi migration nền vì giá trị thêm bằng ALTER TYPE … ADD VALUE chỉ dùng
-- được sau khi transaction thêm nó đã commit (policy/CHECK ở migration sau
-- tham chiếu 'JOURNAL_IMAGE', 'TRASHED'…).

-- CreateEnum
CREATE TYPE "FormatGroup" AS ENUM ('PDF', 'WORD', 'EXCEL', 'POWERPOINT', 'TEXT', 'CSV', 'IMAGE', 'GIF', 'AUDIO', 'VIDEO');

-- CreateEnum
CREATE TYPE "UploadReservationStatus" AS ENUM ('RESERVED', 'SETTLED', 'RELEASED');

-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('FILE', 'LINK');

-- CreateEnum
CREATE TYPE "ExternalProvider" AS ENUM ('YOUTUBE', 'DRIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "JournalStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'UNPUBLISHED');

-- CreateEnum
CREATE TYPE "JournalUnpublishReason" AS ENUM ('MANUAL', 'LESSON_CANCELLED');

-- CreateEnum
CREATE TYPE "JournalAttachmentKind" AS ENUM ('DOCUMENT', 'VOCAB_AUDIO');

-- CreateEnum
CREATE TYPE "JournalObjectiveStatus" AS ENUM ('NOT_ASSESSED', 'DONE', 'PARTIAL', 'NOT_DONE');

-- CreateEnum
CREATE TYPE "CompletionMaterialKind" AS ENUM ('DOCUMENT', 'JOURNAL');

-- AlterEnum
ALTER TYPE "MediaPurpose" ADD VALUE 'DOCUMENT_FILE';
ALTER TYPE "MediaPurpose" ADD VALUE 'DOCUMENT_THUMB';
ALTER TYPE "MediaPurpose" ADD VALUE 'JOURNAL_IMAGE';
ALTER TYPE "MediaPurpose" ADD VALUE 'ASSIGNMENT_FILE';
ALTER TYPE "MediaPurpose" ADD VALUE 'SUBMISSION_FILE';
ALTER TYPE "MediaPurpose" ADD VALUE 'TUITION_RECEIPT';

-- AlterEnum
ALTER TYPE "MediaStatus" ADD VALUE 'FAILED';
ALTER TYPE "MediaStatus" ADD VALUE 'TRASHED';
