/** Bản nháp cài đặt lớp: dựng từ server, gộp và tìm xung đột (không React). */
import { policyDraftFrom } from "@/features/m02/tuition/draft";
import { scheduleDraftFrom, type ClassDraft } from "../form-logic";
import type { ClassDetail } from "./types";

export type SettingsDraft = ClassDraft & { courseId: string; note: string };

export function fromDetail(detail: ClassDetail): SettingsDraft {
  return {
    courseId: detail.course.id,
    name: detail.name,
    description: detail.description ?? "",
    capacity: String(detail.capacity),
    baseFee: detail.baseFee,
    feeUnit: detail.feeUnit,
    feePolicy: policyDraftFrom(detail.feePolicy),
    mode: detail.mode,
    location: detail.location ?? "",
    meetingUrl: detail.meetingUrl ?? "",
    ...scheduleDraftFrom(detail),
    note: detail.note?.body ?? "",
  };
}

/**
 * Nhóm trường giáo viên chọn cùng nhau khi xung đột: lịch, học phí, hình thức
 * học gồm nhiều ô phụ thuộc nhau, trộn từng ô của hai bản sẽ ra một cấu hình
 * không ai đã chọn.
 */
export const CONFLICT_GROUPS = {
  course: { label: "m02ClassroomsCourse", fields: ["courseId"] },
  name: { label: "m02ClassroomsClassName", fields: ["name"] },
  description: { label: "m02ClassroomsDescription", fields: ["description"] },
  mode: {
    label: "m02ClassroomsMode",
    fields: ["mode", "location", "meetingUrl"],
  },
  schedule: {
    label: "m02ClassroomsPlannedSchedule",
    fields: [
      "expectedStart",
      "sessions",
      "weekdays",
      "startTime",
      "duration",
      "perDayTimes",
      "dayTimes",
      "timezone",
    ],
  },
  tuition: {
    label: "m02ClassroomsSettingsTuition",
    fields: ["baseFee", "feeUnit", "feePolicy"],
  },
  capacity: { label: "m02ClassroomsCapacity", fields: ["capacity"] },
  note: { label: "m02ClassroomsNote", fields: ["note"] },
} as const satisfies Record<
  string,
  { label: string; fields: readonly (keyof SettingsDraft)[] }
>;
export type ConflictGroup = keyof typeof CONFLICT_GROUPS;
export type ConflictChoices = Partial<Record<ConflictGroup, "mine" | "server">>;

export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Áp các thay đổi của giáo viên (`draft` so với `base`) lên bản server mới
 * (`latest`): trường giáo viên không đụng tới thì lấy bản mới. `conflicts`:
 * nhóm có trường cả hai bên cùng đổi và khác nhau — tạm giữ giá trị của giáo
 * viên, phải chọn trước khi lưu (AUD3-04).
 */
export function rebaseClassDraft(
  base: SettingsDraft,
  draft: SettingsDraft,
  latest: SettingsDraft,
) {
  const next = { ...latest };
  const clashed = new Set<keyof SettingsDraft>();
  for (const key of Object.keys(draft) as (keyof SettingsDraft)[]) {
    if (sameValue(draft[key], base[key])) continue;
    Object.assign(next, { [key]: draft[key] });
    if (
      !sameValue(latest[key], base[key]) &&
      !sameValue(latest[key], draft[key])
    )
      clashed.add(key);
  }
  const conflicts = (Object.keys(CONFLICT_GROUPS) as ConflictGroup[]).filter(
    (group) => CONFLICT_GROUPS[group].fields.some((key) => clashed.has(key)),
  );
  return { draft: next, conflicts };
}

/** Chép các trường của những nhóm đã nêu từ `from` sang `to`. */
export function withGroups(
  to: SettingsDraft,
  from: SettingsDraft,
  groups: readonly ConflictGroup[],
): SettingsDraft {
  const next = { ...to };
  for (const group of groups)
    for (const key of CONFLICT_GROUPS[group].fields)
      Object.assign(next, { [key]: from[key] });
  return next;
}
