import { PublicClassPage } from "@/features/m02/admissions/public/class-page";

export default async function PublicAdmissionPage({
  params,
}: {
  params: Promise<{ slug: string; classCode: string }>;
}) {
  const { slug, classCode } = await params;
  return <PublicClassPage slug={slug} classCode={classCode} />;
}
