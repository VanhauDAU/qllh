"use client";
import { useTranslations } from "next-intl";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { useMascotSound, useMascotSoundEnabled } from "../hooks/useMascotSound";

/**
 * Nút bật/tắt âm thanh của Pinky (lưu trên thiết bị). Bật lại thì Pinky đáp
 * "Mhm!" để người dùng nghe thử âm lượng ngay.
 */
export function MascotSoundToggle({ className }: { className?: string }) {
  const t = useTranslations();
  const [enabled, setEnabled] = useMascotSoundEnabled();
  const { play } = useMascotSound();
  const label = t(enabled ? "mascot.sound.turnOff" : "mascot.sound.turnOn");
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label={label}
      aria-pressed={enabled}
      title={label}
      onClick={() => {
        setEnabled(!enabled);
        if (!enabled) void play("success");
      }}
    >
      <Icon />
    </Button>
  );
}
