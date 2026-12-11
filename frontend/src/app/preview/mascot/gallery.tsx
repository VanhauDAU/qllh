"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@qllh/ui";
import {
  MASCOT_ACTIONS,
  MASCOT_CUES,
  MASCOT_SIZES,
  MASCOT_STATES,
  Mascot,
  MascotFeedback,
  MascotLoader,
  MascotNotice,
  MascotSoundToggle,
  MascotStage,
  STATE_ANIMATIONS,
  mascotStateForStatus,
  useMascotSound,
  type MascotCue,
  type MascotHandle,
  type MascotSize,
} from "@/features/mascot";
import { BlobAvatar } from "@/components/blob-avatar";

const AVATAR_NAMES = [
  "Nguyễn Văn An",
  "Trần Thị Bình",
  "Lê Hoàng Cường",
  "Phạm Minh Dũng",
  "Đỗ Thu Hà",
  "Võ Quốc Khánh",
  "王小明",
  "李华",
  "Hoàng Gia Linh",
  "Bùi Ngọc Mai",
  "Đặng Tuấn Nam",
  "张伟",
];

// Bảng QA: không gọi API, không lưu dữ liệu. Tác vụ "4 giây" chỉ để quan sát loader.
export function MascotGallery() {
  const t = useTranslations("mascot.preview");
  const tm = useTranslations("mascot");
  const [still, setStill] = useState(false);
  const [plays, setPlays] = useState<Record<string, number>>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(0);
  const actor = useRef<MascotHandle>(null);
  const sound = useMascotSound();
  const motion = still ? "none" : "auto";

  return (
    <div className="mascot-gallery">
      <label className="mascot-gallery-toggle">
        <input
          type="checkbox"
          checked={still}
          onChange={(e) => setStill(e.target.checked)}
        />
        {t("motion")}
      </label>

      <h2>{t("states")}</h2>
      <div className="mascot-gallery-grid">
        {MASCOT_STATES.map((state) => {
          const entry = STATE_ANIMATIONS[state];
          return (
            <Card key={state} className="mascot-gallery-card" data-mascot-area>
              <Mascot
                state={state}
                size="lg"
                motion={motion}
                interactive
                playKey={plays[state]}
              />
              <code>{state}</code>
              <small className="muted">
                {entry.level} · {entry.loop ? "loop" : `${entry.durationMs}ms`}
              </small>
              {!entry.supported && (
                <small className="badge rose">{t("pending")}</small>
              )}
              {!entry.loop && (
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() =>
                    setPlays((p) => ({ ...p, [state]: (p[state] ?? 0) + 1 }))
                  }
                >
                  {t("replay")}
                </button>
              )}
            </Card>
          );
        })}
      </div>

      <h2>{t("actions")}</h2>
      <Card className="mascot-gallery-row" data-mascot-area>
        <Mascot
          ref={actor}
          state="idle"
          size="xl"
          motion={motion}
          interactive
        />
        <div className="mascot-gallery-buttons">
          {MASCOT_ACTIONS.map((action) => (
            <button
              key={action}
              type="button"
              className="button button-secondary"
              onClick={() => actor.current?.play(action)}
            >
              {action}
            </button>
          ))}
        </div>
      </Card>

      <h2>{t("sound")}</h2>
      <Card className="mascot-gallery-row">
        <MascotSoundToggle />
        <div className="mascot-gallery-buttons">
          {(Object.keys(MASCOT_CUES) as MascotCue[]).map((cue) => (
            <button
              key={cue}
              type="button"
              className="button button-secondary"
              onClick={() => void sound.play(cue)}
            >
              {cue}
            </button>
          ))}
        </div>
      </Card>

      <h2>{t("sizes")}</h2>
      <Card className="mascot-gallery-row mascot-gallery-sizes">
        {(Object.keys(MASCOT_SIZES) as MascotSize[]).map((size) => (
          <div key={size} className="mascot-gallery-size">
            <Mascot state="idle" size={size} motion={motion} />
            <code>
              {size} · {MASCOT_SIZES[size]}px
            </code>
          </div>
        ))}
      </Card>

      <h2>{t("adapters")}</h2>
      <Card className="mascot-gallery-row">
        <button
          type="button"
          className="button button-primary"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setTimeout(() => setPending(false), 4000);
          }}
        >
          {t("startLoading")}
        </button>
        <MascotLoader active={pending} messageKey="mascot.loading.schedule" />
      </Card>
      <div className="mascot-gallery-buttons">
        <button
          type="button"
          className="button button-ghost"
          onClick={() => setFeedback((n) => n + 1)}
        >
          {t("replay")}
        </button>
      </div>
      <div className="mascot-gallery-grid">
        <MascotFeedback
          status="success"
          messageKey="mascot.success.attendance"
          eventId={feedback}
        />
        <MascotFeedback
          status="celebrate"
          messageKey="mascot.success.submission"
          eventId={feedback}
        />
        <MascotFeedback
          status="error"
          messageKey="mascot.error.network"
          eventId={feedback}
          onRetry={() => setFeedback((n) => n + 1)}
        />
      </div>

      <h2>{t("presets")}</h2>
      <Card className="mascot-gallery-row" data-mascot-area="">
        {(["DRAFT", "ACTIVE", "COMPLETED", "ARCHIVED"] as const).map(
          (status) => (
            <div key={status} className="mascot-gallery-size">
              <MascotStage state={mascotStateForStatus(status)} />
              <code>{status}</code>
            </div>
          ),
        )}
      </Card>
      <div className="mascot-gallery-grid">
        <MascotNotice
          variant="error"
          density="compact"
          title={tm("error.generic")}
        />
        <MascotNotice
          variant="coming"
          density="compact"
          title={tm("empty.search")}
        />
        <MascotLoader active size="md" />
      </div>

      <h2>{t("avatars")}</h2>
      <Card className="flex flex-wrap items-end gap-4 p-4">
        {AVATAR_NAMES.map((name) => (
          <BlobAvatar key={name} seed={name} className="size-9" />
        ))}
        <BlobAvatar seed={AVATAR_NAMES[0]} className="size-16" />
        <BlobAvatar seed={AVATAR_NAMES[3]} className="size-24" />
      </Card>
    </div>
  );
}
