# Quy tắc lưu trữ tệp và media QLLH V1

Trạng thái: **bắt buộc khi phát triển QLLH**, ghi nhận ngày 08/12/2026 theo yêu cầu chủ dự án.

Nguồn: `Quy-tac-luu-tru-QLLH-V1.docx`, phiên bản V1.0, “Quy định triển khai”, do chủ dự án cung cấp. Bản Markdown này lưu đầy đủ các quy tắc và giới hạn để người và AI đọc trực tiếp trong repo. Khi chủ dự án sửa quy định, cập nhật tài liệu này và ADR liên quan cùng nhau. Không tự thay giới hạn theo mặc định của thư viện.

**Đơn vị dung lượng (STORAGE-012):** thập phân, 1 KB = 1.000 byte, 1 MB = 1.000.000 byte, 1 GB = 1.000.000.000 byte. Áp dụng cho mọi giới hạn trong tài liệu này, kiểm tra ở backend và hiển thị trên giao diện (chủ dự án xác nhận 09/12/2026).

## 1. Nền tảng lưu trữ

- Cloudflare R2 **Standard** lưu tệp; PostgreSQL lưu metadata, thư mục, phiên bản và quyền.
- CDN phục vụ media đã xuất bản. Tách bucket public/private.
- Không lưu tệp lâu dài trên backend hoặc Base64 trong database.
- Google Drive/YouTube chỉ dùng làm link; chưa dùng Cloudinary/Stream.

## 2. Media và hình ảnh

| Mục đích                    | Định dạng            | Tối đa/tệp | Số lượng   |
| --------------------------- | -------------------- | ---------- | ---------- |
| Avatar giáo viên / học viên | JPG, JPEG, PNG, WebP | 5 MB       | 1/người    |
| Logo trung tâm              | JPG, JPEG, PNG, WebP | 5 MB       | 1          |
| Ảnh bìa                     | JPG, JPEG, PNG, WebP | 10 MB      | 1          |
| Ảnh giới thiệu giáo viên    | JPG, JPEG, PNG, WebP | 10 MB      | 5          |
| Ảnh trang giới thiệu        | JPG, JPEG, PNG, WebP | 10 MB      | 30/trang   |
| Ảnh bài học                 | JPG, JPEG, PNG, WebP | 20 MB      | Theo quota |
| Favicon                     | PNG, ICO             | 1 MB       | 1          |

## 3. Tài liệu giảng dạy

| Loại                   | Định dạng cho phép   | Tối đa/tệp  |
| ---------------------- | -------------------- | ----------- |
| PDF                    | PDF                  | 100 MB      |
| Word                   | DOCX                 | 50 MB       |
| Excel                  | XLSX                 | 50 MB       |
| PowerPoint             | PPTX                 | 100 MB      |
| Văn bản / dữ liệu bảng | TXT / CSV            | 5 / 20 MB   |
| Hình ảnh               | JPG, JPEG, PNG, WebP | 20 MB       |
| Âm thanh               | MP3, M4A, WAV, OGG   | 50 MB       |
| Video ngắn             | MP4, WebM            | 200 MB      |
| Ảnh động               | GIF                  | 10 MB       |
| Liên kết ngoài         | HTTPS URL            | 2.048 ký tự |

DOC, XLS, PPT (Office đời cũ) bị bỏ khỏi danh sách cho phép theo quyết định của chủ dự án ngày 10/12/2026 ([ADR 0007](../adr/0007-m04-storage-library-journal.md), M04 Q11): khi không có máy quét virus thì không kiểm được macro trong các định dạng này.

Video dài: ưu tiên link ngoài. Hỗ trợ âm thanh từ V1 để phục vụ luyện nghe, nói và phát âm.

## 4. Tệp bài tập và bài nộp

| Quy định                  | Giáo viên giao bài | Học viên nộp bài |
| ------------------------- | ------------------ | ---------------- |
| Số tệp tối đa mỗi bài     | 10                 | 5                |
| Dung lượng tối đa mỗi tệp | 100 MB             | 50 MB            |
| Tổng dung lượng mỗi bài   | 300 MB             | 150 MB           |
| Nộp văn bản trực tiếp     | Có                 | Có               |
| Độ dài văn bản tối đa     | 30.000 ký tự       | 20.000 ký tự     |
| Số liên kết HTTPS tối đa  | 10                 | 5                |
| Ghi âm / video ngắn       | Có                 | Có               |
| Tệp thực thi / tệp nén    | Không              | Không            |

Áp dụng giới hạn thấp hơn giữa loại tệp và chức năng. Ví dụ: ảnh bài nộp tối đa 20 MB; video đề bài tối đa 100 MB.

## 5. Định dạng bị chặn

| Nhóm                | Ví dụ                                            |
| ------------------- | ------------------------------------------------ |
| Thực thi / hệ thống | EXE, MSI, APK, BAT, CMD, COM, DLL, SYS, ISO, DMG |
| Script / website    | JS, PHP, PY, SH, PS1, VBS, HTML, HTM             |
| Ảnh có mã hoạt động | SVG                                              |
| Office chứa macro   | DOCM, XLSM, PPTM                                 |
| Office đời cũ       | DOC, XLS, PPT (từ 10/12/2026, ADR 0007)          |
| Tệp nén             | ZIP, RAR, 7Z, TAR, GZ                            |
| Không xác định      | Không có đuôi hoặc ngoài danh sách cho phép      |

## 6. Bảo mật, dung lượng và vòng đời

- **Kiểm tra tệp:** allowlist; kiểm tra phần mở rộng, MIME, chữ ký/nội dung và dung lượng; quét mã độc trước khi cho truy cập. Ngoại lệ do chủ dự án quyết định: Admin có thể tắt quét virus (09/12/2026) và triển khai giai đoạn đầu không có máy quét (10/12/2026, [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md)); xem mục 7.
- **Quota:** khởi điểm 5 GB/không gian giáo viên, có thể cấu hình tăng; kiểm tra ở backend.
- **Phân quyền:** tệp mặc định riêng tư; chỉ media đã xuất bản được công khai. Kiểm tra workspace, lớp, trạng thái học và quyền từng bài ở máy chủ.
- **Truy cập:** signed URL 1–5 phút; nếu cần thu hồi tức thì, kiểm tra quyền mỗi yêu cầu qua backend/Worker.
- **Thư mục và phiên bản:** thư mục ảo; di chuyển không đổi quyền. Chia sẻ một tệp cho nhiều lớp; bản mới không ghi đè bản cũ.
- **Bài nộp:** tự thay trước hạn thì giữ bản mới nhất. Giáo viên yêu cầu nộp lại thì giữ bản trước để đối chiếu.
- **Vận hành:** dọn tệp không còn tham chiếu; tối ưu ảnh; sao lưu database và tệp vào kho độc lập, thử khôi phục trước khi chạy thật.

## 7. Áp dụng vào bộ khung hiện tại

Phần này ghi trạng thái repo, không bổ sung hoặc thay đổi giới hạn trong tài liệu nguồn:

- R2 Standard là đích triển khai thật. RustFS/S3 đang có trong Docker chỉ phục vụ phát triển và kiểm thử local; không thay thế quyết định dùng R2.
- M01 đã triển khai lát cắt avatar/ảnh support: signed upload vào private quarantine, metadata PostgreSQL, kiểm tra byte/MIME/chữ ký ảnh, ClamAV, xử lý ảnh và chỉ gắn tham chiếu sau READY. Phần này đã có integration test với RustFS + ClamAV local và được nghiệm thu cùng M01 (09/12/2026); chưa chứng nhận R2/production.
- Trình duyệt tải ảnh thẳng lên kho bằng signed URL nên bucket cần CORS chỉ cho origin của ứng dụng (`STORAGE_CORS_ORIGINS`, mặc định `BETTER_AUTH_URL`; phương thức PUT/GET/HEAD). `ensureBucket` (worker khởi động và `infra:init`) tự áp dụng; CORS không làm bucket công khai. Khi chuyển sang R2, cấu hình CORS tương đương trên bucket R2.
- **Công tắc quét virus (quyết định của chủ dự án, 09/12/2026):** Admin bật/tắt ở trang Cấu hình (`media.virus_scan_enabled`, mặc định bật). Mỗi lần đổi phải nhập lý do và được ghi nhật ký `system.setting.updated`. Khi tắt, ảnh mới vẫn qua kiểm tra byte/MIME/chữ ký/kích thước và xử lý Sharp nhưng không qua ClamAV; `scanResult` ghi `SKIPPED_SCAN_DISABLED` để rà soát lại sau. Khi tắt, kiểm tra sức khỏe worker không đòi ClamAV. Rủi ro: tệp độc hại có thể được lưu và phát tán tới người dùng khác; chỉ tắt khi bảo trì máy quét và bật lại sớm nhất có thể. Đọc cấu hình lỗi thì coi như đang bật.
- **Triển khai không có máy quét (quyết định của chủ dự án, 10/12/2026, [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md)):** production giai đoạn đầu không chạy ClamAV. Chỉ bật bằng cấu hình tường minh `VIRUS_SCANNER=none` (thiếu biến hoặc giá trị khác đều coi là có máy quét). Khi đó quét luôn tắt bất kể công tắc Admin, ảnh vẫn qua kiểm tra byte/MIME/chữ ký/kích thước và xử lý Sharp, `scanResult` ghi `SKIPPED_SCAN_DISABLED`; health web/worker không đòi ClamAV; trang Admin báo “Không triển khai” và ẩn công tắc. Rủi ro như khi tắt quét. Ngày 10/12/2026 chủ dự án quyết định **không dùng ClamAV ở mọi môi trường** và mở upload tài liệu M04 không quét virus ([ADR 0007](../adr/0007-m04-storage-library-journal.md)). Bù lại:
  - allowlist theo mục đích, kiểm tra đuôi + chữ ký byte + cấu trúc tối thiểu;
  - DOCX/XLSX/PPTX không được chứa macro (`vbaProject.bin`), Office đời cũ bị chặn;
  - ảnh luôn xử lý lại và bỏ EXIF/GPS;
  - tệp được phục vụ qua máy chủ với `X-Content-Type-Options: nosniff` và `Content-Security-Policy: sandbox`; Office/CSV không bao giờ để trình duyệt tự mở: giao diện tải byte qua route kiểm quyền rồi tự đọc và vẽ lại thành phần tử React (không chạy macro, không nhúng nguyên bản — quyết định của chủ dự án 10/12/2026);
  - `scanResult = SKIPPED_SCAN_DISABLED` để quét bù nếu sau này có máy quét.

  Rủi ro chấp nhận: tệp đúng định dạng nhưng độc hại có thể tới máy người dùng. Bài tập/bài nộp (M05) áp dụng cùng cách này.

- Worker đọc ảnh cần quét dưới quyền chủ sở hữu (chuyển qua sự kiện outbox). Tác vụ dọn ảnh mồ côi (tải dở > 24 giờ, ảnh thay thế > 7 ngày, ảnh hỗ trợ không gắn > 7 ngày) chạy với ngữ cảnh `SYSTEM`: RLS chỉ cho đọc metadata/liên kết và chuyển sang `DELETED` (migration `202612090001_media_system_maintenance`).
- Kho tài liệu, phiên bản/chia sẻ, bài tập/bài nộp và public bucket/CDN chưa triển khai. Workspace quota engine đã có nhưng byte accounting đầy đủ cho các module này chỉ hoàn thiện ở M04/M05.
- Compose production dùng R2 (không chạy RustFS/ClamAV) và scripts backup/restore sao lưu PostgreSQL + bucket R2 vào kho độc lập ngoài VPS (10/12/2026, [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md)). Chưa chứng nhận trên hạ tầng đích: phải chạy và thử khôi phục trước khi nhận dữ liệu thật ([hướng dẫn triển khai](../06-deployment/README.md)).
- Khi triển khai upload, kiểm tra toàn bộ mục 1–6 cùng yêu cầu nghiệp vụ. Giới hạn request của framework/proxy, SDK hoặc UI không được âm thầm thay thế giới hạn ở đây.
