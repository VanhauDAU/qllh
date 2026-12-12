import { getLesson } from "@qllh/services";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { LessonTeachingScreen } from "@/features/teaching/lesson-teaching-screen";
import { joinTitle } from "@/lib/page-metadata";
import { teacherEntityTitle } from "@/lib/teacher-page-title";

type Props = { params: Promise<{ lessonId: string }> };

export async function generateMetadata({ params }: Props) {
  const { lessonId } = await params;
  return teacherEntityTitle(
    "teachLesson",
    async (actor) => {
      const { classroom, lesson } = await getLesson(actor, lessonId);
      return classroom ? joinTitle(classroom.name, lesson.code) : "";
    },
    { appendFallback: false },
  );
}

export default async function LessonPage({ params }: Props) {
  const { lessonId } = await params;
  return (
    <PortalGuard portal="teacher">
      <LessonTeachingScreen
        key={lessonId}
        lessonId={lessonId}
        initialNow={Date.now()}
      />
    </PortalGuard>
  );
}
