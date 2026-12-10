import { getTranslations } from "next-intl/server";
import { titleFrom } from "@/lib/page-metadata";
import { GoogleSignInDone } from "@/features/portals/shared/google-sign-in";

export const generateMetadata = titleFrom("signInGoogle");

/**
 * Đích quay về của đăng nhập Google trong cửa sổ popup: báo kết quả cho cửa
 * sổ đăng nhập rồi tự đóng. Better Auth gắn `?error=` khi thất bại.
 */
export default async function GoogleSignInDonePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const [t, { error }] = await Promise.all([getTranslations(), searchParams]);
  const code = Array.isArray(error) ? error.at(-1) : error;
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-sm text-muted-foreground">
      <p role="status">{t("googleFinishing")}</p>
      <GoogleSignInDone error={code} />
    </main>
  );
}
