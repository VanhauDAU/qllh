# Frontend và design system

Theme có Sáng/Tối/Theo thiết bị, mặc định theo thiết bị. Cookie `theme` lưu 1 năm, bootstrap script trong head tránh chớp sai màu; cập nhật theo OS khi đang ở system. Cookie `locale` lưu `vi`, `en` hoặc `zh-CN`; next-intl format/render theo locale, không tự dịch nội dung.

Noto Sans (Latin + Vietnamese) và Noto Sans SC tự host qua Fontsource; unicode-range chỉ tải phần font cần thiết. Không giãn Hán tự, không giả chữ nghiêng. Tông màu "Bạc hà" dùng semantic tokens theo quy ước shadcn trong `frontend/ui/src/styles/theme.css` (sáng/tối, đạt tương phản AA); CSS class cũ của các màn M01 nằm ở `frontend/ui/src/styles/legacy.css`, import vào layer `components` để utility Tailwind luôn thắng. Trạng thái phải có chữ hoặc icon, focus rõ, vùng bấm 44px, giảm motion theo OS.

UI primitives lấy từ registry shadcn/ui style `base-nova` (Base UI + Tailwind + CVA), mã nằm trong `frontend/ui/src/components/` và import qua `@qllh/ui/components/<tên>`. Thêm component bằng `pnpm dlx shadcn@latest add <tên>` trong `frontend/ui` (đã có `components.json`); chỉ thêm khi cần. `Button/Input/Modal` export từ `@qllh/ui` là component cũ dùng class trong `legacy.css`, sẽ thay dần bằng component shadcn. TanStack Table/Query, React Hook Form/Zod và thư viện kéo thả đã có dependency, chưa tạo nghiệp vụ/editor.

Ba cổng `/hocvien`, `/giaovien`, `/admin` nằm dưới `frontend/src/app/(portals)/`, dùng chung form đăng nhập tại `frontend/src/features/portals/shared/`. Route group không đổi URL. Mỗi URL hiển thị form khi chưa xác thực, shell đúng vai trò khi đã xác thực; không có thanh chuyển cổng. `/` chuyển về `/hocvien`. Các luồng kích hoạt nằm tại `/giaovien/activate` và `/admin/activate`; TOTP tại `/admin/two-factor`. `/account` và các URL auth cũ chỉ chuyển hướng tương thích. Đường dẫn `/login?portal=...` chuyển về cổng tương ứng. Giao diện M01 bên trong ba cổng đã hoàn thành và có E2E với tài khoản đăng nhập tạm; mục nghiệp vụ của milestone sau hiển thị "Sắp có". Kiểm tra ba locale × hai theme ở mobile/desktop, bao gồm bộ gõ Trung và nội dung dài.

## Tiêu đề tab trình duyệt

Layout gốc đặt `title.template` là `%s · BichTaiEDU` (mặc định `BichTaiEDU`), nên mỗi trang chỉ trả phần tên riêng, dịch theo cookie `locale` qua `getTranslations`. Helper ở `frontend/src/lib/page-metadata.ts`:

- Trang tĩnh: `export const generateMetadata = titleFrom("navCourses");` — ưu tiên dùng lại nhãn menu hoặc tiêu đề trang có sẵn trong `frontend/i18n/src/*.ts`; khóa mới phải đủ vi/en/zh-CN.
- Mục `[section]` của ba cổng: lấy khóa qua `portalSectionTitleKey` (cùng bảng với menu); mục lạ để tiêu đề mặc định vì trang sẽ 404.
- Trang chi tiết của giáo viên: `teacherEntityTitle(nhãn, (actor) => tên)` (trong `teacher-page-title.ts`) cho ra "Tên lớp · Lớp học". Tên chỉ đọc qua dịch vụ có kiểm quyền; khách, sai vai trò, không có quyền hoặc không tồn tại chỉ thấy nhãn chung.
- Trang công khai/khách chỉ dùng dữ liệu mà trang đó vốn hiển thị công khai (trang tuyển sinh: "Tên lớp · Tên không gian"), đọc qua hàm bọc `cache` của React để không truy vấn hai lần.

`tests/unit/page-metadata.test.ts` quét mọi `page.tsx`/`not-found.tsx` dưới `frontend/src/app` (trừ `api/`) và fail nếu thiếu `metadata`/`generateMetadata`. Chỉ trang chuyển hướng ngay (không JSX) được ghi vào danh sách miễn kèm lý do; test cũng fail nếu trang được miễn không còn là trang chuyển hướng.

## Biểu mẫu nhạy cảm

Bấm gửi trước khi React hydrate xong thì trình duyệt tự gửi biểu mẫu; không ghi `method` là GET, đưa mật khẩu lên URL, lịch sử và nhật ký máy chủ. Vì vậy `<form>` có mật khẩu, mã TOTP, token, mã truy cập hoặc thông tin cá nhân (email, số điện thoại, ngày sinh, ghi chú về học viên…) phải có đủ:

- `method="post"`: lớp bảo đảm chính. Next.js vẽ lại trang bình thường khi nhận POST gốc, người dùng chỉ phải nhập lại.
- `const submitGuard = useSubmitGuard(pending);` (`frontend/src/lib/use-submit-guard.ts`) và `<Button type="submit" {...submitGuard}>`: khóa nút tới khi hydrate xong, không làm nút mờ đi; dữ liệu đã gõ vẫn giữ nguyên.

`tests/unit/sensitive-forms.test.tsx` quét mọi `<form>` dưới `frontend/src` và fail nếu thiếu; `tests/e2e/native-submit.spec.ts` thử bấm Đăng nhập khi JavaScript bị chặn hoặc tải chậm.

## Hiệu năng tải trang

- Khung cổng nằm ở `layout.tsx` của nhóm `(shell)`: chuyển trang chỉ tải lại vùng nội dung (Pinky chờ trong vùng nội dung), sidebar/header đứng yên.
- Mỗi request chỉ đọc phiên đăng nhập một lần (`getRequestActor`/`getViewerPortalAccess` trong `features/portals/shared/viewer.ts`); Better Auth không bật cookie cache nên mỗi lần đọc phiên là một truy vấn DB.
- Component client không import barrel `@qllh/domain` chỉ để lấy hằng số: dùng `@qllh/domain/client`. Chính sách mật khẩu và mật khẩu tạm chỉ nằm ở `@qllh/domain/server`.

[Layout ba cổng M01](m01-layout-ba-cong.md) chốt header, điều hướng, vùng nội dung và menu theo vai trò (đã triển khai trong M01).

Mascot Pinky: xem [mascot-pinky.md](mascot-pinky.md) — asset Figma, API component, animation, bảng QA `/preview/mascot`.
