-- Chính sách thu học phí của lớp (quyết định chủ dự án 10/12/2026, M02 Q15).
-- 5 hình thức: trọn khóa, theo buổi, theo giờ, theo tuần, theo tháng. "Theo gói
-- buổi" (Q14) trở thành gói đóng trước của hình thức theo buổi. Chi tiết cách
-- thu (đóng trước/đóng sau, kỳ thu, gói, trả góp, buổi vắng, hạn đóng) nằm ở
-- "feePolicy" — JSON do @qllh/domain kiểm tra. Lời mời và khoản phải thu chụp
-- lại chính sách cùng lựa chọn của từng học viên ("feeChoice"). Chỉ là cấu hình;
-- sinh hóa đơn/đợt thu thuộc M06.

-- 1. Kiểu FeeUnit mới (bỏ PACKAGE, thêm HOUR, WEEK).
ALTER TYPE "FeeUnit" RENAME TO "FeeUnit_old";
CREATE TYPE "FeeUnit" AS ENUM ('COURSE', 'SESSION', 'HOUR', 'WEEK', 'MONTH');

-- 2. Cột mới, tạm cho phép null để điền dữ liệu cũ.
ALTER TABLE "Classroom" ADD COLUMN "feePolicy" JSONB;
ALTER TABLE "Invitation" ADD COLUMN "feePolicy" JSONB, ADD COLUMN "feeChoice" JSONB;
ALTER TABLE "Receivable" ADD COLUMN "feePolicy" JSONB, ADD COLUMN "feeChoice" JSONB;

-- Bản chụp trên lời mời là bất biến; gỡ trigger trong lúc chuyển dữ liệu.
DROP TRIGGER invitation_immutable ON "Invitation";

-- 3. Chính sách mặc định theo hình thức cũ. Gói n buổi giá P → theo buổi,
--    đóng trước, một gói n buổi không giảm, giá mỗi buổi = P / n (làm tròn).
CREATE FUNCTION pg_temp.m02_default_fee_policy(unit text, package_sessions integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE unit
    WHEN 'MONTH' THEN jsonb_build_object(
      'unit', 'MONTH', 'timing', 'POSTPAID', 'period', 'CLASS_START', 'dueDays', NULL)
    WHEN 'SESSION' THEN jsonb_build_object(
      'unit', 'SESSION', 'timing', 'POSTPAID', 'cycle', 'END_OF_MONTH',
      'cycleSessions', NULL, 'packages', '[]'::jsonb, 'renewAtRemaining', 2,
      'absence', 'NOT_CHARGED', 'dueDays', NULL)
    WHEN 'PACKAGE' THEN jsonb_build_object(
      'unit', 'SESSION', 'timing', 'PREPAID', 'cycle', 'END_OF_MONTH',
      'cycleSessions', NULL,
      'packages', jsonb_build_array(jsonb_build_object(
        'sessions', package_sessions, 'discountPercent', 0, 'name', '')),
      'renewAtRemaining', 2, 'absence', 'NOT_CHARGED', 'dueDays', NULL)
    ELSE jsonb_build_object('unit', 'COURSE', 'installment', jsonb_build_object('mode', 'MONTHLY'))
  END
$$;

CREATE FUNCTION pg_temp.m02_default_fee_choice(unit text)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE unit
    WHEN 'COURSE' THEN jsonb_build_object('plan', 'FULL')
    WHEN 'SESSION' THEN jsonb_build_object('plan', 'POSTPAID')
    WHEN 'PACKAGE' THEN jsonb_build_object('plan', 'PACKAGE', 'packageIndex', 0)
    ELSE NULL
  END
$$;

UPDATE "Classroom" SET
  "feePolicy" = pg_temp.m02_default_fee_policy("feeUnit"::text, "feePackageSessions"),
  "baseFee" = CASE WHEN "feeUnit"::text = 'PACKAGE'
    THEN round("baseFee"::numeric / "feePackageSessions")::bigint ELSE "baseFee" END;

UPDATE "Invitation" SET
  "feePolicy" = pg_temp.m02_default_fee_policy("feeUnit"::text, "feePackageSessions"),
  "feeChoice" = pg_temp.m02_default_fee_choice("feeUnit"::text),
  "feeSnapshot" = CASE WHEN "feeUnit"::text = 'PACKAGE'
    THEN round("feeSnapshot"::numeric / "feePackageSessions")::bigint ELSE "feeSnapshot" END;

UPDATE "Receivable" SET
  "feePolicy" = pg_temp.m02_default_fee_policy("feeUnit"::text, "feePackageSessions"),
  "feeChoice" = pg_temp.m02_default_fee_choice("feeUnit"::text),
  "originalFee" = CASE WHEN "feeUnit"::text = 'PACKAGE'
    THEN round("originalFee"::numeric / "feePackageSessions")::bigint ELSE "originalFee" END;

-- Chạy ngay các trigger kiểm tra liên kết đang hoãn (DEFERRABLE) của các lệnh
-- UPDATE ở trên; còn hoãn thì ALTER TABLE bị từ chối.
SET CONSTRAINTS ALL IMMEDIATE;

-- 4. Đổi kiểu cột sang FeeUnit mới, bỏ cột số buổi mỗi gói.
ALTER TABLE "Classroom" DROP CONSTRAINT "class_fee_package_sessions";
ALTER TABLE "Invitation" DROP CONSTRAINT "invitation_fee_package_sessions";
ALTER TABLE "Receivable" DROP CONSTRAINT "receivable_fee_package_sessions";

ALTER TABLE "Classroom" ALTER COLUMN "feeUnit" DROP DEFAULT;
ALTER TABLE "Invitation" ALTER COLUMN "feeUnit" DROP DEFAULT;
ALTER TABLE "Receivable" ALTER COLUMN "feeUnit" DROP DEFAULT;

ALTER TABLE "Classroom" ALTER COLUMN "feeUnit" TYPE "FeeUnit" USING
  (CASE WHEN "feeUnit"::text = 'PACKAGE' THEN 'SESSION' ELSE "feeUnit"::text END)::"FeeUnit";
ALTER TABLE "Invitation" ALTER COLUMN "feeUnit" TYPE "FeeUnit" USING
  (CASE WHEN "feeUnit"::text = 'PACKAGE' THEN 'SESSION' ELSE "feeUnit"::text END)::"FeeUnit";
ALTER TABLE "Receivable" ALTER COLUMN "feeUnit" TYPE "FeeUnit" USING
  (CASE WHEN "feeUnit"::text = 'PACKAGE' THEN 'SESSION' ELSE "feeUnit"::text END)::"FeeUnit";

DROP TYPE "FeeUnit_old";

ALTER TABLE "Classroom" DROP COLUMN "feePackageSessions";
ALTER TABLE "Invitation" DROP COLUMN "feePackageSessions";
ALTER TABLE "Receivable" DROP COLUMN "feePackageSessions";

-- 5. Ràng buộc: chính sách là object cùng hình thức với cột feeUnit; lựa chọn
--    của học viên là object hoặc null. Nội dung chi tiết do domain kiểm tra.
ALTER TABLE "Classroom"
  ALTER COLUMN "feeUnit" SET DEFAULT 'COURSE',
  ALTER COLUMN "feePolicy" SET DEFAULT '{"unit":"COURSE","installment":{"mode":"MONTHLY"}}'::jsonb,
  ALTER COLUMN "feePolicy" SET NOT NULL,
  ADD CONSTRAINT "class_fee_policy" CHECK (
    jsonb_typeof("feePolicy") = 'object' AND "feePolicy" ->> 'unit' = "feeUnit"::text
  );

ALTER TABLE "Invitation"
  ALTER COLUMN "feeUnit" SET DEFAULT 'COURSE',
  ALTER COLUMN "feePolicy" SET DEFAULT '{"unit":"COURSE","installment":{"mode":"MONTHLY"}}'::jsonb,
  ALTER COLUMN "feePolicy" SET NOT NULL,
  ADD CONSTRAINT "invitation_fee_policy" CHECK (
    jsonb_typeof("feePolicy") = 'object' AND "feePolicy" ->> 'unit' = "feeUnit"::text
    AND ("feeChoice" IS NULL OR jsonb_typeof("feeChoice") = 'object')
  );

ALTER TABLE "Receivable"
  ALTER COLUMN "feeUnit" SET DEFAULT 'COURSE',
  ALTER COLUMN "feePolicy" SET DEFAULT '{"unit":"COURSE","installment":{"mode":"MONTHLY"}}'::jsonb,
  ALTER COLUMN "feePolicy" SET NOT NULL,
  ADD CONSTRAINT "receivable_fee_policy" CHECK (
    jsonb_typeof("feePolicy") = 'object' AND "feePolicy" ->> 'unit' = "feeUnit"::text
    AND ("feeChoice" IS NULL OR jsonb_typeof("feeChoice") = 'object')
  );

-- 6. Bản chụp học phí trên lời mời (số tiền, hình thức, chính sách, lựa chọn)
--    là bất biến.
CREATE TRIGGER invitation_immutable BEFORE UPDATE ON "Invitation" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'code', 'emailNormalized', 'feeSnapshot', 'feeUnit', 'feePolicy', 'feeChoice', 'issuedAt', 'expiresAt', 'source', 'issuedById');
