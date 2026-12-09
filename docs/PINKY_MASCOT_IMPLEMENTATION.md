# PINKY — Mascot Implementation Specification

> Phiên bản 1.0 | Dự án quản lý lớp học tiếng Trung | Tài liệu hướng dẫn triển khai frontend và chỉ thị cho AI Coding Agent.

## 1. Mục tiêu và phạm vi

Xây dựng Pinky (粉粉 — Fěnfen), chú cú hồng đồng hành cùng giáo viên và học viên. Mascot là một module dùng chung, có khả năng biểu cảm, chuyển động, phản hồi theo sự kiện và hiển thị các trạng thái loading, empty, success, error. Không can thiệp vào nghiệp vụ, không tạo độ trễ giả, không làm giảm khả năng sử dụng website.

**Nguồn thiết kế duy nhất:** [Figma Master Character](https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-126), [Layer Library](https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-2), [Assembled Preview](https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-228).

Hiện trạng đã biết: 21 component vector, frame 512×512, instance trong master cùng tọa độ (0,0); bố cục thư viện đã được kiểm tra về cấu trúc. Chưa xác nhận trực quan bản sửa cuối, chưa xuất SVG chính thức, chưa có rig Rive, bộ biểu cảm và phụ kiện đầy đủ. Tài liệu này là đặc tả triển khai, không phải xác nhận các tính năng đã có trong code.

## 2. Quy tắc bất biến về thiết kế (MUST)

- Chỉ sử dụng vector xuất từ Figma chính thức. Không dùng emoji, ảnh tìm kiếm mạng, nhân vật AI mới, SVG vẽ lại hoặc icon cú bất kỳ để thay thế.
- Giữ hình dáng, tỷ lệ, nét vẽ, kính vàng, mũ tím rượu vang, khăn hồng, huy hiệu sách, lông hồng, mặt/bụng kem, mỏ/chân vàng.
- Palette tham chiếu: `#D95487`, `#F89BBD`, `#FFD7E6`, `#FFF4EA`, `#FFC857`. Gradient và các màu chi tiết lấy từ SVG thực tế; không recolor theo theme workspace.
- Duy trì `viewBox="0 0 512 512"` cho mọi bộ phận gốc; không auto-crop, auto-center, scale từng phần tùy ý.
- Mọi trạng thái dùng chung geometry gốc; chỉ đổi transform, visibility, opacity hoặc variant bộ phận đã duyệt.
- Phụ kiện mới phải đồng nhất phong cách, tỷ lệ, ánh sáng, điểm gắn; không có asset thì dùng trạng thái cơ bản, không tự bịa asset.
- Văn bản, lời thoại và nhãn nằm ngoài SVG, sử dụng i18n.
- Không nhúng ảnh chụp Figma làm mascot động. Không chỉnh sửa file nguồn thiết kế khi chưa được yêu cầu.

## 3. Chuẩn layer, tọa độ và pivot

Quy ước left/right theo tên component Figma (không tự đảo theo góc nhìn). Thứ tự dưới đây là từ sau ra trước trong bản ghép hiện tại.

| STT | Layer ID trong code | Figma node | Pivot X,Y |
| --: | ------------------- | ---------- | --------- |
|   1 | foot-left           | 7:25       | 205,430   |
|   2 | foot-right          | 7:31       | 307,430   |
|   3 | body                | 7:37       | 256,320   |
|   4 | wing-left           | 7:42       | 151,324   |
|   5 | wing-right          | 7:47       | 361,324   |
|   6 | scarf-tail          | 7:53       | 176,309   |
|   7 | head-base           | 7:57       | 256,300   |
|   8 | face-cream          | 7:62       | 256,230   |
|   9 | eye-left-sclera     | 7:67       | 184,221   |
|  10 | eye-left-pupil      | 7:70       | 184,225   |
|  11 | eye-right-sclera    | 7:76       | 328,221   |
|  12 | eye-right-pupil     | 7:79       | 328,225   |
|  13 | brows               | 7:85       | 256,170   |
|  14 | beak-upper          | 7:88       | 256,242   |
|  15 | mouth               | 7:91       | 256,260   |
|  16 | glasses             | 7:95       | 256,221   |
|  17 | scarf-collar        | 7:102      | 256,310   |
|  18 | badge               | 7:106      | 256,334   |
|  19 | cap-base            | 7:111      | 256,122   |
|  20 | cap-top             | 7:115      | 256,65    |
|  21 | tassel              | 7:120      | 104,84    |

Pivot là đề xuất trên canvas gốc, phải kiểm chứng với hình học thực tế trước khi chốt. Khi export giữ nguyên tọa độ nội bộ; khi pivot thay đổi phải cập nhật manifest và kiểm thử.

### 3.1. Rig logic

```text
root (whole character)
  feet / ground contact
  torso / breathing
    body
    wings (independent shoulder joints)
    head-motion (neck pivot)
      head-base, face-cream
      eye-left (sclera, pupil), eye-right (sclera, pupil)
      brows, beak-upper, mouth, glasses
      cap-base, cap-top, tassel (secondary motion)
    scarf-collar, badge, scarf-tail
  effects (separate from body geometry)
```

Đây là cây điều khiển transform, không nhất thiết là thứ tự DOM: scarf nằm giữa các layer mặt và mũ trong master. Nếu gom nhóm làm đổi z-order, giữ thứ tự render gốc và áp dụng cùng ma trận transform cho các layer thuộc cùng nhóm. Đầu nghiêng thì mắt, kính, mỏ, mũ cùng nghiêng; không xoay từng bộ phận mặt độc lập quanh tâm riêng. Cánh xoay quanh vai, không quanh tâm ảnh. Tua mũ có chuyển động phụ theo mũ. Hạn chế khe hở tại cổ, vai; bổ sung hình học bị che nếu cần qua Figma.

## 4. Export và quản lý tài nguyên

1. Mở master và từng component, xác minh kích thước 512×512 và bố cục nhân vật. Export SVG vector nền trong suốt, giữ gradient/clipPath/mask cần thiết.
2. Xuất master thành `pinky-default.svg` và PNG/WebP fallback có alpha. Xuất 21 layer thành SVG riêng hoặc master SVG có nhóm định danh. Kiểm tra output thực tế: công cụ export có thể bỏ tên hoặc đổi viewBox.
3. Chuẩn hóa ID layer theo bảng mục 3. Ghép vào một SVG inline có các `<g data-part="...">` hoặc dùng nhiều SVG full-canvas xếp chồng cùng vị trí. Ưu tiên inline để điều khiển từng bộ phận; `<img src="...svg">` không cho CSS bên ngoài điều khiển nội bộ.
4. Namespace mọi ID trong `defs` và các tham chiếu `url(#...)`, `href`, mask, clipPath, gradient theo instance để nhiều mascot trên một trang không bị lỗi màu. Không chèn SVG không tin cậy hoặc SVG có script/foreignObject/event handler.
5. Không tối ưu SVG theo cách xóa ID cần cho animation, thay đổi viewBox, hoặc flatten toàn bộ layer. Kiểm tra trước/sau tối ưu bằng hình ảnh.
6. Tạo manifest với version, nguồn Figma, layer ID, z-index, pivot, file path, trạng thái asset. Không ghi giả file đã tồn tại.
7. So sánh ảnh render bản ghép với master trên nền sáng/tối, ở 48/96/160/256px và DPR 1/2. Nếu sai vị trí, sửa transform/asset; không chỉnh tay ngẫu nhiên tại từng màn hình.

### Cấu trúc tham khảo (điều chỉnh theo codebase thật)

```text
public/mascot/pinky/
  static/pinky-default.svg
  static/pinky-default.webp
  layers/foot-left.svg ... tassel.svg
  accessories/                 # chỉ khi có thiết kế đã duyệt
  animated/pinky.riv           # tùy chọn, chưa có
src/features/mascot/
  assets/manifest.ts
  components/Mascot.tsx
  components/MascotGraphic.tsx
  components/MascotLoader.tsx
  components/MascotEmptyState.tsx
  components/MascotFeedback.tsx
  components/MascotReminder.tsx
  animation/registry.ts
  animation/controller.ts
  animation/pinky.css
  hooks/useMascotMotion.ts
  hooks/useDelayedLoading.ts
  types.ts
  index.ts
  __tests__/
```

Tái sử dụng thư mục i18n, UI, notification và loading hiện có. Nếu không phải React, áp dụng cùng kiến trúc bằng framework thực tế. Không di chuyển toàn bộ mã nguồn hoặc cài dependency mới khi CSS/WAAPI hiện có đủ đáp ứng.

## 5. API và mô hình trạng thái

Ví dụ TypeScript (tham khảo, điều chỉnh theo stack):

```ts
export type MascotState =
  | "idle"
  | "welcome"
  | "loading"
  | "success"
  | "error"
  | "empty"
  | "thinking"
  | "reminder"
  | "celebrate"
  | "reading"
  | "writing"
  | "sleeping"
  | "goodbye";
export type MascotSize = "xs" | "sm" | "md" | "lg" | "xl" | "hero";
export interface MascotProps {
  state?: MascotState;
  size?: MascotSize | number;
  motion?: "auto" | "none";
  interactive?: boolean;
  decorative?: boolean;
  label?: string;
  className?: string;
  onAnimationEnd?: () => void;
}
export interface MascotEvent {
  id: string;
  state: MascotState;
  scope: string;
  priority: number;
  requestId?: string;
}
```

Ví dụ API mong muốn:

```tsx
<Mascot state="welcome" size="xl" />
<MascotLoader active={isPending} messageKey="mascot.loading.schedule" />
<MascotEmptyState messageKey="mascot.empty.classes" action={createClassAction} />
<Mascot state={mutation.isError ? 'error' : mutation.isSuccess ? 'success' : 'idle'} size="lg" />
```

Đây là contract minh họa, không phải component đã tồn tại. Thành phần loader và empty state nhận dữ liệu thật từ caller. Nếu `decorative=true`, dùng aria-hidden; nếu false, cung cấp accessible name phù hợp. Lời thoại trạng thái nghiệp vụ nên nằm trong vùng thông báo riêng.

### 5.1. State machine và concurrency

- Base state do màn hình hoặc tác vụ quyết định; transient animation là phản hồi ngắn có thể trả về base state, không bắt buộc luôn về idle.
- Ưu tiên trong cùng scope: error 100, success/celebrate 90, reminder 80, loading 70, welcome 50, thinking 40, hover 30, look-at 20, idle 10.
- Không dùng priority toàn cục để lỗi tác vụ A ngắt loader tác vụ B. Scope theo instance hoặc nghiệp vụ.
- Loading duy trì khi tác vụ pending; kết thúc ngay khi resolve/reject/cancel. Sau success/error phát one-shot nếu có asset, rồi trở về base state.
- Hover/look-at là lớp tương tác phụ; không ghi đè transform đang được dùng. Nếu cần, dùng nested transform groups hoặc controller compose ma trận.
- Mỗi event có ID để dedupe; liên kết requestId để bỏ qua phản hồi lỗi thời. Khi route/unmount, hủy timer, animation, listener và request có thể hủy.
- Không bắt buộc tạo global store mới; ưu tiên state local, dùng provider/bus chỉ khi cần thông báo xuyên trang.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Loading: request pending
  Loading --> Success: resolve
  Loading --> Error: reject
  Loading --> Idle: cancel
  Success --> Idle: animation end
  Error --> Idle: acknowledgement / animation end
  Idle --> Welcome: first visit
  Welcome --> Idle: end
  Idle --> Reminder: scheduled event
  Reminder --> Idle: end
```

## 6. Animation catalog

Thông số là mặc định đề xuất, không phải tiêu chuẩn bắt buộc nếu kiểm thử cho thấy cần tinh chỉnh. P0 dùng được với bộ layer hiện tại; P1 cần variant/phụ kiện hoặc kiểm tra hình học thêm.

| ID         | Mức   | Hành vi                            | Thời lượng          | Lặp                |
| ---------- | ----- | ---------------------------------- | ------------------- | ------------------ |
| idle       | P0    | đứng tự nhiên                      | —                   | —                  |
| breathing  | P0    | scale thân nhẹ, chân ổn định       | 3000ms              | có                 |
| blink      | P0    | khép mắt 2 mắt, kính đứng yên      | 180ms               | mỗi 3–7s có jitter |
| wink       | P0    | khép một mắt                       | 400ms               | không              |
| wave       | P0    | vẫy cánh quanh vai                 | 1500ms              | không              |
| head_tilt  | P0    | nghiêng đầu ±8°                    | 600ms               | không              |
| look_at    | P0    | đồng tử theo chuột                 | 100–180ms smoothing | tương tác          |
| hover      | P0    | nghiêng đầu nhẹ                    | 300ms               | không              |
| jump       | P0    | bật lên và đáp mềm                 | 600ms               | không              |
| celebrate  | P0    | 2 nhịp nhảy + sao/hoa giấy nhẹ     | 1800ms              | không              |
| thinking   | P0    | nghiêng đầu, nhịp chậm             | 2500ms              | có                 |
| loading    | P0    | nhún nhẹ, cánh cử động             | 1600ms              | khi pending        |
| sleeping   | P1    | mắt nhắm tự nhiên, thở             | 3500ms              | có                 |
| error      | P0    | lắc đầu nhẹ hoặc rũ cánh           | 700ms               | không              |
| sad        | P1    | variant mắt/mỏ buồn                | 1000ms              | không              |
| reminder   | P0/P1 | vẫy cánh; thêm chuông khi có asset | 1200ms              | không              |
| surprised  | P1    | mở mắt to nhẹ                      | 600ms               | không              |
| reading    | P1    | cầm sách, lật trang                | 3000ms              | có                 |
| writing    | P1    | cầm bút                            | 2000ms              | có                 |
| typing     | P1    | gõ laptop                          | 1500ms              | có                 |
| talking    | P1    | thay đổi mỏ theo lời thoại thật    | theo lời thoại      | có điều kiện       |
| graduation | P1    | cầm bằng tốt nghiệp                | 2000ms              | không              |
| goodbye    | P0    | vẫy cánh tạm biệt                  | 1500ms              | không              |

### 6.1. Motion tokens và giới hạn

- `ease-standard`: cubic-bezier(0.2,0,0,1); `ease-in-out`: cubic-bezier(0.45,0,0.55,1).
- Đầu ±8°; cánh 15–45° (kiểm tra không xuyên thân); đồng tử tối đa 4–8 đơn vị SVG, clamp trong lòng trắng; tua mũ ±12°; khăn ±5°.
- Thở scale 0.98–1.03; nhảy cao tối đa khoảng 5–8% chiều cao nhân vật; tránh dịch chân khỏi nền khi chỉ thở.
- Blink không làm co kính, không thay đổi kích thước mặt; ưu tiên variant eyelid chính thức. Nếu chưa có, co riêng nhóm mắt là bản tạm cần QA.
- Không tạo flash nhanh, không rung toàn màn hình, không tự phát âm thanh, không animation vô hạn cho success/error.
- Confetti/sparkle là hiệu ứng phụ, không che nút, bảng dữ liệu, input; `pointer-events:none`; số lượng nhỏ và tự dọn sau khi xong.

### 6.2. Ví dụ CSS cho SVG inline

Các selector dưới đây là contract cần map với SVG đã xuất, không phải SVG tự vẽ. Đặt outer SVG `viewBox="0 0 512 512"`. Ví dụ dùng nested group để tách translate của root và rotate của wing.

```css
.pinky {
  display: inline-block;
  width: var(--mascot-size, 160px);
  aspect-ratio: 1;
}
.pinky svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.pinky [data-part="wing-right"] {
  transform-box: view-box;
  transform-origin: 361px 324px;
}
.pinky [data-rig="head-motion"] {
  transform-box: view-box;
  transform-origin: 256px 300px;
}
.pinky[data-state="welcome"] [data-part="wing-right"] {
  animation: pinky-wave 500ms ease-in-out 3;
}
.pinky[data-state="loading"] [data-rig="root"] {
  animation: pinky-loading 1600ms ease-in-out infinite;
}
.pinky[data-state="success"] [data-rig="root"] {
  animation: pinky-jump 600ms cubic-bezier(0.3, 0, 0.4, 1) 2;
}
@keyframes pinky-wave {
  0%,
  100% {
    transform: rotate(0);
  }
  50% {
    transform: rotate(-24deg);
  }
}
@keyframes pinky-loading {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}
@keyframes pinky-jump {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-30px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pinky *,
  .pinky {
    animation: none !important;
    transition: none !important;
  }
}
.pinky[data-motion="none"] * {
  animation: none !important;
  transition: none !important;
}
```

Kiểm tra transform-origin sau khi SVG được tối ưu, nhất là khi dùng nested SVG hoặc viewBox khác. Không chạy animation vào cùng transform của một node đồng thời. Với reduced motion, không phụ thuộc animationend để chuyển state: kết thúc transient bằng logic điều khiển hoặc bỏ qua animation.

### 6.3. Look-at cursor

Chỉ bật khi `interactive=true`, pointer fine, mascot visible và không reduced motion. Chuyển tọa độ con trỏ về hệ SVG qua `getScreenCTM().inverse()` nếu dùng SVG inline; clamp vector di chuyển về bán kính tối đa 6 đơn vị. Dùng requestAnimationFrame để gom cập nhật; khi pointerleave đưa đồng tử về (0,0). Không theo dõi chuột trên toàn website nếu không cần; không lưu dữ liệu pointer. Tắt listener khi unmount.

## 7. Loading system

| Ngữ cảnh                           | Hiển thị                                                   |
| ---------------------------------- | ---------------------------------------------------------- |
| Phản hồi dưới 200ms                | không hiện loader trì hoãn                                 |
| Nút lưu/submit pending trên 200ms  | spinner nhỏ, khóa submit trùng                             |
| Danh sách/bảng dữ liệu tải lần đầu | skeleton đúng kích thước layout                            |
| Tác vụ lâu trên khoảng 3s          | mascot loader nếu phù hợp                                  |
| Khởi tạo workspace hoặc trang lớn  | loader khu vực hoặc full-page nếu chưa có nội dung hữu ích |
| Trên khoảng 10s                    | thông báo vẫn đang xử lý; nút hủy nếu nghiệp vụ cho phép   |
| Lỗi/cancel                         | tắt loader, hiện thông tin thật, retry khi phù hợp         |

Ngưỡng là hướng dẫn UX có thể cấu hình; không ép tác vụ chạy đủ thời lượng. Khi refresh nền giữ nội dung cũ nếu hợp lý. Không dùng mascot thay skeleton ở mọi request. Không tự tạo percent; progress bar chỉ có giá trị xác định khi backend cung cấp tiến độ, nếu không dùng indeterminate. Timeout UI không đồng nghĩa backend đã hủy. Retry mutation phải có cơ chế chống trùng nếu cần.

### Lifecycle loader

```text
pending=true -> schedule delay 200ms
  -> nếu hoàn tất trước delay: không show
  -> nếu còn pending: show indicator phù hợp
  -> nếu kéo dài: nâng cấp thông báo / mascot khi phù hợp
resolve/reject/cancel/unmount -> clear timers, hide loader
```

`role="status"`, `aria-live="polite"`, `aria-busy` trên vùng đang tải; không thông báo lại mỗi frame. Focus không bị chiếm bởi mascot; overlay chỉ block khi tác vụ thật sự cần block.

## 8. Mapping theo nghiệp vụ trung tâm

| Màn hình / sự kiện        | State                | Message key               | Điều kiện                                       |
| ------------------------- | -------------------- | ------------------------- | ----------------------------------------------- |
| Đăng nhập                 | welcome              | mascot.welcome            | một lần khi vào trang, không lặp sau mỗi render |
| Dashboard giáo viên       | idle                 | mascot.dashboard.teacher  | mascot nhỏ, tùy chọn                            |
| Dashboard học viên        | idle                 | mascot.dashboard.student  | ưu tiên trải nghiệm học                         |
| Không có khóa học         | empty                | mascot.empty.courses      | fetch thành công, dữ liệu thật rỗng             |
| Không có lớp học          | empty                | mascot.empty.classes      | CTA tạo lớp theo quyền                          |
| Không có kết quả tìm kiếm | thinking             | mascot.empty.search       | khác trạng thái chưa có dữ liệu                 |
| Tạo lịch thông minh       | loading              | mascot.loading.schedule   | khi pending đủ lâu                              |
| Lưu điểm danh             | success              | mascot.success.attendance | mutation đã thành công                          |
| Giao bài tập              | success              | mascot.success.assignment | xác nhận server                                 |
| Nộp bài tập               | celebrate            | mascot.success.submission | xác nhận server, không dùng khi lỗi             |
| Sắp đến buổi học          | reminder             | mascot.reminder.class     | trong 15 phút trước giờ bắt đầu theo lịch thật  |
| Tải tài liệu              | loading/reading      | mascot.loading.material   | reading nếu có asset                            |
| Lỗi mạng                  | error                | mascot.error.network      | kèm nút thử lại nếu phù hợp                     |
| Trang 404                 | thinking             | mascot.error.notFound     | kèm link quay lại                               |
| Kết thúc khóa/lớp         | celebrate/graduation | mascot.success.graduation | sự kiện đã xác nhận                             |

Nhắc lịch: dùng nguồn lịch thật và múi giờ hệ thống; không hardcode UTC+7; loại buổi đã hủy, đổi giờ thì cập nhật, dedupe theo sessionId và mốc bắt đầu. Không tự gửi email, thay đổi dữ liệu hoặc triển khai hệ thống nhắc lịch backend mới chỉ để mascot chạy. Không hiển thị học phí, điểm, dữ liệu cá nhân của học viên khác qua lời thoại.

## 9. Kích thước, placement, theme

| Token |  px | Vị trí                                    |
| ----- | --: | ----------------------------------------- |
| xs    |  24 | icon/avatar tối giản nếu có asset phù hợp |
| sm    |  48 | notification, avatar                      |
| md    |  96 | inline feedback                           |
| lg    | 160 | empty state, loading                      |
| xl    | 240 | đăng nhập, trang chào mừng                |
| hero  | 320 | landing page, onboarding                  |

- Các giá trị là kích thước khung; vùng vẽ thực tế có khoảng trong suốt. Không cắt chân/mũ hoặc làm méo tỉ lệ.
- Mobile: dùng max-width 100%, giảm size theo breakpoint của dự án; không che vùng thao tác. Desktop không đặt mascot nổi đè menu/sidebar, modal, table.
- Giáo viên: dùng tiết chế ở empty, feedback, nhắc lịch, onboarding. Học viên: có thể vui tươi hơn nhưng không làm gián đoạn việc học.
- Light/dark: giữ màu mascot; thay nền, shadow ngoài nhân vật khi cần. Kiểm tra độ tương phản văn bản riêng.
- Với mascot nhỏ, ưu tiên SVG/ảnh tĩnh; không bật mọi hiệu ứng cùng lúc trên nhiều instance.

## 10. i18n và lời thoại

Dùng cơ chế i18n hiện có, tiếng Việt / giản thể / tiếng Anh. Không đặt chuỗi song ngữ cố định trong component trừ khi đó là chủ đích nội dung học. Các thông báo lỗi phải rõ ràng, không đổ lỗi người dùng. Không thay thế thông báo nghiệp vụ bằng lời mascot.

| Key                       | vi                              | zh-CN              | en                                   |
| ------------------------- | ------------------------------- | ------------------ | ------------------------------------ |
| mascot.welcome            | Chào mừng bạn trở lại!          | 欢迎回来！         | Welcome back!                        |
| mascot.empty.classes      | Chưa có lớp học nào.            | 暂无班级。         | No classes yet.                      |
| mascot.loading.schedule   | Đang sắp xếp lịch học…          | 正在安排课程…      | Arranging your schedule…             |
| mascot.success.attendance | Đã lưu điểm danh.               | 考勤已保存。       | Attendance saved.                    |
| mascot.success.submission | Đã nộp bài thành công!          | 作业提交成功！     | Assignment submitted!                |
| mascot.reminder.class     | Sắp đến giờ học rồi!            | 快上课啦！         | Class is starting soon!              |
| mascot.error.network      | Không thể kết nối. Hãy thử lại. | 无法连接，请重试。 | Unable to connect. Please try again. |

Tất cả message key trong bảng mapping phải có bản dịch trước khi sử dụng; trên đây chỉ là nhóm ví dụ. Tái sử dụng thông báo hệ thống nếu trùng nghĩa.

## 11. Hiệu năng, accessibility, bảo mật

- Ưu tiên transform/opacity, tránh animate width/height, layout, filter blur lớn. Không ép will-change trên mọi layer thường trực.
- Lazy load animation nâng cao, fallback ảnh tĩnh nếu lỗi asset hoặc runtime. Dừng loop khi document hidden, offscreen (IntersectionObserver) hoặc unmount. Không tạo hàng chục rAF loop.
- Tôn trọng `prefers-reduced-motion` và tùy chọn tắt mascot animation nếu có. Với trạng thái quan trọng, luôn có text độc lập.
- Reserve kích thước khung để tránh CLS; không preload toàn bộ phụ kiện. Đo kích thước transfer, CPU, memory và FPS trên thiết bị thực; mục tiêu đề xuất 60fps ở thiết bị bình thường, không cam kết trước đo.
- Ngân sách đề xuất: SVG cơ bản ≤150KB gzip, WebP fallback ≤100KB nếu vẫn đẹp; nếu vượt thì đo và tối ưu trước khi thay đổi artwork.
- Không gửi thông tin nhạy cảm vào analytics; không track pointer, không phát âm thanh hoặc ghi âm. Asset nội bộ tin cậy, không dùng `dangerouslySetInnerHTML` với dữ liệu từ người dùng.
- Mascot trang trí `aria-hidden=true`, không nhận focus. Nếu có hành động thật, dùng button chuẩn với accessible name và keyboard support. Không để tooltip/lời thoại che thông tin.

## 12. Rive (giai đoạn nâng cao, không bắt buộc)

Chỉ tích hợp sau khi có file `.riv` thật do designer tạo từ artwork chính thức. Figma không tự xuất rig hoàn chỉnh. Import vector, kiểm tra gradient/mask, tạo bones/pivot và state machine, đặt animation theo catalog, xác định data binding/inputs tương thích runtime đang dùng. Có thể dùng CSS/SVG trước, không thêm runtime Rive chỉ để minh họa.

Contract đề xuất: artboard `Pinky`, state machine `MascotController`, state/base-state hoặc trigger theo event, pointer coordinates nếu cần. Tên và kiểu dữ liệu phải được kiểm tra từ file `.riv` thực tế; không tự giả định input `emotion` tồn tại. Lazy load runtime, fallback WebP/SVG, tôn trọng reduced motion, dọn runtime khi unmount.

## 13. Kiểm thử và tiêu chí nghiệm thu

| Nhóm                | Tiêu chí                                                                      |
| ------------------- | ----------------------------------------------------------------------------- |
| Asset               | 21 layer chính thức, cùng viewBox, tên/manifest chính xác, không có asset giả |
| Ghép                | master khớp mẫu Figma được duyệt; không lệch mắt, kính, chân, cánh            |
| Motion              | pivot đúng, không đứt khớp, không xung đột transform, one-shot kết thúc       |
| Concurrent requests | pending song song, retry, cancel, stale response không gây sai trạng thái     |
| Loading             | request nhanh không flash; request lâu có trạng thái; không fake progress     |
| Accessibility       | reduced motion, keyboard, screen reader, status text, không chiếm focus       |
| Responsive          | không overflow mobile, không che dữ liệu desktop, kiểm tra dark/light         |
| i18n                | vi/zh-CN/en, fallback đúng, không hardcode câu chữ nghiệp vụ                  |
| Cleanup             | không timer, listener, rAF, runtime rò rỉ sau unmount                         |
| Regression          | build, lint, typecheck, test hiện có đều qua hoặc báo lỗi tồn tại             |

Unit tests: registry, state transitions, priority/scope/dedupe, delay loader với fake timers, reduced motion, pointer clamp. Integration tests: success/error thật từ mock API, loading cancel, empty vs error, route changes. Visual regression: default và các pose chính trên nền sáng/tối, nhiều size và nhiều mascot đồng thời (kiểm tra ID gradient). E2E: đăng nhập, tạo lớp/tạo lịch, điểm danh, nộp bài, nhắc lịch. Ghi rõ test nào chạy và kết quả thực tế.

## 14. Trình tự triển khai

1. **Audit**: xác định framework, thư mục, UI conventions, query/mutation library, i18n, timezone, test tooling, asset hiện hữu. Không sửa nghiệp vụ ngoài scope.
2. **Asset gate**: lấy SVG thật từ Figma hoặc tài nguyên do người dùng cung cấp; kiểm tra layer, ghép, visual QA. Nếu chưa có quyền export, báo thiếu asset, chỉ tạo hạ tầng/fallback dùng asset đã xác minh, không tự vẽ thay.
3. **P0**: component tĩnh, sizing, manifest, CSS animation, reduced motion, loader, empty state, feedback; tích hợp một số màn hình trọng điểm.
4. **P1**: pointer interaction, biểu cảm được duyệt, phụ kiện, reminder, i18n đầy đủ và QA toàn bộ.
5. **P2**: Rive khi có rig, animation phức tạp, thử nghiệm hiệu năng và tùy chọn bật/tắt.

Không mở rộng thành AI chatbot, gamification, backend notification service hoặc tính năng ngoài mascot nếu không được yêu cầu.

---

# 15. PROMPT HOÀN CHỈNH DÀNH CHO AI CODING AGENT

Sao chép phần bên dưới vào Codex/Cursor/Claude Code hoặc AI Agent có quyền đọc mã nguồn. Nên đặt tài liệu này trong `docs/PINKY_MASCOT_IMPLEMENTATION.md` để agent đọc toàn bộ.

```text
Bạn là Senior Frontend Engineer kiêm UI Motion Engineer. Hãy trực tiếp triển khai hệ thống mascot Pinky (粉粉) vào dự án website quản lý lớp học tiếng Trung hiện tại.

Đọc toàn bộ docs/PINKY_MASCOT_IMPLEMENTATION.md (hoặc file đặc tả tôi cung cấp). Đây là yêu cầu kỹ thuật chính thức cho phạm vi mascot. Không chỉ trả lời bằng kế hoạch; hãy kiểm tra repo và thực hiện các thay đổi có thể kiểm chứng.

NGUỒN THIẾT KẾ DUY NHẤT:
- Master: https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-126
- Layer Library: https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-2
- Preview: https://www.figma.com/design/qKaqvKE8Dfehl38kfG6Y6Q/Untitled?node-id=7-228
- 21 component, canvas 512×512, pivot và thứ tự layer theo đặc tả.

YÊU CẦU BẮT BUỘC:
1. Rà soát source code trước khi chỉnh sửa: framework, cấu trúc frontend, routing, component library, theme, i18n, state management, data fetching, notification, timezone và testing. Dùng công nghệ hiện có; không áp đặt React/Next.js nếu repo khác.
2. Kiểm tra tài nguyên mascot có thật trong repo. Nếu được cấp quyền Figma, export đúng vector từ các node chính thức. Không tự tạo một chú cú khác, không lấy ảnh Internet, không thay mascot bằng emoji. Không giả lập đường dẫn asset hoặc file Rive chưa tồn tại. Nếu thiếu asset, báo chính xác cái thiếu và tiếp tục phần hạ tầng có thể thực hiện an toàn; không hiển thị placeholder như sản phẩm đã xong.
3. Duy trì hình dáng, màu sắc, gradient, viewBox và tọa độ chung. Tạo manifest, layer ID ổn định, mapping pivot. Kiểm tra bản ghép so với Figma. Namespace ID defs cho từng instance; không để optimizer làm mất layer.
4. Xây dựng module Mascot tái sử dụng, có type-safe state, size, motion preference, optional interactivity, animation controller. Tách đồ họa khỏi lời thoại và nghiệp vụ. Không copy cùng logic tại nhiều trang.
5. Triển khai idle, breathing, blink, wink, wave, head tilt, loading, success, celebrate, error, thinking; pointer look-at nếu phù hợp. Dùng cùng bộ layer, không tạo hình riêng cho từng animation. Phụ kiện/variant chưa có chỉ được đánh dấu pending hoặc fallback hợp lệ.
6. Áp dụng motion token, pivot đúng, transform hierarchy, không làm mắt/mỏ/kính rời khỏi đầu, không xung đột animation. Animation thành công/lỗi one-shot; loading chỉ chạy khi pending thật. Respect reduced motion và cleanup đầy đủ.
7. Tích hợp loader đúng ngữ cảnh: nút, skeleton, mascot loading cho tác vụ dài, full-page chỉ khi hợp lý. Delay hiển thị khoảng 200ms, không tạo độ trễ giả, không fake percent. Phân biệt pending, success, empty, error, cancel và stale response.
8. Tích hợp vào các màn hình thật đã tồn tại: đăng nhập, dashboard, danh sách khóa/lớp trống, tạo lịch thông minh, điểm danh, bài tập, thông báo và nhắc lịch trước 15 phút nếu hệ thống đã có cơ chế nhắc lịch. Không tạo nghiệp vụ mới hoặc sửa backend ngoài phạm vi.
9. Bảo toàn quyền teacher/student/admin, cách phân lập workspace, dữ liệu và luồng hiện tại. Không hiển thị dữ liệu riêng tư trong lời thoại. Không làm thay đổi nghiệp vụ lưu/duyệt/gửi thông báo.
10. Hỗ trợ vi/zh-CN/en qua i18n hiện có; light/dark, responsive, accessibility, reduced motion. Không che nút hoặc nội dung bảng; không tự phát âm thanh. Mascot không được làm chậm thao tác người dùng.
11. Viết unit/integration test cho state, loading, animation lifecycle, reduced motion, cleanup. Kiểm tra visual ở nhiều size và nhiều instance, chạy lint/typecheck/build/test của repo. Nếu môi trường không hỗ trợ một kiểm thử, báo rõ thay vì tuyên bố pass.
12. Chỉ tích hợp Rive khi file .riv thật và contract artboard/state machine đã được xác minh. Ưu tiên SVG/CSS/WAAPI cho P0. Không cài thư viện dư thừa.

QUY TRÌNH THỰC HIỆN:
A. Audit và xác định file/module cần thay đổi.
B. Chuẩn hóa asset và kiểm tra bản ghép; nếu thiếu asset thì báo blocker cụ thể.
C. Triển khai Mascot core và animation registry/controller.
D. Triển khai loading, empty state, feedback, reminder adapters.
E. Tích hợp từng màn hình theo phạm vi và quyền hạn hiện có.
F. Test, kiểm tra giao diện, hiệu năng và sửa lỗi thực tế.
G. Cập nhật tài liệu sử dụng component và manifest.

KẾT QUẢ BẮT BUỘC BÁO CÁO:
- Danh sách file tạo/sửa và lý do.
- Asset nào lấy từ Figma, asset nào còn thiếu; không ghi là đã export nếu chưa export.
- Các animation đã chạy được, các trạng thái chưa hỗ trợ và lý do.
- Các màn hình đã tích hợp, điều kiện kích hoạt thực tế.
- Ví dụ code sử dụng component theo kiến trúc repo.
- Kết quả lệnh lint/typecheck/build/test thực tế, visual QA đã làm và chưa làm.
- Các quyết định tự chọn, giới hạn, blocker, việc còn lại.

Không chỉ đưa code mẫu vào câu trả lời. Hãy thực hiện trực tiếp trong repo nếu có quyền. Không xóa hoặc ghi đè thay đổi không liên quan của người dùng. Nếu một bước bị chặn, hoàn thành phần độc lập có thể kiểm chứng, báo cáo rõ giới hạn. Không tuyên bố hoàn thành toàn bộ nếu asset, animation hoặc kiểm thử còn thiếu.
```

## 16. Checklist bàn giao

- [ ] SVG và WebP chính thức được xuất từ Figma.
- [ ] 21 layer có manifest, viewBox và pivot đúng.
- [ ] Bản ghép đã đối chiếu trực quan với master.
- [ ] Component dùng chung và animation P0 hoạt động.
- [ ] Loading/empty/success/error kết nối trạng thái dữ liệu thật.
- [ ] Animation không xung đột, không rò rỉ tài nguyên.
- [ ] i18n, light/dark, responsive, reduced motion đã kiểm thử.
- [ ] Không thay đổi nghiệp vụ và phân quyền hiện tại.
- [ ] Build/lint/typecheck/test được ghi nhận.
- [ ] Phụ kiện, variant và Rive chưa có được ghi rõ là pending.
