-- ADR 0009 / M02 8.11: giáo viên cấp tài khoản Student với mật khẩu tạm.
-- Bản mã mật khẩu tạm chỉ giữ tới khi học viên đổi/đặt lại mật khẩu, bị cấp
-- lại hoặc hết hạn 7 ngày; không bao giờ lưu mật khẩu thô.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "StudentCredentialIssue" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT,
    "invitationId" TEXT,
    "userId" TEXT NOT NULL,
    "issuedById" TEXT NOT NULL,
    "passwordCipher" BYTEA,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "emailRequested" BOOLEAN NOT NULL DEFAULT true,
    "issuedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "consumedAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,

    CONSTRAINT "StudentCredentialIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentCredentialIssue_workspaceId_classId_issuedAt_idx" ON "StudentCredentialIssue"("workspaceId", "classId", "issuedAt");

-- CreateIndex
CREATE INDEX "StudentCredentialIssue_userId_issuedAt_idx" ON "StudentCredentialIssue"("userId", "issuedAt");

-- AddForeignKey
ALTER TABLE "StudentCredentialIssue" ADD CONSTRAINT "StudentCredentialIssue_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentCredentialIssue" ADD CONSTRAINT "StudentCredentialIssue_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentCredentialIssue" ADD CONSTRAINT "StudentCredentialIssue_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Mỗi học viên tối đa một mật khẩu tạm còn hiệu lực.
CREATE UNIQUE INDEX "student_credential_live" ON "StudentCredentialIssue" ("userId")
  WHERE "consumedAt" IS NULL AND "revokedAt" IS NULL;
ALTER TABLE "StudentCredentialIssue"
  ADD CONSTRAINT "student_credential_expiry" CHECK ("expiresAt" > "issuedAt");

-- RLS: giống bảng tenant M02 (giáo viên chủ workspace, SYSTEM của workspace).
ALTER TABLE "StudentCredentialIssue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StudentCredentialIssue" FORCE ROW LEVEL SECURITY;
CREATE POLICY "studentcredentialissue_workspace" ON "StudentCredentialIssue" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true) AND m02_workspace_writer())
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND m02_workspace_writer());

-- Học viên hoàn tất đăng nhập lần đầu / đặt lại mật khẩu: xóa mọi bản mã của
-- chính mình (gọi được trước khi có ngữ cảnh workspace).
CREATE OR REPLACE FUNCTION m02_consume_student_credentials(p_user_id text)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changed integer;
BEGIN
  UPDATE "StudentCredentialIssue"
     SET "consumedAt" = now(), "passwordCipher" = NULL
   WHERE "userId" = p_user_id AND "consumedAt" IS NULL AND "revokedAt" IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  UPDATE "StudentCredentialIssue" SET "passwordCipher" = NULL
   WHERE "userId" = p_user_id AND "passwordCipher" IS NOT NULL;
  RETURN changed;
END $$;

-- Sweeper: xóa bản mã đã hết hạn của mọi workspace.
CREATE OR REPLACE FUNCTION m02_purge_expired_student_credentials()
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changed integer;
BEGIN
  UPDATE "StudentCredentialIssue" SET "passwordCipher" = NULL
   WHERE "passwordCipher" IS NOT NULL AND "expiresAt" <= now();
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;

DO $$
BEGIN
  EXECUTE format('CREATE POLICY "student_credential_owner_all" ON "StudentCredentialIssue" FOR ALL TO %I USING (true) WITH CHECK (true)', current_user);
END $$;

REVOKE ALL ON FUNCTION m02_consume_student_credentials(text), m02_purge_expired_student_credentials() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m02_consume_student_credentials(text), m02_purge_expired_student_credentials() TO qllh_app;

GRANT SELECT, INSERT, UPDATE ON "StudentCredentialIssue" TO qllh_app;
