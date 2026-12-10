# ADR 0005 — Triển khai production giai đoạn đầu: R2, không ClamAV

Trạng thái: Accepted, 10/12/2026.

## Bối cảnh

Chủ dự án chuẩn bị đưa QLLH lên tên miền `eduvh.click`, ưu tiên hạ tầng miễn phí cho giai đoạn đầu (một VPS, đề xuất Oracle Cloud Always Free ARM). Compose production của bộ khung còn chạy RustFS và ClamAV; [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) yêu cầu R2 Standard cho dữ liệu thật và sao lưu vào kho độc lập. ClamAV cần khoảng 1,5–2 GB RAM, và chủ dự án quyết định không dùng ClamAV.

## Quyết định

1. `compose.production.yaml` chỉ chạy `db`, `migrate`, `worker`, `web`, `caddy`. Tệp lưu trên bucket R2 production riêng (private, CORS chỉ cho domain thật); thiếu endpoint/region/bucket R2 hoặc `BETTER_AUTH_URL` thì Compose dừng ngay.
2. Thêm cấu hình tường minh `VIRUS_SCANNER=none` (production đặt sẵn). Khi đó `isVirusScanEnabled()` luôn trả về tắt, health web/worker không đòi ClamAV, trang Admin báo máy quét “Không triển khai” và ẩn công tắc. Thiếu biến hoặc giá trị khác đều coi là có ClamAV, nên local/test giữ nguyên hành vi cũ.
3. Ảnh vẫn qua kiểm tra byte/MIME/chữ ký/kích thước và xử lý lại bằng Sharp; `scanResult` ghi `SKIPPED_SCAN_DISABLED` để rà soát lại khi có máy quét.
4. `scripts/backup.sh` dump PostgreSQL rồi chép bucket R2 bằng image `rclone/rclone` (không thêm dependency vào workspace), nén, mã hóa bằng `age`, gửi `scp` ra máy ngoài VPS và ghi `BackupRunSummary`. `scripts/restore.sh` chỉ khôi phục vào database trống và bucket R2 trống.

## Hệ quả

- Rủi ro chấp nhận: tệp độc hại có thể được lưu và phát tán. Hiện chỉ có upload ảnh, luôn được mã hóa lại nên rủi ro thấp; **trước khi mở upload tài liệu/bài tập/bài nộp (M04/M05) phải triển khai lại máy quét** hoặc có quyết định mới. Quyết định mới đã có ngày 10/12/2026: không dùng ClamAV ở mọi môi trường, thay bằng các lớp kiểm tra ở [ADR 0007](0007-m04-storage-library-journal.md).
- Bật lại quét: thêm dịch vụ ClamAV vào compose production, bỏ `VIRUS_SCANNER=none`, đặt `CLAMAV_HOST`; công tắc Admin hoạt động trở lại.
- Thay đổi chưa được chứng nhận trên hạ tầng đích. Trước khi nhận dữ liệu thật phải deploy, kiểm tra upload/thư/health và thử khôi phục một bản sao lưu theo [hướng dẫn triển khai](../06-deployment/README.md).
