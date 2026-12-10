import { getFormatter, getTranslations } from "next-intl/server";
import type { MessageKey } from "@qllh/i18n";
import { AuthShell } from "@/components/auth-shell";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("privacyTitle");

/** Ngày cập nhật nội dung chính sách; đổi khi sửa chuỗi trong @qllh/i18n/legal. */
const UPDATED_AT = new Date("2026-12-10T00:00:00+07:00");
/** Email nhận yêu cầu về dữ liệu cá nhân, trùng email hỗ trợ trên màn hình đồng ý Google. */
const CONTACT_EMAIL = "levanhaum@gmail.com";

const SECTIONS = [
  ["privacyCollectTitle", "privacyCollectBody"],
  ["privacyGoogleTitle", "privacyGoogleBody"],
  ["privacyUseTitle", "privacyUseBody"],
  ["privacyShareTitle", "privacyShareBody"],
  ["privacySecurityTitle", "privacySecurityBody"],
  ["privacyRetentionTitle", "privacyRetentionBody"],
  ["privacyRightsTitle", "privacyRightsBody"],
  ["privacyCookiesTitle", "privacyCookiesBody"],
  ["privacyMinorsTitle", "privacyMinorsBody"],
  ["privacyChangesTitle", "privacyChangesBody"],
  ["privacyContactTitle", "privacyContactBody"],
] as const satisfies ReadonlyArray<readonly [MessageKey, MessageKey]>;

/**
 * Trang công khai, không cần đăng nhập: Google yêu cầu link này để đưa ứng
 * dụng OAuth Google Meet sang "In production" (ADR 0008).
 */
export default async function PrivacyPolicyPage() {
  const [t, format] = await Promise.all([getTranslations(), getFormatter()]);
  const date = format.dateTime(UPDATED_AT, { dateStyle: "long" });

  return (
    <AuthShell wide>
      <article className="legal-doc">
        <header className="legal-head">
          <h1>{t("privacyTitle")}</h1>
          <p className="legal-updated">{t("privacyUpdated", { date })}</p>
          <p>{t("privacyIntro")}</p>
        </header>
        {SECTIONS.map(([title, body]) => (
          <section key={title} className="legal-section">
            <h2>{t(title)}</h2>
            <LegalText text={t(body, { email: CONTACT_EMAIL })} />
          </section>
        ))}
      </article>
    </AuthShell>
  );
}

/** Mỗi dòng là một đoạn; các dòng liền nhau bắt đầu bằng "- " gộp thành danh sách. */
function LegalText({ text }: { text: string }) {
  const blocks: Array<
    { kind: "p"; text: string } | { kind: "ul"; items: string[] }
  > = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("- ")) {
      const last = blocks.at(-1);
      if (last?.kind === "ul") last.items.push(line.slice(2));
      else blocks.push({ kind: "ul", items: [line.slice(2)] });
    } else if (line.trim()) blocks.push({ kind: "p", text: line });
  }
  return blocks.map((block, index) =>
    block.kind === "ul" ? (
      <ul key={index}>
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ) : (
      <p key={index}>{block.text}</p>
    ),
  );
}
