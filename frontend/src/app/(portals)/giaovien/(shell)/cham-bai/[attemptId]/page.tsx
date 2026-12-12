import { AttemptScreen } from "@/features/m05/grading/attempt-screen";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("m05GradingPanel");
export default async function Page({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  return (
    <PortalGuard portal="teacher">
      <AttemptScreen id={(await params).attemptId} />
    </PortalGuard>
  );
}
