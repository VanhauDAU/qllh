import { redirect } from "next/navigation";

export default async function LegacyAdminActivationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  redirect(
    token
      ? `/admin/activate?token=${encodeURIComponent(token)}`
      : "/admin/activate",
  );
}
