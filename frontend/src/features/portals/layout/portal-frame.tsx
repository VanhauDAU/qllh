import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPortalAccess } from "@qllh/backend/portals/access";
import type { Theme } from "@qllh/domain";
import { listActiveAnnouncements } from "@qllh/services";
import { brandCss } from "@/lib/brand-theme";
import { getAvatarUrl, getViewer, getViewerWorkspace } from "../shared/viewer";
import {
  portalPathForRole,
  portalPaths,
  portalRoles,
  type PortalKey,
} from "../paths";
import { PortalShell } from "./portal-shell";

/** Cookie do sidebar shadcn ghi khi người dùng thu gọn/mở rộng. */
const SIDEBAR_COOKIE = "sidebar_state";

/** Kiểm tra quyền vào cổng ở server rồi bọc trang trong khung layout. */
export async function PortalFrame({
  portal,
  children,
}: {
  portal: PortalKey;
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const access = await getPortalAccess(requestHeaders, portalRoles[portal]);
  if (access.kind === "guest") redirect(portalPaths[portal]);
  if (access.kind === "other-portal") redirect(portalPathForRole(access.role));
  if (access.kind === "two-factor-setup") redirect("/admin/two-factor/setup");

  const { actor, profile, timeZone } = await getViewer();
  const [workspace, avatarUrl, announcements] = await Promise.all([
    portal === "teacher" ? getViewerWorkspace() : null,
    getAvatarUrl(),
    listActiveAnnouncements(actor),
  ]);
  const cookieStore = await cookies();
  const themeValue = cookieStore.get("theme")?.value;
  const initialTheme: Theme =
    themeValue === "light" || themeValue === "dark" ? themeValue : "system";

  // Màu chủ đạo của workspace chỉ áp dụng trong cổng giáo viên.
  const themeCss = brandCss(workspace?.profile?.brandColor);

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
        {children}
      </PortalShell>
    </>
  );
}
