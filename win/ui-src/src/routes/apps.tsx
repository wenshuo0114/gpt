import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { apiApps, type AppConnector } from "@/lib/mock-api";
import { CheckCircle2, ExternalLink, Headphones, Loader2, Plus, QrCode, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { markOnboardingStep } from "@/components/onboarding-tour";
import { workbenchUrl } from "@/lib/site-config";
import { useSupport } from "@/components/support-drawer";
import { api } from "@/lib/api-client";

export const Route = createFileRoute("/apps")({
    component: AppsPage,
  head: () => ({
    meta: [
      { title: "Software Access · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Connect WhatsApp, Telegram, Discord, LINE, WeChat and Messenger through official windows — manual authorization, no passwords stored." },
      { property: "og:title", content: "Software Access · SHUOGPT" },
      { property: "og:description", content: "Connect WhatsApp, Telegram, Discord, LINE, WeChat and Messenger through official windows — manual authorization, no passwords stored." },
      { property: "og:url", content: workbenchUrl("/apps") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/apps") }],
  }),
});

const META: Record<AppConnector["id"], { color: string; letter: string }> = {
  whatsapp: { color: "from-primary/30 to-accent/30", letter: "W" },
  telegram: { color: "from-primary/30 to-accent/30", letter: "T" },
  discord: { color: "from-indigo-500/35 to-primary/30", letter: "D" },
  line: { color: "from-primary/30 to-accent/30", letter: "L" },
  wechat: { color: "from-primary/30 to-accent/30", letter: "微" },
  signal: { color: "from-primary/30 to-accent/30", letter: "S" },
  messenger: { color: "from-primary/30 to-accent/30", letter: "M" },
  facebook: { color: "from-primary/30 to-accent/30", letter: "f" },
  linkedin: { color: "from-primary/30 to-accent/30", letter: "in" },
};

function OfficialQR({ app, qr }: { app: AppConnector; qr: string }) {
  const { t } = useI18n();
  const safeQr = /^data:image\/(?:png|jpeg|webp);base64,/i.test(qr) || /^https:\/\//i.test(qr);
  return (
    <div className="mt-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start gap-4">
        <div className="rounded-lg bg-white p-2 shadow-soft">
          {safeQr ? (
            <img src={qr} alt={t("apps.qr_alt").replace("{name}", app.name)} className="h-40 w-40 object-contain" />
          ) : (
            <div className="grid h-40 w-40 place-items-center text-center text-xs text-slate-700">
              {t("apps.qr_invalid_format")}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 text-[12.5px]">
          <div className="text-eyebrow mb-1">{t("apps.qr_eyebrow")}</div>
          <div className="font-semibold text-foreground">{t("apps.qr_scan_title").replace("{name}", app.name)}</div>
          <ol className="mt-2 space-y-1 text-muted-foreground">
            <li>1. {t("apps.qr_step1").replace("{name}", app.name)}</li>
            <li>2. {t("apps.qr_step2")}</li>
            <li>3. {t("apps.qr_step3")}</li>
            <li>4. {t("apps.qr_step4")}</li>
          </ol>
          <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-success" />
            {t("apps.qr_footer_note")}
          </div>
        </div>
      </div>
    </div>
  );
}

const TG_APPS_URL = "https://my.telegram.org/apps";

/**
 * Telegram 需要用户自备 api_id / api_hash（my.telegram.org → API development tools）。
 * 凭据只在提交瞬间存在于组件内部 state，成功后组件卸载即清空；
 * 不写 localStorage、不回显 hash、不进任何日志或提示文案。
 */
function TelegramCredentialForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (apiId: number, apiHash: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [localError, setLocalError] = useState("");

  const idTrimmed = apiId.trim();
  const hashTrimmed = apiHash.trim();
  const idOk = /^\d{1,15}$/.test(idTrimmed) && Number.isSafeInteger(Number(idTrimmed)) && Number(idTrimmed) > 0;
  const hashOk = /^[0-9a-f]{32}$/i.test(hashTrimmed);

  const submit = () => {
    if (!idOk) {
      setLocalError(t("apps.tg_error_id_invalid"));
      return;
    }
    if (!hashOk) {
      setLocalError(t("apps.tg_error_hash_invalid"));
      return;
    }
    setLocalError("");
    onSubmit(Number(idTrimmed), hashTrimmed.toLowerCase());
  };

  return (
    <form
      className="mt-3 rounded-lg border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="text-eyebrow mb-1">{t("apps.tg_cred_eyebrow")}</div>
      <div className="text-[12.5px] text-muted-foreground">
        {t("apps.tg_cred_intro_open")}{" "}
        <a
          href={TG_APPS_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
        >
          my.telegram.org/apps <ExternalLink className="h-3 w-3" />
        </a>{" "}
        {t("apps.tg_cred_intro_mid")} <code className="font-mono">api_id</code> {t("apps.tg_cred_intro_and")}{" "}
        <code className="font-mono">api_hash</code> {t("apps.tg_cred_intro_end")}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-[12px]">
          <span className="mb-1 block text-muted-foreground">API ID</span>
          <input
            value={apiId}
            onChange={(e) => {
              setApiId(e.target.value);
              setLocalError("");
            }}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("apps.tg_api_id_ph")}
            className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[13px] outline-none focus:border-primary"
          />
        </label>
        <label className="block text-[12px]">
          <span className="mb-1 block text-muted-foreground">{t("apps.tg_api_hash_label")}</span>
          <input
            value={apiHash}
            onChange={(e) => {
              setApiHash(e.target.value);
              setLocalError("");
            }}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("apps.tg_api_hash_ph")}
            className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[13px] outline-none focus:border-primary"
          />
        </label>
      </div>

      {localError && (
        <div className="mt-3 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
          {localError}
        </div>
      )}

      <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 text-success" />
        {t("apps.tg_cred_footer_note")}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy || !idOk || !hashOk}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {t("apps.tg_submit_btn")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="inline-flex items-center justify-center rounded-lg border border-border bg-surface px-3 py-2 text-[13px] font-semibold transition-colors hover:border-destructive/50 hover:text-destructive disabled:opacity-50"
        >
          {t("bridge.cancel")}
        </button>
      </div>
    </form>
  );
}

function AppsPage() {
  const { t } = useI18n();
  const support = useSupport();
  const [apps, setApps] = useState<AppConnector[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<Record<string, string>>({});
  const [connectionMessage, setConnectionMessage] = useState<Record<string, string>>({});
  const [connectionError, setConnectionError] = useState<Record<string, string>>({});
  const [tgFormOpen, setTgFormOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiApps().then((a) => !cancelled && setApps(a));
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = async (id: AppConnector["id"]) => {
    if (!apps) return;
    const current = apps.find((app) => app.id === id);
    if (!current) return;
    if (current.status === "connected") {
      setConnectionError((prev) => ({
        ...prev,
        [id]: t("apps.disconnect_not_supported"),
      }));
      return;
    }
    // 本地壳：所有平台都直接开对方的官方网页窗口（扫码由用户自己扫，会话留在这台电脑）。
    // 这不再是「测试/模拟」，打开的就是官网本页。
    const 本地桥 = (
      window as unknown as { pywebview?: { api?: Record<string, (a: string) => Promise<unknown>> } }
    ).pywebview?.api;
    if (本地桥?.打开官方页) {
      setBusy(id);
      setConnectionError((prev) => ({ ...prev, [id]: "" }));
      setConnectionMessage((prev) => ({ ...prev, [id]: "" }));
      try {
        const 回复 = (await 本地桥.打开官方页(id)) as { ok?: boolean; url?: string; error?: string };
        if (回复?.ok) {
          setConnectionMessage((prev) => ({
            ...prev,
            [id]: `已接进软件：官方页贴在主窗口右边打开了（${回复.url}）。在里面扫码/登录，会话留在这台电脑，下次不用再扫。`,
          }));
          markOnboardingStep("connect");
        } else {
          setConnectionError((prev) => ({ ...prev, [id]: 回复?.error || "打开官方页失败" }));
        }
      } catch (error) {
        setConnectionError((prev) => ({
          ...prev,
          [id]: error instanceof Error ? error.message : t("apps.test_connect_fail"),
        }));
      } finally {
        setBusy(null);
      }
      return;
    }
    // Telegram 需要用户自备 api_id / api_hash，先展开表单，由 connectTelegram 真正提交。
    if (id === "telegram") {
      setConnectionError((prev) => ({ ...prev, [id]: "" }));
      setConnectionMessage((prev) => ({ ...prev, [id]: "" }));
      setQrFor(null);
      setTgFormOpen(true);
      return;
    }
    setBusy(id);
    setConnectionError((prev) => ({ ...prev, [id]: "" }));
    setConnectionMessage((prev) => ({ ...prev, [id]: "" }));
    try {
      if (id === "whatsapp") {
        const result = await api.addWhatsApp(`workbench-${Date.now()}`);
        if (result.qr) {
          setQrPayload((prev) => ({ ...prev, [id]: result.qr! }));
          setQrFor(id);
          setConnectionMessage((prev) => ({
            ...prev,
            [id]: t("apps.wa_connected_msg"),
          }));
        } else {
          setConnectionMessage((prev) => ({
            ...prev,
            [id]: t("apps.wa_no_qr_msg"),
          }));
        }
      } else {
        await api.addSocial(id, `workbench-${Date.now()}`);
        setConnectionMessage((prev) => ({
          ...prev,
          [id]: t("apps.social_pending_msg"),
        }));
      }
      markOnboardingStep("connect");
    } catch (error) {
      setQrFor(null);
      setConnectionError((prev) => ({
        ...prev,
        [id]: error instanceof Error ? error.message : t("apps.test_connect_fail"),
      }));
    } finally {
      setBusy(null);
    }
  };

  /** 由 TelegramCredentialForm 提交，走 POST /multi/tg/add（与 addWhatsApp / addSocial 同一套错误处理）。 */
  const connectTelegram = async (apiId: number, apiHash: string) => {
    const id: AppConnector["id"] = "telegram";
    setBusy(id);
    setConnectionError((prev) => ({ ...prev, [id]: "" }));
    setConnectionMessage((prev) => ({ ...prev, [id]: "" }));
    try {
      await api.addTelegram(`workbench-${Date.now()}`, apiId, apiHash);
      // 成功即卸载表单，输入框内的 hash 随之从内存消失。
      setTgFormOpen(false);
      setConnectionMessage((prev) => ({
        ...prev,
        [id]: t("apps.tg_pending_msg"),
      }));
      markOnboardingStep("connect");
    } catch (error) {
      // 失败时保留表单让用户改，但错误文案绝不回显凭据本身。
      setConnectionError((prev) => ({
        ...prev,
        [id]: error instanceof Error ? error.message : t("apps.test_connect_fail"),
      }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell title={t("apps.title")} subtitle={t("apps.desc")}>
      <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-10">
        <div className="panel flex items-start gap-4 p-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1 text-[13.5px] text-muted-foreground">
            <div className="font-semibold text-foreground">
              {t("apps.security_title")}
            </div>
            <div>
              {t("apps.security_desc_before")}
              <strong className="text-foreground">{t("apps.security_desc_isolated")}</strong>
              {t("apps.security_desc_after")}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps === null &&
            [...Array(6)].map((_, i) => (
              <div key={i} className="panel h-40 animate-pulse p-5">
                <div className="h-10 w-10 rounded-lg bg-muted" />
                <div className="mt-4 h-4 w-24 rounded bg-muted" />
                <div className="mt-2 h-3 w-40 rounded bg-muted" />
              </div>
            ))}
          {apps?.map((a) => {
            const meta = META[a.id];
            const connected = a.status === "connected";
            const showQr = qrFor === a.id && Boolean(qrPayload[a.id]) && !connected;
            const showTgForm = a.id === "telegram" && tgFormOpen && !connected;
            const wide = showQr || showTgForm;
            return (
              <div key={a.id} className={cn("panel flex flex-col gap-4 p-5", wide && "sm:col-span-2 lg:col-span-2")}>
                <div className="flex items-center gap-3">
                  <div className={cn("grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br text-lg font-bold text-primary-foreground shadow-soft", meta.color)}>
                    {meta.letter}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold">{a.name}</div>
                    <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                      {a.method === "qr" ? <QrCode className="h-3 w-3" /> : <ExternalLink className="h-3 w-3" />}
                      {a.method === "qr" ? "QR authorization" : "OAuth"} · {t("apps.official")}
                    </div>
                  </div>
                  {connected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-success">
                      <CheckCircle2 className="h-3 w-3" />
                      {t("apps.connected")}
                    </span>
                  )}
                </div>

                <div className="text-[12.5px] text-muted-foreground">
                  {connected
                    ? `Connected · ${new Date(a.connectedAt!).toLocaleDateString()}`
                    : t("apps.not_connected_hint")}
                </div>
                {connectionMessage[a.id] && (
                  <div className="rounded-lg border border-success/35 bg-success/10 px-3 py-2 text-[12px] text-success">
                    {connectionMessage[a.id]}
                  </div>
                )}
                {connectionError[a.id] && (
                  <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                    {connectionError[a.id]}
                  </div>
                )}

                <div className="mt-auto flex gap-2">
                  <button
                    disabled={busy === a.id || showTgForm}
                    onClick={() => toggle(a.id)}
                    className={cn(
                      "inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-semibold transition-colors",
                      connected
                        ? "border-border bg-surface hover:border-destructive/50 hover:text-destructive"
                        : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
                      showTgForm && "opacity-50",
                    )}
                  >
                    {busy === a.id && !showTgForm && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {connected
                      ? t("apps.disconnect")
                      : a.id === "telegram"
                        ? t("apps.tg_fill_and_connect_btn")
                        : t("apps.test_connect_btn")}
                  </button>
                </div>

                {showQr && <OfficialQR app={a} qr={qrPayload[a.id]} />}
                {showTgForm && (
                  <TelegramCredentialForm
                    busy={busy === a.id}
                    onSubmit={connectTelegram}
                    onCancel={() => {
                      setTgFormOpen(false);
                      setConnectionError((prev) => ({ ...prev, telegram: "" }));
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* Request more platforms — contact tech */}
          <div className="panel flex flex-col gap-3 border-dashed border-primary/35 bg-primary/[0.04] p-5">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                <Plus className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-bold">{t("apps.need_other_title")}</div>
                <div className="text-[12px] text-muted-foreground">
                  {t("apps.need_other_desc")}
                </div>
              </div>
            </div>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {t("apps.need_other_body")}
            </p>
            <button
              type="button"
              onClick={() => support.open("support")}
              className="mt-auto inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-[13px] font-bold text-primary-foreground hover:brightness-110"
            >
              <Headphones className="h-3.5 w-3.5" />
              {t("apps.contact_tech_btn")}
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
