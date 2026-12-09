"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Mascot } from "./Mascot";

const MINUTE = 60_000;
const dismissed = new Set<string>();

export function reminderKey(sessionId: string, startsAt: Date | string) {
  return `${sessionId}@${new Date(startsAt).toISOString()}`;
}

/** Cửa sổ nhắc: [bắt đầu − lead, bắt đầu). Dựa trên mốc tuyệt đối, không hardcode múi giờ. */
export function reminderWindow(startsAt: Date | string, leadMinutes = 15) {
  const start = new Date(startsAt).getTime();
  return { from: start - leadMinutes * MINUTE, to: start };
}

export interface MascotReminderProps {
  /** Dữ liệu từ nguồn lịch thật của hệ thống. */
  sessionId: string;
  startsAt: Date | string;
  cancelled?: boolean;
  leadMinutes?: number;
  now?: () => number;
}

/**
 * Adapter nhắc lịch phía client: chỉ hiển thị, không gửi email hay tạo job backend.
 * Dedupe theo sessionId + mốc bắt đầu; đổi giờ thì key đổi và nhắc lại đúng giờ mới.
 */
export function MascotReminder({
  sessionId,
  startsAt,
  cancelled = false,
  leadMinutes = 15,
  now = Date.now,
}: MascotReminderProps) {
  const t = useTranslations();
  const key = reminderKey(sessionId, startsAt);
  const { from, to } = reminderWindow(startsAt, leadMinutes);
  const [tick, setTick] = useState(0);
  const [hidden, setHidden] = useState(() => dismissed.has(key));
  const current = now();
  const inWindow = current >= from && current < to;

  useEffect(() => {
    if (cancelled) return;
    const t0 = now();
    const next = t0 < from ? from - t0 : t0 < to ? to - t0 : null;
    if (next === null) return;
    const timer = setTimeout(() => setTick((n) => n + 1), next + 50);
    return () => clearTimeout(timer);
  }, [from, to, cancelled, now, tick]);

  if (cancelled || hidden || dismissed.has(key) || !inWindow) return null;
  return (
    <div className="mascot-feedback mascot-reminder" role="status">
      <Mascot state="reminder" size="sm" playKey={key} />
      <div className="mascot-copy">
        <p className="mascot-message">{t("mascot.reminder.class")}</p>
      </div>
      <button
        type="button"
        className="button button-ghost"
        onClick={() => {
          dismissed.add(key);
          setHidden(true);
        }}
      >
        {t("mascot.action.close")}
      </button>
    </div>
  );
}
