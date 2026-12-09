"use client";
import { useState, useSyncExternalStore } from "react";
import { createMascotController } from "../animation/controller";
import type { MascotState } from "../types";

/** Controller cục bộ theo scope; không tạo global store. */
export function useMascotController(
  scope: string,
  initialBase: MascotState = "idle",
) {
  const [controller] = useState(() =>
    createMascotController(scope, initialBase),
  );
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  return { controller, snapshot };
}
