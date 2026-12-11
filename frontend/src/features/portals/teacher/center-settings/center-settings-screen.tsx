import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getGoogleIntegrationStatus } from "@qllh/services";
import { formatBytes, toNumber } from "@/lib/format";
import { PageHeader } from "../../shared/page-header";
import { getViewer, getViewerWorkspace } from "../../shared/viewer";
import {
  CenterSettingsGrid,
  type CenterSettingsStatus,
} from "./center-settings-grid";

/** Trạng thái Google cho chân thẻ Tích hợp; lỗi đọc thì coi như tạm tắt. */
async function googleState(
  actor: Awaited<ReturnType<typeof getViewer>>["actor"],
): Promise<CenterSettingsStatus["google"]> {
  try {
    const status = await getGoogleIntegrationStatus(actor);
    if (!status.available) return "unavailable";
    if (status.status === "NEEDS_RECONNECT") return "needsReconnect";
    return status.connected ? "connected" : "notConnected";
  } catch {
    return "unavailable";
  }
}

/**
 * Cài đặt trung tâm: gom thiết lập ít dùng (workspace, trang công khai, giới
 * thiệu, tích hợp, hạn mức) khỏi sidebar về một trang dạng lưới có tìm kiếm.
 */
export async function CenterSettingsScreen() {
  const t = await getTranslations();
  const { actor, locale } = await getViewer();
  const [workspace, google] = await Promise.all([
    getViewerWorkspace(),
    googleState(actor),
  ]);
  if (!workspace) notFound();

  const used =
    toNumber(workspace.usage?.readyBytes) +
    toNumber(workspace.usage?.reservedBytes);
  const quota = toNumber(workspace.limits?.storageBytes);

  return (
    <>
      <PageHeader
        title={t("navCenterSettings")}
        description={t("csDescription")}
      />
      <CenterSettingsGrid
        status={{
          workspaceStatus: workspace.status,
          google,
          storage: {
            used: formatBytes(used, locale),
            quota: formatBytes(quota, locale),
            ratio: quota ? used / quota : 0,
          },
        }}
      />
    </>
  );
}
