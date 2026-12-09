-- Job đối soát usage hằng ngày (M02, quyết định chủ dự án 09/12/2026): worker
-- SYSTEM cần liệt kê MỌI workspace có dòng WorkspaceUsage, kể cả workspace chưa
-- từng có lời mời/đơn. Chỉ SELECT, chỉ khi ngữ cảnh SYSTEM không gắn workspace
-- (quét xuyên workspace), giống invitation_system_scan/application_system_scan.
-- Ghi (sửa bộ đếm) vẫn đi qua policy workspace_usage_write với ngữ cảnh SYSTEM
-- có workspace.
CREATE POLICY "workspace_usage_system_scan" ON "WorkspaceUsage" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');
