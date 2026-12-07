# ADR 0002 — Quy tắc lưu trữ QLLH V1

Trạng thái: Accepted, 08/12/2026. Thay thế **phần lựa chọn lưu trữ triển khai thật** của ADR 0001; giữ nguyên các quyết định kiến trúc còn lại.

Chủ dự án yêu cầu mọi lần phát triển tiếp theo tuân thủ `Quy-tac-luu-tru-QLLH-V1.docx`. Bản đọc trực tiếp trong repo: [Quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md), bao gồm đầy đủ bảng định dạng, dung lượng, số lượng và vòng đời.

Quyết định: Cloudflare R2 Standard lưu tệp thật, PostgreSQL lưu metadata/thư mục/phiên bản/quyền; tách public/private và chỉ phục vụ media đã xuất bản qua CDN. RustFS hiện có chỉ dùng local/test. Không lưu tệp lâu dài ở backend hoặc Base64 trong database; Google Drive/YouTube chỉ là liên kết; chưa dùng Cloudinary/Stream.

Hệ quả khi triển khai chức năng: phải có kiểm tra nội dung tệp và quét mã độc trước truy cập, quota backend khởi điểm 5 GB/không gian, quyền tại máy chủ, signed URL 1–5 phút và các giới hạn theo cả loại tệp lẫn chức năng. Không tự thay chính sách khi thư viện/framework có giới hạn khác.

Phạm vi lần ghi nhận: cập nhật quy ước và docs để các lần code sau đọc lại. Chưa chuyển runtime sang R2, tạo bucket hoặc triển khai nghiệp vụ. Compose production và backup/restore dựa trên RustFS phải được điều chỉnh trước khi dùng thật.
