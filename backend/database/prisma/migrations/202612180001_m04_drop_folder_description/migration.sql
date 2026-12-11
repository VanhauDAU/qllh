-- Bỏ mô tả thư mục (quyết định của chủ dự án 11/12/2026): hộp thoại thư mục
-- chỉ còn tên và màu; mô tả cũ không hiển thị ở đâu nên xóa luôn dữ liệu.
ALTER TABLE "Folder" DROP COLUMN "description";
