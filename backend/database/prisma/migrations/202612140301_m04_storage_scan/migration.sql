-- M04 lưu trữ (thiết kế 8.3, 8.6, 8.7): worker quét MediaAsset của mọi
-- workspace để thử lại xử lý lỗi, xử lý lượt tải bị sót outbox, xóa đã đánh
-- dấu và đối soát. Chỉ đọc, chỉ ngữ cảnh SYSTEM không gắn workspace; mọi thao
-- tác ghi vẫn đi qua ngữ cảnh SYSTEM của đúng workspace (`media_asset_owner`).
CREATE POLICY "media_asset_system_scan" ON "MediaAsset" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');
