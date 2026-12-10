-- Hình thức tính học phí của lớp (quyết định chủ dự án 10/12/2026).
-- Lời mời và khoản phải thu chụp lại hình thức cùng số tiền; đổi hình thức
-- của lớp chỉ áp dụng cho lời mời phát hành sau. Dữ liệu cũ là trọn khóa.
CREATE TYPE "FeeUnit" AS ENUM ('COURSE', 'MONTH', 'SESSION', 'PACKAGE');

ALTER TABLE "Classroom"
  ADD COLUMN "feeUnit" "FeeUnit" NOT NULL DEFAULT 'COURSE',
  ADD COLUMN "feePackageSessions" INTEGER,
  ADD CONSTRAINT "class_fee_package_sessions" CHECK (
    ("feeUnit" = 'PACKAGE') = ("feePackageSessions" IS NOT NULL)
    AND ("feePackageSessions" IS NULL OR "feePackageSessions" BETWEEN 1 AND 200)
  );

ALTER TABLE "Invitation"
  ADD COLUMN "feeUnit" "FeeUnit" NOT NULL DEFAULT 'COURSE',
  ADD COLUMN "feePackageSessions" INTEGER,
  ADD CONSTRAINT "invitation_fee_package_sessions" CHECK (
    ("feeUnit" = 'PACKAGE') = ("feePackageSessions" IS NOT NULL)
    AND ("feePackageSessions" IS NULL OR "feePackageSessions" BETWEEN 1 AND 200)
  );

ALTER TABLE "Receivable"
  ADD COLUMN "feeUnit" "FeeUnit" NOT NULL DEFAULT 'COURSE',
  ADD COLUMN "feePackageSessions" INTEGER,
  ADD CONSTRAINT "receivable_fee_package_sessions" CHECK (
    ("feeUnit" = 'PACKAGE') = ("feePackageSessions" IS NOT NULL)
    AND ("feePackageSessions" IS NULL OR "feePackageSessions" BETWEEN 1 AND 200)
  );

-- Bản chụp học phí trên lời mời là bất biến, kể cả hình thức.
DROP TRIGGER invitation_immutable ON "Invitation";
CREATE TRIGGER invitation_immutable BEFORE UPDATE ON "Invitation" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'code', 'emailNormalized', 'feeSnapshot', 'feeUnit', 'feePackageSessions', 'issuedAt', 'expiresAt', 'source', 'issuedById');
