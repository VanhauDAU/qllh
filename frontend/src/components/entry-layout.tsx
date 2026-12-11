import Link from "next/link";
import { Info } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Mascot } from "@/features/mascot";
import type { MascotState } from "@/features/mascot/types";
import "./entry-layout.css";

export type EntryLabels = {
  brand: string;
  welcome: string;
  slogan: string;
  tagline: string;
  privacy: string;
};

/**
 * Bố cục trang ngoài (đăng nhập, kích hoạt, khôi phục mật khẩu, 2FA, đơn
 * đăng ký, 404, lỗi). Không phụ thuộc máy chủ để `error.tsx` (client) dùng
 * chung; `AuthShell` là lớp bọc máy chủ thêm bản dịch và bộ chọn giao diện.
 * - Máy tính: ảnh nền minh họa phủ toàn màn hình, lời chào canh giữa phía
 *   trên, thẻ nội dung ở giữa (Pinky đã có sẵn trong ảnh nền).
 * - Điện thoại: dải màu phía trên có logo, lời chào và Pinky; thẻ chồng lên
 *   mép dải.
 */
export function EntryLayout({
  labels,
  prefs,
  mascot = "welcome",
  notice,
  wide = false,
  bare = false,
  fit = false,
  children,
}: {
  labels: EntryLabels;
  /** Bộ chọn giao diện/ngôn ngữ; bỏ trống ở trang lỗi (client). */
  prefs?: React.ReactNode;
  /** Trạng thái Pinky ở dải màu trên điện thoại. */
  mascot?: MascotState;
  /** Ghi chú dưới thẻ (chỉ hiện trên điện thoại). */
  notice?: React.ReactNode;
  /** Cột rộng cho trang đọc dài hoặc biểu mẫu nhiều mục. */
  wide?: boolean;
  /** Không bọc thẻ: nội dung tự đặt `.entry-card` (nhiều thẻ một trang). */
  bare?: boolean;
  /** Co theo chiều cao để vừa một màn hình, không hiện thanh cuộn (đăng nhập). */
  fit?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`entry-page${wide ? " entry-page-wide" : ""}${fit ? " entry-page-fit" : ""}`}
    >
      <main className="entry-main">
        <header className="entry-hero" data-mascot-area="">
          <div className="entry-topbar">
            <Link className="entry-logo" href="/">
              <BrandLogo className="entry-logo-image" />
              <span className="sr-only">{labels.brand}</span>
            </Link>
            {prefs ? <div className="entry-prefs">{prefs}</div> : null}
          </div>
          <div className="entry-hero-text">
            <p className="entry-welcome">
              <span className="entry-welcome-pill">{labels.welcome}</span>{" "}
              <span className="entry-welcome-brand">{labels.brand}</span>
            </p>
            <p className="entry-slogan">“{labels.slogan}”</p>
            <p className="entry-tagline">{labels.tagline}</p>
          </div>
          <div className="entry-hero-mascot">
            <Mascot state={mascot} size={92} interactive />
          </div>
        </header>

        <div className="entry-content">
          {bare ? (
            children
          ) : (
            <section className="entry-card">{children}</section>
          )}
          {notice ? (
            <p className="entry-notice">
              <Info aria-hidden="true" />
              <span>{notice}</span>
            </p>
          ) : null}
        </div>
      </main>

      <footer className="entry-footer">
        <span>{labels.brand}</span>
        <span aria-hidden="true">·</span>
        <Link href="/chinh-sach-bao-mat">{labels.privacy}</Link>
      </footer>
    </div>
  );
}
