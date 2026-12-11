-- Realtime (ADR 0012): tín hiệu LISTEN/NOTIFY, không đổi bảng.
-- NOTIFY chỉ được giao khi transaction commit, nên rollback không phát gì.
-- Payload chỉ chứa định danh (không dữ liệu nghiệp vụ, không link họp —
-- NOTIFY-011); client luôn tải chi tiết qua API đã kiểm quyền (NOTIFY-005).

-- 1) Thông báo web mới → web (SSE) đẩy tới đúng người nhận.
CREATE OR REPLACE FUNCTION qllh_notify_notification() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify(
    'qllh_realtime',
    json_build_object(
      'u', NEW."userId",
      'id', NEW.id,
      'k', NEW.kind,
      'c', NEW.category
    )::text
  );
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Notification_realtime_notify"
AFTER INSERT ON "Notification"
FOR EACH ROW EXECUTE FUNCTION qllh_notify_notification();

-- 2) Outbox mới → worker chạy outbox-dispatch ngay thay vì chờ chu kỳ 5 giây.
-- FOR EACH STATEMENT + payload rỗng: Postgres gộp các NOTIFY trùng trong
-- cùng transaction thành một.
CREATE OR REPLACE FUNCTION qllh_notify_outbox() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('qllh_outbox', '');
  RETURN NULL;
END;
$$;

CREATE TRIGGER "OutboxEvent_realtime_notify"
AFTER INSERT ON "OutboxEvent"
FOR EACH STATEMENT EXECUTE FUNCTION qllh_notify_outbox();
