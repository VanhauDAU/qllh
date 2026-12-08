# Ranh giới ba cổng ở backend

- `access.ts`: quyết định khách/chuyển cổng/TOTP/trang chờ dựa trên session M01. Bao gồm cả cổng học viên; hiện chưa có API nghiệp vụ học viên.
- `admin.ts`: adapter xác thực Admin + TOTP cho các route quản trị; tùy chọn re-auth nhạy cảm vẫn do route yêu cầu.
- `teacher.ts`: adapter xác thực giáo viên cho các route workspace và hồ sơ công khai dạng draft.

Các adapter gọi `getM01Actor`; chúng không tạo API server riêng và không thay policy trong `backend/services/src/m01`. API tiếp tục nhóm theo tài nguyên tại `frontend/src/app/api/m01`; route chỉ gọi adapter và service. Chỉ thêm logic riêng của học viên/giáo viên/quản trị khi nghiệp vụ đó được yêu cầu.
