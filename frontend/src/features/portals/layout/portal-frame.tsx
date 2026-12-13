import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Theme } from "@qllh/domain";
import { listActiveAnnouncements } from "@qllh/services";
import { DraftScope } from "@/lib/autosave/draft-scope";
import { brandCss } from "@/lib/brand-theme";
import {
  getAvatarUrl,
  getViewer,
  getViewerPortalAccess,
  getViewerStudentBrandColor,
  getViewerWorkspace,
} from "../shared/viewer";
import { portalForRole, portalRoles, type PortalKey } from "../paths";
import { loginHref, portalHref } from "../server-paths";
import { PortalShell } from "./portal-shell";

/** Cookie do sidebar shadcn ghi khi người dùng thu gọn/mở rộng. */
const SIDEBAR_COOKIE = "sidebar_state";

/** Chuyển hướng khi người xem không được vào cổng; khách đi về `/login`. */
async function requirePortalAccess(portal: PortalKey, allowGuest: boolean) {
  const access = await getViewerPortalAccess(portalRoles[portal]);
  if (access.kind === "guest") {
    if (allowGuest) return false;
    redirect(loginHref());
  }
  if (access.kind === "other-portal")
    redirect(portalHref(portalForRole(access.role)));
  if (access.kind === "two-factor-setup")
    redirect(portalHref("admin", "/two-factor/setup"));
  // Tài khoản do giáo viên cấp: đổi mật khẩu tạm trước (ADR 0009).
  if (access.kind === "password-change-required")
    redirect(portalHref("student", "/bat-dau"));
  return true;
}

/**
 * Chốt chặn của từng trang trong cổng. Layout không chạy lại khi chuyển trang
 * phía client nên mỗi trang vẫn tự kiểm quyền; actor được cache theo request
 * nên không tốn thêm truy vấn khi layout cũng kiểm.
 */
export async function PortalGuard({
  portal,
  children,
}: {
  portal: PortalKey;
  children: React.ReactNode;
}) {
  await requirePortalAccess(portal, false);
  return children;
}

/**
 * Khung cổng (sidebar, header), dùng trong `layout.tsx` của nhóm `(shell)` để
 * giữ nguyên khi chuyển trang. Khách chỉ nhận nội dung trang trần; mọi trang
 * tự chuyển khách về `/login` qua `PortalGuard`.
 */
export async function PortalFrame({
  portal,
  children,
}: {
  portal: PortalKey;
  children: React.ReactNode;
}) {
  if (!(await requirePortalAccess(portal, true))) return children;

  const { actor, profile, timeZone } = await getViewer();
  const [workspace, studentBrandColor, avatarUrl, announcements] =
    await Promise.all([
      portal === "teacher" ? getViewerWorkspace() : null,
      portal === "student" ? getViewerStudentBrandColor() : null,
      getAvatarUrl(),
      listActiveAnnouncements(actor),
    ]);
  const cookieStore = await cookies();
  const themeValue = cookieStore.get("theme")?.value;
  const initialTheme: Theme =
    themeValue === "light" || themeValue === "dark" ? themeValue : "system";

  // Màu chủ đạo do giáo viên cấu hình (Cài đặt workspace → Giao diện): áp
  // cho cổng giáo viên và cho học viên của workspace đó, để hai bên đồng bộ.
  const themeCss = brandCss(
    portal === "student" ? studentBrandColor : workspace?.profile?.brandColor,
  );

  return (
    <>
      {themeCss ? <style id="workspace-theme">{themeCss}</style> : null}
      <PortalShell
        portal={portal}
        user={{
          name: profile?.name ?? "",
          email: profile?.email ?? "",
          image: avatarUrl ?? profile?.image,
        }}
        timezone={timeZone}
        workspaceName={workspace?.name ?? null}
        initialTheme={initialTheme}
        defaultSidebarOpen={cookieStore.get(SIDEBAR_COOKIE)?.value !== "false"}
        announcements={announcements.map((item) => ({
          id: item.id,
          content: (item.content ?? {}) as Record<string, string>,
        }))}
      >
        <DraftScope userId={actor.id} workspaceId={workspace?.id ?? null}>
          {children}
        </DraftScope>
      </PortalShell>
    </>
  );
}
