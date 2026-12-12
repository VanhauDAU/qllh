"use client";
import { useCallback, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { formatGrade } from "@qllh/domain/client";
import { useAssignmentResource } from "../submissions/use-assignment-resource";
import {
  SubmissionSkeleton,
  SubmissionLoadError,
} from "../submissions/submission-loading";
import { apiRequest } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import type {
  readAttempt,
  gradebook,
  gradingQueue,
} from "../../../../../backend/services/src/m05/grading/read";
import type { readResults } from "../../../../../backend/services/src/m05/grading/member";
import type { readFinal } from "../../../../../backend/services/src/m05/grading/final";
import type { Jsonify } from "@/features/m04/library/types";
export type Attempt = Jsonify<Awaited<ReturnType<typeof readAttempt>>>;
export type Book = Awaited<ReturnType<typeof gradebook>>;
export type Queue = Awaited<ReturnType<typeof gradingQueue>>;
export type Results = Awaited<ReturnType<typeof readResults>>;
type FinalRow = Awaited<ReturnType<typeof readFinal>>[number];
export type Final = Omit<FinalRow, "score" | "maxScore" | "returnedAt"> & {
  score: string | null;
  maxScore: string | null;
  returnedAt: string | null;
};
export function Resource<T>({
  url,
  children,
}: {
  url: string;
  children: (data: T, refresh: () => Promise<unknown>) => ReactNode;
}) {
  const load = useCallback(() => apiRequest<T>(url), [url]);
  const { state, refresh } = useAssignmentResource(load);
  useLiveRefresh(["grading", "assignments"], refresh);
  if (!state) return <SubmissionSkeleton />;
  if (!state.ok)
    return <SubmissionLoadError code={state.code} onRetry={refresh} />;
  return children(state.data, refresh);
}
export function GradeText({
  grade,
}: {
  grade: Parameters<typeof formatGrade>[0];
}) {
  const t = useTranslations();
  const result = formatGrade(grade);
  return result.kind === "SCORE" ? result.text : t(`m05Grading${result.kind}`);
}
export const fieldStyle = "grid min-w-0 gap-1.5 text-sm font-medium";
export const selectStyle =
  "h-11 min-w-0 max-w-full rounded-lg border bg-background px-3 text-sm";
