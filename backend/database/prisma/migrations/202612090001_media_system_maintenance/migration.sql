-- Tác vụ nền (worker) dọn ảnh mồ côi chạy với ngữ cảnh app.actor_role = 'SYSTEM'.
-- Vai trò người dùng chỉ có ADMIN/TEACHER/STUDENT nên request web không mang được 'SYSTEM';
-- chỉ `systemTransaction` trong worker đặt giá trị này.
-- Quyền hẹp: đọc metadata ảnh + liên kết hỗ trợ, và chỉ được chuyển ảnh sang DELETED.

CREATE POLICY media_system_select ON "MediaAsset" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM');

CREATE POLICY media_system_mark_deleted ON "MediaAsset" FOR UPDATE
USING (current_setting('app.actor_role', true) = 'SYSTEM')
WITH CHECK (
  current_setting('app.actor_role', true) = 'SYSTEM'
  AND "status" = 'DELETED'::"MediaStatus"
);

-- Cần thấy liên kết để không xóa nhầm ảnh đang được yêu cầu hỗ trợ sử dụng.
CREATE POLICY support_attachment_system_select ON "SupportAttachment" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM');
