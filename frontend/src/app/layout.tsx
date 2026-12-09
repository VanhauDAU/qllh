import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { Providers } from "@/components/providers";
import { themeScript } from "@/lib/theme";
import { APP_NAME, TITLE_TEMPLATE } from "@/lib/page-metadata";
import "./globals.css";
export const metadata: Metadata = {
  // Trang con chỉ đặt phần tên riêng; mẫu thêm hậu tố thương hiệu.
  title: { template: TITLE_TEMPLATE, default: APP_NAME },
  description: "Không gian dạy và học Việt–Trung / 越中教学空间",
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html
      lang={locale}
      className={theme === "dark" ? "dark" : ""}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="root">
          <NextIntlClientProvider messages={await getMessages()}>
            <Providers>{children}</Providers>
          </NextIntlClientProvider>
        </div>
      </body>
    </html>
  );
}
