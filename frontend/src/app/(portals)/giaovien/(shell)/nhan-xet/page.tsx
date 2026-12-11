import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { FeedbackInboxScreen } from "@/features/m04/feedback/feedback-inbox-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m04FbInboxTitle");

/** "Cần nhận xét": buổi chờ nhận xét qua mọi lớp (ADR 0013). */
export default function FeedbackInboxPage() {
  return (
    <PortalGuard portal="teacher">
      <FeedbackInboxScreen />
    </PortalGuard>
  );
}
