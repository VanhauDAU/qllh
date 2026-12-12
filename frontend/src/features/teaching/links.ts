const lessonPath = "/giaovien/buoi-hoc";

export function lessonHref(lessonId: string) {
  return `${lessonPath}/${encodeURIComponent(lessonId)}`;
}

export function isLessonPage(pathname: string, lessonId?: string) {
  const path = pathname.replace(/\/$/, "");
  if (lessonId !== undefined) return path === lessonHref(lessonId);
  return (
    path.startsWith(`${lessonPath}/`) &&
    path.length > lessonPath.length + 1 &&
    !path.slice(lessonPath.length + 1).includes("/")
  );
}
