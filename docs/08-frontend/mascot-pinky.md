# Mascot Pinky (粉粉)

Đặc tả gốc: [`docs/PINKY_MASCOT_IMPLEMENTATION.md`](../PINKY_MASCOT_IMPLEMENTATION.md). Tài liệu này mô tả phần **đã triển khai**.

## Asset

| File                                                           | Nguồn                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| `frontend/public/mascot/pinky/layers/*.svg` (21 file)          | Xuất nguyên bản từ Figma, component `7:25` … `7:120`, 512×512 |
| `frontend/public/mascot/pinky/static/pinky-default.svg`        | Master `7:126`, dùng làm ảnh tĩnh và mốc so sánh              |
| `frontend/src/features/mascot/assets/pinky-parts.generated.ts` | Sinh bởi `pnpm mascot:import`, không sửa tay                  |
| `frontend/src/features/mascot/assets/manifest.ts`              | Layer id, node Figma, pivot, asset còn thiếu                  |

Bản ghép 21 layer đã so pixel với master: 0 điểm lệch (sai số tối đa 1/255), 23 instance trên một trang không trùng id gradient.

### Cập nhật asset khi Figma thay đổi

1. Mở file trong app Figma desktop → `Plugins › Development › Show/Hide console`.
2. Chạy (không dùng top-level `await` cùng dòng với `copy`):

```js
var __ids = [
  "7:25",
  "7:31",
  "7:37",
  "7:42",
  "7:47",
  "7:53",
  "7:57",
  "7:62",
  "7:67",
  "7:70",
  "7:76",
  "7:79",
  "7:85",
  "7:88",
  "7:91",
  "7:95",
  "7:102",
  "7:106",
  "7:111",
  "7:115",
  "7:120",
  "7:126",
];
var __out = {};
for (const i of __ids) {
  const n = await figma.getNodeByIdAsync(i);
  __out[i] = n.exportAsync
    ? await n.exportAsync({
        format: "SVG_STRING",
        svgIdAttribute: true,
        svgOutlineText: true,
      })
    : null;
}
```

rồi `copy(JSON.stringify(__out))`, ghi mỗi SVG vào `layers/<layer-id>.svg` theo manifest (`7:126` → `static/pinky-default.svg`).

3. `pnpm mascot:import` (kiểm tra viewBox 512, allowlist phần tử/thuộc tính, chặn script/foreignObject/event handler/tham chiếu ngoài, namespace id). Test `keeps the generated module in sync` báo lỗi nếu quên bước này.

## Sử dụng

```tsx
import { Mascot, MascotLoader, MascotEmptyState, MascotFeedback } from "@/features/mascot";

<Mascot state="welcome" size="xl" />
<MascotLoader active={mutation.isPending} messageKey="mascot.loading.schedule" onCancel={cancel} />
<MascotEmptyState messageKey="mascot.empty.classes" action={canCreate ? <CreateClassButton /> : null} />
<MascotFeedback status="success" messageKey="mascot.success.attendance" eventId={mutation.submittedAt} />
```

### Thành phần dựng sẵn — chọn theo tình huống

| Tình huống                                        | Dùng                                                                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Đầu trang chi tiết (thay ảnh đại diện)            | `<MascotStage state={mascotStateForStatus(x.status)} cheerKey={x.status} />`                        |
| Cả trang/vùng chính đang tải lần đầu              | `<MascotLoader active layout="page" message={t("…")} />`                                            |
| Vùng nhỏ đang tải (tab, danh sách con)            | `<MascotLoader active size="md" message={t("…")} />`                                                |
| Lỗi tải có nút thử lại                            | `<MascotNotice variant="error" title={…} action={<Button …/>} />`                                   |
| Tính năng sắp ra mắt / rỗng (văn bản đã dịch sẵn) | `<MascotNotice variant="coming" \| "empty" \| "thinking" density="compact" … />`                    |
| Rỗng với key i18n `mascot.*`                      | `<MascotEmptyState messageKey="mascot.empty.classes" />`                                            |
| Chuyển trang trong portal                         | Tự động: `(portals)/<cổng>/(shell)/loading.tsx` (trong khung), `(portals)/loading.tsx` khi vào cổng |

`mascotStateForStatus`: DRAFT/PENDING → thinking · ACTIVE/OPEN → idle · COMPLETED → celebrate · ARCHIVED/CLOSED → sleeping · CANCELLED → empty. `MascotStage` vẫy chào một lần khi vào trang, ăn mừng (`success`) khi `cheerKey` đổi (vd. vừa kích hoạt lớp). Đặt `data-mascot-area` trên khối cha để Pinky nhìn theo con trỏ trong cả khối. Bảng/danh sách dài vẫn dùng skeleton.

Nhiều phản hồi cạnh tranh trong một nghiệp vụ: dùng controller theo scope.

```tsx
const { controller, snapshot } = useMascotController("attendance");
// onMutate: controller.beginRequest(reqId); controller.setBase("loading")
// onSuccess: controller.setBase("idle"); controller.dispatch({ id: reqId, scope: "attendance", state: "success", requestId: reqId })
<Mascot
  state={snapshot.visual}
  playKey={snapshot.active?.id}
  onAnimationEnd={() =>
    snapshot.active && controller.settle(snapshot.active.id)
  }
/>;
```

Hiệu ứng ngắn theo lệnh: `ref.current?.play("wave" | "wink" | "head_tilt" | "jump" | "blink")`.

Props chính: `state`, `size` (`xs 24 · sm 48 · md 96 · lg 160 · xl 240 · hero 320` hoặc số px), `motion="none"`, `interactive` (nhìn theo con trỏ trong vùng `[data-mascot-area]` gần nhất + nghiêng đầu khi hover), `decorative` (mặc định `aria-hidden`), `playKey`, `onAnimationEnd`.

## Animation đã chạy (CSS thuần, không thêm dependency)

| State / action                         | Hành vi                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| idle (mọi state)                       | thở 3s (thân, chân đứng yên), tua mũ và đuôi khăn chuyển động phụ, chớp mắt 3–7s |
| welcome · goodbye                      | vẫy cánh phải/trái 1,5s, nghiêng đầu, tua mũ đung đưa                            |
| loading                                | nhún squash-stretch 1,6s, đập cánh, nhìn lên — chỉ khi pending                   |
| success                                | nhảy 600ms (nén–bật–đáp), giơ hai cánh, nhướng mày                               |
| celebrate                              | 2 nhịp nhảy cao + hoa giấy (tự ẩn, `pointer-events:none`)                        |
| error                                  | lắc đầu 700ms, rũ cánh, hạ mày                                                   |
| thinking · empty                       | nghiêng đầu chậm, hướng nhìn lên/xuống, cánh chống cằm                           |
| reminder                               | vẫy nhanh + nhún 1,2s                                                            |
| wink · head_tilt · jump · wave · blink | tầng `*-fx` riêng, không xung đột transform state                                |

Mỗi tầng transform nằm trên một nhóm SVG riêng (`root-fx › root › torso › head-hover › head-fx › head …`); pupil dùng `transform` cho nhìn theo chuột và `translate` cho hướng nhìn theo state. Hai nhóm `head` (mặt, mũ) chạy cùng keyframes nên đồng bộ dù khăn nằm giữa theo z-order gốc.

Dừng khi `prefers-reduced-motion`, `motion="none"`, ngoài viewport (IntersectionObserver) hoặc tab ẩn. Kích thước ≤ 48px tắt vòng lặp nền. One-shot kết thúc bằng timer nên không phụ thuộc `animationend`.

## Âm thanh

Nguồn: thư mục âm thanh do chủ dự án cung cấp (tên tệp `[cảm xúc] Lời thoại.mp3`). Tối ưu bằng:

```bash
pnpm mascot:sounds "/đường/dẫn/sound mascot"
```

Script `frontend/scripts/build-mascot-sounds.sh` cắt khoảng lặng, chuẩn hóa độ to hai lượt (-18 LUFS, đỉnh -1.5 dBTP), fade 10/40 ms, mono 44.1 kHz, MP3 56 kbps, bỏ metadata → `frontend/public/mascot/sounds/v1/<id>.mp3` (22 tệp, khoảng 200 KB tổng, mỗi tệp 3–17 KB; bản gốc khoảng 960 KB). Tệp được cache `immutable` 1 năm (`next.config.ts`), nên đổi nội dung phải chuyển sang `v2` và cập nhật `MASCOT_SOUND_BASE`.

**Ngữ cảnh** (`src/features/mascot/sound/cues.ts`):

| Cue                                          | Khi nào                                                   | Clip                                                                                                |
| -------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `meet`                                       | Bấm Pinky lần đầu trên thiết bị                           | "Xin chào! Rất vui được gặp bạn!"                                                                   |
| `greet`                                      | Bấm lần đầu trong phiên trang                             | "Xin chào!", "Hihi! Bạn gọi mình hả?", "Mình có thể giúp gì cho bạn nhỉ?", "Oh?", "Hihi!"           |
| `poke` / `tickle`                            | Bấm tiếp / bấm ≥ 3 lần trong 1,5 s                        | "Hihi!", "Hehe!", "Mwah!", "Mhm!" / "Nhột quá đi mất!", "Hahaha!"                                   |
| `pokeThinking` / `pokeEmpty` / `pokeError`   | Bấm khi Pinky đang suy nghĩ / cạnh dữ liệu rỗng / báo lỗi | "Hmm…", "Hửm?", "A ha!" / "Oh?", "Hửm?" / "Aww…"                                                    |
| `success` / `celebrate` / `error` / `relief` | `MascotFeedback`, `MascotStage` `cheerKey`                | "Yay!", "Mhm!" / "Woohoo!", "Yeahhh!", "Wow!" / "Oops!", "Aww…" / "Phew!" (thành công ngay sau lỗi) |
| `goodbye`                                    | Đăng xuất (menu tài khoản)                                | "Tạm biệt nhé! Hẹn gặp lại bạn!"                                                                    |

Câu có lời tiếng Việt chỉ phát khi `<html lang="vi">`; tiếng Trung/Anh chỉ nghe tiếng cảm thán không lời (đăng xuất thành "Mwah!").

**Quy tắc phát** (`sound/player.ts`):

- Không bao giờ tự phát khi tải trang: chưa có tương tác (`navigator.userActivation.hasBeenActive`) thì không tải, không phát. Lời chào `welcome` của `MascotStage`/trang đăng nhập không có âm thanh.
- Không tải trước khi mở trang: clip chỉ fetch khi hover Pinky có `interactive`, mở menu tài khoản, hoặc lúc cần phát; `priority: "low"`, cache theo URL, giải mã một lần.
- `AudioContext` tạo ở tương tác đầu tiên, không tạo khi đã tắt âm thanh; `resume()` chờ tối đa 150 ms nên đăng xuất không bao giờ bị treo.
- Một giọng cho cả trang: clip mới dừng clip cũ, chặn spam 250 ms, không lặp lại clip vừa phát; tab ẩn thì im lặng.
- Đăng xuất chờ phần còn lại của câu tạm biệt tối đa 2,2 s (song song với request đăng xuất).
- Bật/tắt: trang xác thực dùng nút `MascotSoundToggle`; header cổng dùng menu "Âm thanh và thông báo" (`features/sound/sound-settings.tsx`, ADR 0012) và trang Tài khoản → tab Âm thanh. Lưu `localStorage` `qllh.mascot.sound` (giữ khóa cũ), đồng bộ giữa các tab. Bật lại thì Pinky đáp "Yay!/Mhm!" để nghe thử.

**Âm báo thông báo realtime** (ADR 0012, [thiết kế realtime](../02-tong-quan/realtime-thiet-ke-chi-tiet.md)): cùng bộ phát nhưng kênh `notifications` có công tắc riêng (`qllh.sound.notifications`). Chỉ clip không lời để mọi ngôn ngữ nghe như nhau: `notifyInfo` ("Oh?", "Mhm!"), `notifyImportant` ("A ha!", "Wow!"), `notifyPositive` ("Yay!", "Woohoo!", "Yeahhh!"), `notifyNegative` ("Aww…", "Oops!", "Hmm…"). Một chùm thông báo phát một clip theo mức cao nhất, giãn tối thiểu 4 giây; giữ nguyên quy tắc không tự phát trước tương tác đầu và tab ẩn im lặng. Tiếng "ting" của toast (`@qllh/ui` sonner) giờ tắt được qua `qllh.sound.toasts`; toast realtime dùng `silentToast` để không chồng tiếng.

- QA: `/preview/mascot` mục "Âm thanh theo ngữ cảnh".

## Tích hợp hiện có

- Trang đăng nhập các portal (`AuthShell login`): welcome một lần đầu thẻ. `AuthShell` nhận thêm prop `mascot`.
- Dashboard giáo viên và học viên: idle cỡ `md` cạnh tiêu đề, nhìn theo con trỏ.
- `EmptyState` (data-panel) nhận prop `mascot`: danh sách khóa học, lớp học của giáo viên (`empty` khi dữ liệu rỗng thật, `thinking` khi đang lọc/tìm), lớp của học viên. Chỉ hiện sau khi tải thành công; lỗi vẫn dùng `LoadError`.
- Trang chi tiết lớp: `MascotStage` thay ảnh lớp ở header (trạng thái theo vòng đời lớp), loader trang, lỗi tải, tab sắp ra mắt, tab học viên (đang tải/rỗng). `LoadError` dùng chung của M02 chuyển sang `MascotNotice`. Trang chi tiết khóa học dùng loader trang.
- 404: thinking; `error.tsx`: error + nút thử lại.
- `/preview/mascot`: bảng QA mọi state, action, kích thước, loader, feedback (bản xem trước).

Chưa có nghiệp vụ để gắn: tạo lịch thông minh, điểm danh, bài tập, nhắc lịch. `MascotLoader`, `MascotFeedback`, `MascotReminder` đã sẵn sàng.

## Còn thiếu (không tự vẽ)

- Variant mí mắt chính thức (blink hiện co nhóm mắt theo trục Y — bản tạm cần designer duyệt).
- Biểu cảm sad/surprised; phụ kiện sách, bút, laptop, chuông, bằng tốt nghiệp → `reading`, `writing`, `sleeping`, `graduation` đang hiển thị dạng cơ bản.
- WebP fallback; file Rive `.riv`.
