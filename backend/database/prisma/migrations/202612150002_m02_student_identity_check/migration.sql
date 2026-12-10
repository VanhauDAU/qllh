-- ADR 0009: tài khoản Student do giáo viên cấp đang ACTIVE nhưng chưa có số
-- điện thoại; học viên bổ sung ở lần đăng nhập đầu (cờ mustChangePassword).
-- Mọi tài khoản ACTIVE khác vẫn bắt buộc có số điện thoại như M01.
ALTER TABLE "User" DROP CONSTRAINT "User_active_identity_check";
ALTER TABLE "User" ADD CONSTRAINT "User_active_identity_check"
CHECK (
  "status" <> 'ACTIVE'::"UserStatus"
  OR (
    "emailVerified" = true
    AND (
      "phoneE164" IS NOT NULL
      OR ("role" = 'STUDENT'::"Role" AND "mustChangePassword" = true)
    )
  )
);
