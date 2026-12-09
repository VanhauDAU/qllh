import { getTranslations } from "next-intl/server";
import type { PortalLoginLabels } from "@/features/portals/shared/login-form";
import type { PortalKey } from "@/features/portals/paths";

export async function getPortalLoginLabels(
  portal: PortalKey,
): Promise<PortalLoginLabels> {
  const t = await getTranslations();

  const portalMeta = {
    student: {
      heading: t("loginStudentTitle"),
      description: t("loginStudentDesc"),
    },
    teacher: {
      heading: t("loginTeacherTitle"),
      description: t("loginTeacherDesc"),
      footerPrompt: t("haveInviteCode"),
      footerLinkText: t("activateLink"),
      footerLinkHref: "/giaovien/activate",
    },
    admin: {
      heading: t("loginAdminTitle"),
      description: t("loginAdminDesc"),
      footerPrompt: t("haveInviteCode"),
      footerLinkText: t("activateAdminLink"),
      footerLinkHref: "/admin/activate",
    },
  }[portal];

  return {
    ...portalMeta,
    email: t("email"),
    emailPlaceholder: t("emailPlaceholder"),
    password: t("password"),
    passwordHint: t("passwordHint"),
    login: t("login"),
    remember: t("rememberMe"),
    orContinueWith: t("orContinueWith"),
    google: t("signInGoogle"),
    adminTotpNotice: t("adminTotpNotice"),
    error: t("error"),
    devices: t("devices"),
    revoke: t("revoke"),
    unknownDevice: t("unknownDevice"),
    // Admin dùng quy trình break-glass riêng, không tự đặt lại qua email.
    forgotPassword: portal === "admin" ? undefined : t("forgotPassword"),
  };
}
