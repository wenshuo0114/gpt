import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Apple, Copy, Check, Download, Monitor, ScanText, Shield, Terminal } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PremiumIconContainer } from "@/components/ui/premium-icon";
import { cn } from "@/lib/utils";
import { mintSsoExchangeCode } from "@/lib/sso-exchange.functions";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { PageFrame } from "@/components/workbench-layout";

/**
 * Render a translated sentence that embeds inline `<code>` spans.
 *
 * The dictionary string keeps the whole sentence in one key (so translators can
 * reorder freely) and marks slots as `{0}`, `{1}`, … — each is replaced by the
 * matching node from `slots`.
 */
function RichText({ template, slots }: { template: string; slots: React.ReactNode[] }) {
  const parts = template.split(/(\{\d+\})/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = /^\{(\d+)\}$/.exec(part);
        if (m) return <span key={i}>{slots[Number(m[1])]}</span>;
        return part;
      })}
    </>
  );
}

export const Route = createFileRoute("/download")({
  // `head()` runs outside React, so `t()` is unavailable here. Meta/OG tags are
  // crawler-facing, so they stay in English (the product's source language).
  head: () => ({
    meta: [
      { title: "Desktop client download · SHUO GPT" },
      {
        name: "description",
        content:
          "SHUO GPT desktop client scaffold for Windows, macOS and Linux. Every build ships a SHA-256 checksum and shuogpt:// SSO deep-link callback.",
      },
      { property: "og:title", content: "SHUO GPT desktop client download" },
      {
        property: "og:description",
        content: "Scaffolds for Windows, macOS and Linux, plus one-tap SSO sign-in",
      },
    ],
  }),
  component: DownloadPage,
});

const VERSION = "0.1.0";

interface PlatformBuild {
  id: "win" | "mac" | "linux";
  name: string;
  filename: string;
  size: string;
  sha256: string;
  icon: React.ReactNode;
  requirements: string;
  /** i18n key for the post-download install hint. */
  installNoteKey: string;
}

const BUILDS: PlatformBuild[] = [
  {
    id: "win",
    name: "Windows",
    filename: `shuogpt-desktop-win-${VERSION}.tar.gz`,
    size: "6.7 KB",
    sha256: "ee66fd62de47e5b32896cb06f5b9b2e7b6aac12e52f85d5169da847dadc472ad",
    icon: <Monitor className="h-5 w-5" />,
    requirements: "Windows 10 / 11 · Node.js 24 LTS",
    installNoteKey: "download.install_note",
  },
  {
    id: "mac",
    name: "macOS",
    filename: `shuogpt-desktop-mac-${VERSION}.tar.gz`,
    size: "6.7 KB",
    sha256: "ee66fd62de47e5b32896cb06f5b9b2e7b6aac12e52f85d5169da847dadc472ad",
    icon: <Apple className="h-5 w-5" />,
    requirements: "macOS 12+ · Apple Silicon / Intel",
    installNoteKey: "download.install_note",
  },
  {
    id: "linux",
    name: "Linux",
    filename: `shuogpt-desktop-linux-${VERSION}.tar.gz`,
    size: "6.7 KB",
    sha256: "ee66fd62de47e5b32896cb06f5b9b2e7b6aac12e52f85d5169da847dadc472ad",
    icon: <Terminal className="h-5 w-5" />,
    requirements: "Ubuntu 22.04+ / Fedora 39+ · Node.js 24",
    installNoteKey: "download.install_note",
  },
];

function DownloadPage() {
  const { t } = useI18n();
  const { user } = useAppStore();
  const authed = !!user;
  const [linking, setLinking] = useState(false);
  const [linkResult, setLinkResult] = useState<{
    code: string;
    deepLink: string;
    expiresAt: string;
  } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  async function generateLink() {
    if (!authed) {
      setLinkError(t("download.sso.need_signin"));
      return;
    }
    setLinking(true);
    setLinkError(null);
    try {
      const res = await mintSsoExchangeCode({ data: { clientName: "desktop" } });
      setLinkResult(res);
    } catch (e) {
      setLinkError((e as Error)?.message ?? t("download.sso.mint_failed"));
    } finally {
      setLinking(false);
    }
  }

  return (
    <AppShell title={t("download.title")} subtitle={t("download.subtitle")}>
      <PageFrame width="wide" className="space-y-6">
        {/* Hero */}
        <section className="panel p-6">
          <div className="flex items-start gap-4">
            <PremiumIconContainer>
              <Download className="h-5 w-5 text-primary" />
            </PremiumIconContainer>
            <div className="min-w-0 flex-1">
              <div className="text-eyebrow">SHUO GPT · Desktop Scaffold</div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">
                {t("download.hero.title")} v{VERSION}
              </h1>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                <RichText
                  template={t("download.hero.body")}
                  slots={[<code>shuogpt://</code>, <code>~/.shuogpt/sessions.db</code>]}
                />
              </p>
              <p className="mt-2 max-w-3xl text-[12px] text-muted-foreground">
                <RichText
                  template={t("download.hero.manifest")}
                  slots={[
                    <a href="/releases/latest.json" className="font-semibold text-primary hover:underline">
                      /releases/latest.json
                    </a>,
                  ]}
                />
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-mono">
                  v{VERSION}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2.5 py-1 text-success">
                  <Shield className="h-3 w-3" /> {t("download.badge.signed_sso")}
                </span>
                <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-muted-foreground">
                  {t("download.badge.mit")}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Platform grid */}
        <section className="grid gap-4 md:grid-cols-3">
          {BUILDS.map((b) => (
            <PlatformCard key={b.id} build={b} />
          ))}
        </section>

        {/* Screenshot translate — self-built desktop tool */}
        <section className="panel space-y-3 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <PremiumIconContainer>
              <ScanText className="h-5 w-5 text-primary" />
            </PremiumIconContainer>
            <div className="min-w-0 flex-1">
              <div className="text-eyebrow">{t("download.ocr.eyebrow")}</div>
              <h2 className="mt-1 text-lg font-bold">{t("download.ocr.title")}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                <RichText
                  template={t("download.ocr.body")}
                  slots={[
                    <strong className="text-foreground">{t("download.ocr.body_strong")}</strong>,
                    <code className="rounded bg-muted px-1">~/screenshot-translate</code>,
                  ]}
                />
              </p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-[12.5px]">
            {[
              ["download.ocr.key.dblclick", "download.ocr.act.copy_translation"],
              ["download.ocr.key.rightclick", "download.ocr.act.reselect"],
              ["download.ocr.key.esc", "download.ocr.act.cancel"],
              ["download.ocr.key.buttons", "download.ocr.act.copy_source"],
            ].map(([kKey, vKey]) => (
              <div key={kKey} className="rounded-lg border border-border bg-surface-2/50 px-3 py-2">
                <div className="font-bold text-foreground">{t(kKey)}</div>
                <div className="text-muted-foreground">{t(vKey)}</div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-muted-foreground">
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-foreground">
              {t("download.ocr.launch")}
            </div>
            ~/screenshot-translate/run.sh
            <br />
            ~/screenshot-translate/run.sh --daemon
            <br />
            # {t("download.ocr.hotkey_hint")}
          </div>
          <p className="text-[12px] text-muted-foreground">
            <RichText
              template={t("download.ocr.api_note")}
              slots={[<code className="rounded bg-muted px-1">XAI_API_KEY</code>]}
            />
          </p>
        </section>

        {/* SSO 深链 */}
        <section className="panel p-6">
          <div className="flex items-start gap-3">
            <PremiumIconContainer>
              <Shield className="h-5 w-5 text-primary" />
            </PremiumIconContainer>
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <div className="text-eyebrow">SSO · shuogpt://auth</div>
                <h2 className="mt-1 text-lg font-bold">{t("download.sso.title")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  <RichText
                    template={t("download.sso.body")}
                    slots={[
                      <code>shuogpt://auth?code=…</code>,
                      <code>/api/public/sso-exchange</code>,
                    ]}
                  />
                </p>
              </div>
              <button
                onClick={generateLink}
                disabled={linking}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-soft hover:brightness-110 disabled:opacity-60"
              >
                {linking ? t("download.sso.minting") : t("download.sso.generate")}
              </button>
              {linkError && (
                <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-warning">
                  {linkError}
                  {!authed && (
                    <>
                      {" "}
                      <Link to="/auth" className="underline">
                        {t("download.sso.go_signin")}
                      </Link>
                    </>
                  )}
                </div>
              )}
              {linkResult && <SsoLinkPanel result={linkResult} />}
            </div>
          </div>
        </section>
      </PageFrame>
    </AppShell>
  );
}

function PlatformCard({ build }: { build: PlatformBuild }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const href = `/downloads/${build.filename}`;
  return (
    <div className="panel flex flex-col p-5">
      <div className="flex items-center gap-3">
        <PremiumIconContainer>{build.icon}</PremiumIconContainer>
        <div className="min-w-0">
          <div className="text-eyebrow">{build.name}</div>
          <div className="text-[15px] font-bold">SHUO GPT Desktop</div>
        </div>
      </div>

      <dl className="mt-3 space-y-1 text-[12px] text-muted-foreground">
        <div className="flex justify-between gap-2">
          <dt>{t("download.field.version")}</dt>
          <dd className="font-mono tabular-nums text-foreground">{VERSION}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t("download.field.size")}</dt>
          <dd className="font-mono tabular-nums text-foreground">{build.size}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t("download.field.requirements")}</dt>
          <dd className="text-right text-foreground">{build.requirements}</dd>
        </div>
      </dl>

      <a
        href={href}
        download={build.filename}
        className="mt-4 inline-flex items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-soft hover:brightness-110"
      >
        <Download className="h-4 w-4" /> {t("landing.footer_download")} {build.name}
      </a>

      <div className="mt-3 rounded-md border border-border bg-surface-2/50 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            SHA-256
          </span>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(build.sha256);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? t("tr.copied") : t("tr.copy")}
          </button>
        </div>
        <code className="mt-1 block break-all font-mono text-[10.5px] leading-relaxed text-foreground/80">
          {build.sha256}
        </code>
      </div>

      <p className="mt-3 text-[11.5px] text-muted-foreground">{t(build.installNoteKey)}</p>
    </div>
  );
}

function SsoLinkPanel({
  result,
}: {
  result: { code: string; deepLink: string; expiresAt: string };
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const remaining = Math.max(
    0,
    Math.round((new Date(result.expiresAt).getTime() - Date.now()) / 60_000),
  );

  return (
    <div className="rounded-lg border border-border bg-surface-2/50 p-3 text-[12.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{t("download.sso.one_time_code")}</span>
        <span className="text-muted-foreground">
          {t("download.sso.expires_in").replace("{n}", String(remaining))}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <code className="flex-1 truncate rounded-md border border-border bg-background px-2 py-1.5 font-mono text-[11.5px]">
          {result.code}
        </code>
        <CopyBtn
          onCopy={() => navigator.clipboard.writeText(result.code)}
          active={copied === "code"}
          onDone={() => setCopied("code")}
          onReset={() => setCopied(null)}
        />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <a
          href={result.deepLink}
          className={cn(
            "flex-1 truncate rounded-md border border-primary/40 bg-primary/10",
            "px-2 py-1.5 font-mono text-[11.5px] text-primary hover:bg-primary/20",
          )}
        >
          {result.deepLink}
        </a>
        <CopyBtn
          onCopy={() => navigator.clipboard.writeText(result.deepLink)}
          active={copied === "link"}
          onDone={() => setCopied("link")}
          onReset={() => setCopied(null)}
        />
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {t("download.sso.deeplink_hint")}
      </p>
    </div>
  );
}

function CopyBtn({
  onCopy,
  active,
  onDone,
  onReset,
}: {
  onCopy: () => void;
  active: boolean;
  onDone: () => void;
  onReset: () => void;
}) {
  return (
    <button
      onClick={() => {
        onCopy();
        onDone();
        setTimeout(onReset, 1500);
      }}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:border-primary/60 hover:text-primary"
    >
      {active ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
