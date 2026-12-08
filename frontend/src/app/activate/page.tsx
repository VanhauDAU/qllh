import { redirect } from "next/navigation";

export default async function LegacyTeacherActivationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  redirect(
    token
      ? `/giaovien/activate?token=${encodeURIComponent(token)}`
      : "/giaovien/activate",
  );
}
