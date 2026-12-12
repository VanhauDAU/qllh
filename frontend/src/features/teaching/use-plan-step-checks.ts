"use client";
import { useEffect, useState } from "react";
import {
  readScopedDeviceData,
  writeScopedDeviceData,
} from "@/lib/autosave/draft-backup";
import { keepPlanStepChecks, type StepChecks } from "./teaching-logic";

const noChecks: StepChecks = {};

export function usePlanStepChecks(
  lessonId: string,
  steps: readonly { title: string }[] | undefined,
) {
  const key = `teaching-steps:${lessonId}`;
  const [saved, setSaved] = useState(() => {
    const backup = readScopedDeviceData<StepChecks>(key);
    return backup?.value &&
      typeof backup.value === "object" &&
      !Array.isArray(backup.value)
      ? backup
      : null;
  });
  const previous = saved?.value ?? noChecks;
  const checked = steps ? keepPlanStepChecks(previous, steps) : previous;

  useEffect(() => {
    if (!saved || checked === previous) return;
    // Bỏ dấu của bước đã đổi vĩnh viễn, kể cả khi tiêu đề được đổi lại sau đó.
    writeScopedDeviceData(key, checked, saved.savedAt);
    setSaved({ ...saved, value: checked });
  }, [checked, key, previous, saved]);

  function toggle(index: number, on: boolean) {
    const step = steps?.[index];
    if (!step) return;
    const next = { ...checked };
    if (on) next[index] = step.title;
    else delete next[index];
    const savedAt = Date.now();
    writeScopedDeviceData(key, next, savedAt);
    setSaved({ value: next, baseVersion: 0, savedAt });
  }

  return { checked, toggle };
}
