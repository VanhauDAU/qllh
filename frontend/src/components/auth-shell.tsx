import { getTranslations } from "next-intl/server";
import { EntryLayout } from "@/components/entry-layout";
import { Preferences } from "@/components/preferences";
import type { MascotState } from "@/features/mascot/types";
import { getTheme } from "@/lib/theme";

/** Khung máy chủ cho mọi trang ngoài: bản dịch + bộ chọn giao diện/ngôn ngữ. */
export async function AuthShell({
  children,
  wide = false,
  bare = false,
  fit = false,
  mascot,
  notice,
}: {
  children: React.ReactNode;
  /** Cột rộng cho trang đọc dài (chính sách bảo mật, đơn đăng ký). */
  wide?: boolean;
  /** Không bọc thẻ: nội dung tự dùng `.entry-card`. */
  bare?: boolean;
  /** Vừa một màn hình, không thanh cuộn (trang đăng nhập). */
  fit?: boolean;
  /** Pinky trên dải màu điện thoại; mặc định chào (welcome). */
  mascot?: MascotState;
  /** Ghi chú dưới thẻ, chỉ hiện trên điện thoại. */
  notice?: React.ReactNode;
}) {
  const [t, theme] = await Promise.all([getTranslations(), getTheme()]);

  return (
    <EntryLayout
      labels={{
        brand: t("brand"),
        welcome: t("loginWelcome"),
        slogan: t("loginSlogan"),
        tagline: t("note"),
        privacy: t("privacyFooterLink"),
      }}
      prefs={<Preferences initialTheme={theme} />}
      mascot={mascot}
      notice={notice}
      wide={wide}
      bare={bare}
      fit={fit}
    >
      {children}
    </EntryLayout>
  );
}
