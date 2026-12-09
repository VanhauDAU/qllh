import { redirect } from "next/navigation";
import {
  legacyInvitationsHref,
  type RoutePageProps,
} from "@/features/m02/admissions/teacher/routes";

/** Đã gộp vào trang Tuyển sinh (tab Lời mời / Danh sách chờ); giữ link cũ. */
export default async function TeacherInvitationsRedirect({
  searchParams,
}: RoutePageProps) {
  redirect(legacyInvitationsHref(await searchParams));
}
