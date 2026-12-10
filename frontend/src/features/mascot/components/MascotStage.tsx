"use client";
import { useEffect, useState } from "react";
import { useMascotSound } from "../hooks/useMascotSound";
import type { MascotSize, MascotState } from "../types";
import { Mascot } from "./Mascot";

export interface MascotStageProps {
  /** Trạng thái nền; với thực thể có vòng đời dùng `mascotStateForStatus`. */
  state?: MascotState;
  size?: MascotSize | number;
  /** Vẫy chào một lần khi vào trang (mặc định bật). */
  greet?: boolean;
  /**
   * Đổi giá trị (vd. trạng thái/phiên bản sau khi lưu) để Pinky ăn mừng một lần
   * rồi quay về `state` (kèm âm thanh "Yay!"). Không phát ở lần render đầu;
   * lời chào khi vào trang không có âm thanh (không tự phát khi tải trang).
   */
  cheerKey?: string | number;
  className?: string;
}

type OneShot = { state: MascotState; key: number } | null;

/**
 * Pinky đứng trên "sân khấu" (quầng sáng + bóng sàn) dùng làm hình đại diện ở
 * đầu trang chi tiết thay cho ảnh. Thuần trang trí; đặt `data-mascot-area` trên
 * khối cha để Pinky nhìn theo con trỏ trong cả khối.
 */
export function MascotStage({
  state = "idle",
  size = 104,
  greet = true,
  cheerKey,
  className,
}: MascotStageProps) {
  const [oneShot, setOneShot] = useState<OneShot>(
    greet ? { state: "welcome", key: 0 } : null,
  );
  const [seenKey, setSeenKey] = useState(cheerKey);
  if (seenKey !== cheerKey) {
    setSeenKey(cheerKey);
    setOneShot((current) => ({
      state: "success",
      key: (current?.key ?? 0) + 1,
    }));
  }
  const { play } = useMascotSound();
  const cheer = oneShot?.state === "success" ? oneShot.key : null;
  useEffect(() => {
    if (cheer !== null) void play("success");
  }, [cheer, play]);
  return (
    <span className={["mascot-stage", className].filter(Boolean).join(" ")}>
      <Mascot
        state={oneShot?.state ?? state}
        size={size}
        playKey={oneShot?.key}
        interactive
        onAnimationEnd={() => setOneShot(null)}
      />
    </span>
  );
}
