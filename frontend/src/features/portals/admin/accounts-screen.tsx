import { getTranslations } from "next-intl/server";
import { PageHeader } from "../shared/page-header";
import { getViewer } from "../shared/viewer";
import { AccountLookup } from "./account-lookup";

/**
 * Tài khoản: Admin không duyệt danh sách học viên (ADMIN-012); chỉ tra cứu
 * khẩn cấp theo email. Tài khoản giáo viên quản lý ở trang Giáo viên.
 */
export async function AccountsScreen() {
  const t = await getTranslations();
  const { timeZone } = await getViewer();
  return (
    <>
      <PageHeader
        title={t("navAccounts")}
        description={t("accountsPageDescription")}
      />
      <AccountLookup timeZone={timeZone} />
    </>
  );
}
