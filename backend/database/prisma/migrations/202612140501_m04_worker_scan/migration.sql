-- M04 worker (thiết kế 12.6, 14): chia sẻ hẹn bắt đầu chỉ báo học viên khi
-- tới giờ. Sweeper mỗi phút quét DocumentShare của mọi workspace để tìm chia
-- sẻ vừa bắt đầu. Chỉ đọc, chỉ ngữ cảnh SYSTEM không gắn workspace; outbox và
-- thông báo vẫn ghi trong ngữ cảnh SYSTEM của đúng workspace.
CREATE POLICY "document_share_system_scan" ON "DocumentShare" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');
