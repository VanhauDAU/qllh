-- Job hằng ngày M03 (thiết kế mục 14): dọn AttendanceDraft của buổi đã hủy
-- quá 30 ngày. Bảng nháp chỉ có policy cho TEACHER nên worker (SYSTEM có
-- workspace) không xóa được. Thêm hai policy hẹp: SYSTEM chỉ ĐỌC/XÓA nháp
-- trong workspace đang xử lý (DELETE … WHERE cần cả SELECT); không cấp ghi
-- hay sửa, và không mở cho ngữ cảnh nào khác.
CREATE POLICY "attendancedraft_system_read" ON "AttendanceDraft" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true)
  AND current_setting('app.actor_role', true) = 'SYSTEM');
CREATE POLICY "attendancedraft_system_delete" ON "AttendanceDraft" FOR DELETE
USING ("workspaceId" = current_setting('app.workspace_id', true)
  AND current_setting('app.actor_role', true) = 'SYSTEM');
