import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

/** Persistent, user-visible deep-synthesis mark. Not a substitute for a lawyer review. */
export function AiGeneratedLabel({
  className,
  kind,
}: {
  className?: string;
  kind: "audio" | "image" | "video";
}) {
  const { t } = useI18n();
  const text =
    kind === "audio"
      ? t("ai_label.voice")
      : kind === "video"
        ? t("ai_label.video")
        : t("ai_label.image");
  return (
    <div
      className={cn(
        "rounded-md border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-[12.5px] font-bold leading-relaxed text-amber-950 dark:text-amber-100",
        className,
      )}
    >
      {text} · {t("ai_label.disclaimer")}
    </div>
  );
}

export function AiGeneratedBadge() {
  const { t } = useI18n();
  return (
    <span className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-black/70 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
      {t("ai_label.badge")}
    </span>
  );
}
