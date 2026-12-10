import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { LessonLobby } from "@/features/m03/schedule/lesson-lobby";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m03ScheduleLobbyTitle");

export default async function LessonLobbyPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return (
    <PortalGuard portal="student">
      <LessonLobby lessonId={lessonId} />
    </PortalGuard>
  );
}
