-- M05 (thiết kế mục 5.1, F-11): giá trị enum mới phải commit trước migration dùng nó.
-- @rollback safe: chỉ thêm một giá trị enum; bản trước không ghi và không đọc giá trị này.
ALTER TYPE "MediaPurpose" ADD VALUE IF NOT EXISTS 'GRADE_FILE';
