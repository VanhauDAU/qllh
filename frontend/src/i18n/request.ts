import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { localeSchema } from "@qllh/domain";
import { messages } from "@qllh/i18n";
export default getRequestConfig(async ({ requestLocale }) => {
  const parsed = localeSchema.safeParse(
    (await requestLocale) ?? (await cookies()).get("locale")?.value,
  );
  const locale = parsed.success ? parsed.data : "vi";
  return { locale, messages: messages[locale] };
});
