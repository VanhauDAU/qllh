"use client";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useMascotSound } from "../hooks/useMascotSound";
import { feedbackCue } from "../sound/cues";
import type { MascotSize } from "../types";
import { Mascot } from "./Mascot";

export interface MascotFeedbackProps {
  /** Chỉ truyền khi server đã xác nhận (success/celebrate) hoặc lỗi thật (error). */
  status: "success" | "celebrate" | "error";
  messageKey: string;
  /** Đổi giá trị (vd. id mutation) để phát lại hiệu ứng. */
  eventId?: string | number;
  /** Âm thanh phản hồi (mặc định bật; vẫn theo nút bật/tắt âm thanh chung). */
  sound?: boolean;
  onRetry?: () => void;
  size?: MascotSize | number;
  onAnimationEnd?: () => void;
  className?: string;
}

/**
 * Phản hồi inline: mascot phát one-shot rồi về idle; văn bản luôn hiển thị độc lập
 * (role=status cho thành công, role=alert cho lỗi). Không thay thông báo nghiệp vụ.
 */
export function MascotFeedback({
  status,
  messageKey,
  eventId,
  sound = true,
  onRetry,
  size = "md",
  onAnimationEnd,
  className,
}: MascotFeedbackProps) {
  const t = useTranslations();
  const isError = status === "error";
  // Phản hồi luôn đến từ thao tác của người dùng nên được phát âm thanh; thành
  // công ngay sau lỗi trong cùng khối là "Phew!" (thử lại được).
  const { play } = useMascotSound();
  const previous = useRef<typeof status | undefined>(undefined);
  useEffect(() => {
    const cue = feedbackCue(status, previous.current);
    previous.current = status;
    if (sound && cue) void play(cue);
  }, [status, eventId, sound, play]);
  return (
    <div
      className={["mascot-feedback", `mascot-${status}`, className]
        .filter(Boolean)
        .join(" ")}
      role={isError ? "alert" : "status"}
    >
      <Mascot
        state={status}
        size={size}
        playKey={eventId}
        onAnimationEnd={onAnimationEnd}
      />
      <div className="mascot-copy">
        <p className="mascot-message">{t(messageKey)}</p>
        {isError && onRetry && (
          <button
            type="button"
            className="button button-secondary"
            onClick={onRetry}
          >
            {t("mascot.action.retry")}
          </button>
        )}
      </div>
    </div>
  );
}
