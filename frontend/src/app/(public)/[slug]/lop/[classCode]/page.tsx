import type { Metadata } from "next";
import {
  PublicClassPage,
  loadPublicClass,
} from "@/features/m02/admissions/public/class-page";
import { joinTitle, translateTitle } from "@/lib/page-metadata";

/**
 * Chỉ dùng tên lớp và tên không gian mà trang công khai vốn đã hiển thị; lớp
 * không mở tuyển sinh thì trang sẽ 404 và tiêu đề là nhãn chung "Tuyển sinh".
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; classCode: string }>;
}): Promise<Metadata> {
  const { slug, classCode } = await params;
  const view = await loadPublicClass(slug, classCode).catch(() => null);
  return {
    title: view
      ? joinTitle(view.className, view.workspaceName)
      : await translateTitle("navAdmissions"),
  };
}

export default async function PublicAdmissionPage({
  params,
}: {
  params: Promise<{ slug: string; classCode: string }>;
}) {
  const { slug, classCode } = await params;
  return <PublicClassPage slug={slug} classCode={classCode} />;
}
