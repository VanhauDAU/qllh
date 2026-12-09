import { redirect } from "next/navigation";

export default function LegacyTwoFactorSetupPage() {
  redirect("/admin/two-factor/setup");
}
