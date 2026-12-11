-- AUD3-01: phiên bản riêng của nháp điểm danh, để hai thiết bị không ghi đè nhau.
-- Chỉ thêm cột có giá trị mặc định nên bản code trước vẫn chạy được (rollback an toàn).
ALTER TABLE "AttendanceDraft" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
