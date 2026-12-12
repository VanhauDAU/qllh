"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiResult } from "@/lib/api-client";

export function useAssignmentResource<T>(load: () => Promise<ApiResult<T>>) {
  const [state, setState] = useState<ApiResult<T>>();
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    const result = await load();
    if (latest.current === request) {
      setState((previous) =>
        previous?.ok &&
        !result.ok &&
        [
          "NETWORK_ERROR",
          "HTTP_500",
          "HTTP_502",
          "HTTP_503",
          "HTTP_504",
        ].includes(result.code)
          ? previous
          : result,
      );
    }
    return result;
  }, [load]);
  useEffect(() => {
    void refresh();
    return () => {
      latest.current += 1;
    };
  }, [refresh]);
  return { state, refresh };
}

export function useAssignmentClock(dbTime: string) {
  const [anchor, setAnchor] = useState(() => ({ dbTime, local: Date.now() }));
  const [elapsed, setElapsed] = useState(0);
  if (anchor.dbTime !== dbTime) {
    setAnchor({ dbTime, local: Date.now() });
    setElapsed(0);
  }
  useEffect(() => {
    const timer = setInterval(
      () => setElapsed(Date.now() - anchor.local),
      1_000,
    );
    return () => clearInterval(timer);
  }, [anchor]);
  return new Date(Date.parse(dbTime) + Math.max(0, elapsed));
}
