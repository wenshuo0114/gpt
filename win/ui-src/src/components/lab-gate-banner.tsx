import { Link } from "@tanstack/react-router";
import { Lock, ShieldAlert } from "lucide-react";
import type { LabGate } from "@/lib/lab-access";
import {
  LAB_BIO_CONSENT_EN,
  LAB_BIO_CONSENT_ZH,
  LAB_PRIVACY_NOTICE_EN,
  LAB_PRIVACY_NOTICE_ZH,
  labGateMessageEn,
} from "@/lib/lab-access";
import { useI18n } from "@/lib/i18n";
import { useSupport } from "@/components/support-drawer";
import { cn } from "@/lib/utils";

const ACCEPT_KEY = "mgpt.lab.privacy.accepted.v4";
const BIO_VOICE_KEY = "mgpt.lab.bio.voice.v1";
const BIO_FACE_KEY = "mgpt.lab.bio.face.v1";

function readFlag(key: string): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function hasAcceptedLabPrivacy(): boolean {
  return readFlag(ACCEPT_KEY);
}

export function acceptLabPrivacy() {
  writeFlag(ACCEPT_KEY, true);
}

export type LabBioKind = "voice" | "face";

export function hasAcceptedLabBio(kind: LabBioKind): boolean {
  return readFlag(kind === "voice" ? BIO_VOICE_KEY : BIO_FACE_KEY);
}

export function setLabBioConsent(kind: LabBioKind, on: boolean) {
  writeFlag(kind === "voice" ? BIO_VOICE_KEY : BIO_FACE_KEY, on);
}

/** First-enter authorization + no-store notice */
export function LabPrivacyGate({
  accepted,
  onAccept,
}: {
  accepted: boolean;
  onAccept: () => void;
}) {
  const { locale } = useI18n();
  const notice = locale.toLowerCase().startsWith("zh")
    ? LAB_PRIVACY_NOTICE_ZH
    : LAB_PRIVACY_NOTICE_EN;
  if (accepted) return null;
  return (
    <div className="panel border-primary/30 bg-primary/5 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 space-y-2">
          <h2 className="text-[1rem] font-bold">{notice.title}</h2>
          <ul className="list-disc space-y-1.5 pl-4 text-[0.875rem] leading-relaxed text-muted-foreground">
            {notice.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onAccept}
            className="mt-2 inline-flex rounded-lg bg-primary px-4 py-2 text-[13px] font-bold text-primary-foreground hover:brightness-110"
          >
            {notice.accept}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Separate biometric consent — not bundled with the “I understand” button. */
export function LabBioConsent({
  kind,
  accepted,
  onAccept,
  onWithdraw,
}: {
  kind: LabBioKind;
  accepted: boolean;
  onAccept: () => void;
  onWithdraw: () => void;
}) {
  const { locale } = useI18n();
  const pack = locale.toLowerCase().startsWith("zh") ? LAB_BIO_CONSENT_ZH : LAB_BIO_CONSENT_EN;
  const copy = pack[kind];
  if (accepted) {
    return (
      <div className="rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px] text-muted-foreground">
        <span className="font-semibold text-foreground">{copy.title}</span>
        <span> · {locale.toLowerCase().startsWith("zh") ? "已同意" : "consented"} · </span>
        <button type="button" onClick={onWithdraw} className="text-primary underline-offset-2 hover:underline">
          {copy.withdraw}
        </button>
      </div>
    );
  }
  return (
    <div className="panel border-warning/40 bg-warning/10 p-4 sm:p-5">
      <h3 className="text-[0.95rem] font-bold">{copy.title}</h3>
      <p className="mt-1.5 text-[0.875rem] leading-relaxed text-muted-foreground">{copy.body}</p>
      <button
        type="button"
        onClick={onAccept}
        className="mt-3 inline-flex rounded-lg border border-warning/50 bg-surface px-4 py-2 text-[13px] font-bold hover:border-primary/50"
      >
        {copy.accept}
      </button>
    </div>
  );
}

/** Lock strip when tier / addon / API missing */
export function LabAccessBanner({ gate, className }: { gate: LabGate; className?: string }) {
  const support = useSupport();
  const { locale } = useI18n();
  const zh = locale.toLowerCase().startsWith("zh");
  const body = zh ? gate.message : labGateMessageEn(gate);
  if (gate.ok) {
    return (
      <div
        className={cn(
          "rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-[12.5px] text-success",
          className,
        )}
      >
        {body}
        {zh
          ? " · 专用 API 仅存本机 · 默认不上传媒体到我方服务器"
          : " · Dedicated API stays on this device · media not uploaded to us by default"}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "rounded-lg border border-warning/40 bg-warning/10 px-3 py-3 text-[13px] leading-relaxed",
        className,
      )}
    >
      <div className="flex items-start gap-2 font-semibold text-foreground">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>{zh ? `功能未解锁：${body}` : `Feature locked: ${body}`}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 pl-6">
        {(gate.reason === "need_tier" || gate.reason === "need_addon") && (
          <Link
            to="/plans"
            className="rounded-md bg-primary px-3 py-1.5 text-[12px] font-bold text-primary-foreground hover:brightness-110"
          >
            {zh ? "去套餐页预定" : "Reserve on plans"}
          </Link>
        )}
        <button
          type="button"
          onClick={() => support.open("support")}
          className="rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:border-primary/50"
        >
          {zh ? "联系客服领测试 API" : "Contact support for a test API"}
        </button>
      </div>
    </div>
  );
}
