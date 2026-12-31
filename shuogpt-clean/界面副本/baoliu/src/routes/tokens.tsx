import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { Copy, Check, Palette } from "lucide-react";

export const Route = createFileRoute("/tokens")({
  component: TokensPage,
  // `head()` runs outside React, so `t()` is unavailable here. This route is
  // noindex (internal design-token viewer), so meta stays in English.
  head: () => ({
    meta: [
      { title: "Design tokens · SHUOGPT" },
      {
        name: "description",
        content: "Inspect SHUOGPT color tokens (OKLCH / HEX) alongside live component previews.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

type TokenGroup = {
  /** i18n key for the group heading. */
  titleKey: string;
  /** i18n key for the optional group description. */
  descKey?: string;
  tokens: { nameKey: string; varName: string; note?: string }[];
};

const GROUPS: TokenGroup[] = [
  {
    titleKey: "tokens.group.surfaces",
    descKey: "tokens.group.surfaces_desc",
    tokens: [
      { nameKey: "tokens.background", varName: "--background" },
      { nameKey: "tokens.foreground", varName: "--foreground" },
      { nameKey: "tokens.surface_1", varName: "--surface" },
      { nameKey: "tokens.surface_2", varName: "--surface-2" },
      { nameKey: "tokens.card", varName: "--card" },
      { nameKey: "tokens.card_foreground", varName: "--card-foreground" },
      { nameKey: "tokens.popover", varName: "--popover" },
      { nameKey: "tokens.popover_foreground", varName: "--popover-foreground" },
    ],
  },
  {
    titleKey: "tokens.group.brand",
    descKey: "tokens.group.brand_desc",
    tokens: [
      { nameKey: "tokens.primary", varName: "--primary" },
      { nameKey: "tokens.primary_foreground", varName: "--primary-foreground" },
      { nameKey: "tokens.accent", varName: "--accent" },
      { nameKey: "tokens.accent_foreground", varName: "--accent-foreground" },
      { nameKey: "tokens.secondary", varName: "--secondary" },
      { nameKey: "tokens.secondary_foreground", varName: "--secondary-foreground" },
      { nameKey: "tokens.ring", varName: "--ring" },
    ],
  },
  {
    titleKey: "tokens.group.status",
    tokens: [
      { nameKey: "tokens.destructive", varName: "--destructive" },
      { nameKey: "tokens.success", varName: "--success" },
      { nameKey: "tokens.warning", varName: "--warning" },
    ],
  },
  {
    titleKey: "tokens.group.text",
    tokens: [
      { nameKey: "tokens.muted", varName: "--muted" },
      { nameKey: "tokens.muted_foreground", varName: "--muted-foreground" },
      { nameKey: "tokens.text_strong", varName: "--text-strong" },
      { nameKey: "tokens.text_subtle", varName: "--text-subtle" },
      { nameKey: "tokens.text_faint", varName: "--text-faint" },
      { nameKey: "tokens.placeholder", varName: "--placeholder" },
    ],
  },
  {
    titleKey: "tokens.group.borders",
    tokens: [
      { nameKey: "tokens.border", varName: "--border" },
      { nameKey: "tokens.border_strong", varName: "--border-strong" },
      { nameKey: "tokens.input", varName: "--input" },
      { nameKey: "tokens.bg_disabled", varName: "--bg-disabled" },
    ],
  },
  {
    titleKey: "tokens.group.sidebar",
    tokens: [
      { nameKey: "tokens.sidebar", varName: "--sidebar" },
      { nameKey: "tokens.sidebar_foreground", varName: "--sidebar-foreground" },
      { nameKey: "tokens.sidebar_accent", varName: "--sidebar-accent" },
      { nameKey: "tokens.sidebar_accent_foreground", varName: "--sidebar-accent-foreground" },
      { nameKey: "tokens.sidebar_border", varName: "--sidebar-border" },
    ],
  },
];

/** Resolve a CSS variable to its raw declaration and to a hex approximation. */
function useResolvedTokens(varNames: string[]) {
  const [values, setValues] = useState<Record<string, { raw: string; hex: string }>>({});

  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.position = "absolute";
    probe.style.opacity = "0";
    probe.style.pointerEvents = "none";
    document.body.appendChild(probe);

    const rootStyle = getComputedStyle(document.documentElement);
    const next: Record<string, { raw: string; hex: string }> = {};

    for (const name of varNames) {
      const raw = rootStyle.getPropertyValue(name).trim();
      probe.style.color = `var(${name})`;
      const rgb = getComputedStyle(probe).color; // rgb(x, y, z) or rgba(...)
      next[name] = { raw, hex: rgbToHex(rgb) };
    }
    setValues(next);
    document.body.removeChild(probe);
  }, [varNames.join("|")]);

  return values;
}

function rgbToHex(rgb: string): string {
  const m = rgb.match(/-?\d+(\.\d+)?/g);
  if (!m || m.length < 3) return "—";
  const [r, g, b] = m.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function TokensPage() {
  const { t } = useI18n();
  const allVars = useMemo(() => GROUPS.flatMap((g) => g.tokens.map((t) => t.varName)), []);
  const resolved = useResolvedTokens(allVars);
  const [themeTick, setThemeTick] = useState(0);

  // Re-probe when the .dark class or CSS vars change (theme tuner writes inline).
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeTick((n) => n + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    return () => obs.disconnect();
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resolvedLive = useResolvedTokens(useMemo(() => allVars, [themeTick]));
  const merged = { ...resolved, ...resolvedLive };

  return (
    <AppShell
      title={t("nav.tokens")}
      subtitle={t("tokens.subtitle")}
      requireAuth={false}
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-8 px-4 py-6 lg:px-8">
        <IntroCard />

        {GROUPS.map((g) => (
          <TokenGroupCard key={g.titleKey} group={g} resolved={merged} />
        ))}

        <ComponentPreviews />
      </div>
    </AppShell>
  );
}

function IntroCard() {
  const { t } = useI18n();
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]">
      <div className="flex items-start gap-3">
        <div className="rounded-xl border border-border bg-surface-2 p-2">
          <Palette className="h-5 w-5 text-primary" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">{t("tokens.intro.title")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("tokens.intro.body")}
            <span className="ml-1 text-text-faint">
              {t("tokens.intro.note")}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function TokenGroupCard({
  group,
  resolved,
}: {
  group: TokenGroup;
  resolved: Record<string, { raw: string; hex: string }>;
}) {
  const { t } = useI18n();
  return (
    <section className="rounded-2xl border border-border bg-card shadow-[var(--shadow-soft)]">
      <header className="border-b border-border px-5 py-4">
        <h3 className="text-sm font-semibold text-foreground">{t(group.titleKey)}</h3>
        {group.descKey && (
          <p className="mt-0.5 text-xs text-muted-foreground">{t(group.descKey)}</p>
        )}
      </header>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {group.tokens.map((tok) => (
          <TokenSwatch key={tok.varName} token={tok} value={resolved[tok.varName]} />
        ))}
      </div>
    </section>
  );
}

function TokenSwatch({
  token,
  value,
}: {
  token: { nameKey: string; varName: string };
  value?: { raw: string; hex: string };
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<"hex" | "oklch" | null>(null);
  const copy = async (text: string, kind: "hex" | "oklch") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1200);
    } catch {}
  };
  const raw = value?.raw || "—";
  const hex = value?.hex || "—";
  const label = t(token.nameKey);

  return (
    <div className="group overflow-hidden rounded-xl border border-border bg-surface transition hover:border-border-strong">
      <div
        className="h-16 w-full border-b border-border"
        style={{ background: `var(${token.varName})` }}
        aria-label={t("tokens.swatch_aria").replace("{name}", label)}
      />
      <div className="space-y-2 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-foreground">{label}</span>
          <code className="font-mono text-[11px] text-text-faint">{token.varName}</code>
        </div>

        <button
          onClick={() => copy(raw, "oklch")}
          className="flex w-full items-center justify-between rounded-md border border-border bg-surface-2 px-2 py-1.5 text-left text-[11px] transition hover:border-border-strong"
        >
          <span className="truncate font-mono text-foreground">{raw}</span>
          {copied === "oklch" ? (
            <Check className="h-3 w-3 shrink-0 text-success" />
          ) : (
            <Copy className="h-3 w-3 shrink-0 text-muted-foreground" />
          )}
        </button>

        <button
          onClick={() => copy(hex, "hex")}
          className="flex w-full items-center justify-between rounded-md border border-border bg-surface-2 px-2 py-1.5 text-left text-[11px] transition hover:border-border-strong"
        >
          <span className="font-mono text-foreground">{hex}</span>
          {copied === "hex" ? (
            <Check className="h-3 w-3 shrink-0 text-success" />
          ) : (
            <Copy className="h-3 w-3 shrink-0 text-muted-foreground" />
          )}
        </button>
      </div>
    </div>
  );
}

function ComponentPreviews() {
  const { t } = useI18n();
  return (
    <section className="rounded-2xl border border-border bg-card shadow-[var(--shadow-soft)]">
      <header className="border-b border-border px-5 py-4">
        <h3 className="text-sm font-semibold text-foreground">{t("tokens.preview.title")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t("tokens.preview.subtitle")}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-2">
        {/* Buttons */}
        <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">{t("tokens.preview.buttons")}</p>
          <div className="flex flex-wrap gap-2">
            <button className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90">
              {t("tokens.btn.primary")}
            </button>
            <button className="rounded-md bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground hover:opacity-90">
              {t("tokens.btn.secondary")}
            </button>
            <button className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm font-medium text-foreground hover:border-border-strong">
              {t("tokens.btn.outline")}
            </button>
            <button className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:opacity-90">
              {t("tokens.btn.accent")}
            </button>
            <button className="rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground hover:opacity-90">
              {t("tokens.btn.destructive")}
            </button>
            <button
              disabled
              className="rounded-md border border-border px-3 py-1.5 text-sm font-medium opacity-60"
              style={{ background: "var(--bg-disabled)", color: "var(--muted-foreground)" }}
            >
              {t("tokens.btn.disabled")}
            </button>
          </div>
        </div>

        {/* Inputs */}
        <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted-foreground">{t("tokens.preview.inputs")}</p>
          <input
            placeholder={t("tokens.input.placeholder")}
            className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground placeholder:text-placeholder focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          <textarea
            placeholder={t("tokens.input.multiline_placeholder")}
            rows={2}
            className="w-full resize-none rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground placeholder:text-placeholder focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </div>

        {/* Alerts */}
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4 lg:col-span-2">
          <p className="text-xs font-medium text-muted-foreground">{t("tokens.preview.alerts")}</p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                borderColor: "color-mix(in oklab, var(--success) 40%, transparent)",
                background: "color-mix(in oklab, var(--success) 12%, transparent)",
                color: "var(--foreground)",
              }}
            >
              <span style={{ color: "var(--success)" }}>●</span> {t("tokens.alert.saved")}
            </div>
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                borderColor: "color-mix(in oklab, var(--warning) 40%, transparent)",
                background: "color-mix(in oklab, var(--warning) 12%, transparent)",
                color: "var(--foreground)",
              }}
            >
              <span style={{ color: "var(--warning)" }}>●</span> {t("tokens.alert.quota_low")}
            </div>
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                borderColor: "color-mix(in oklab, var(--destructive) 40%, transparent)",
                background: "color-mix(in oklab, var(--destructive) 12%, transparent)",
                color: "var(--foreground)",
              }}
            >
              <span style={{ color: "var(--destructive)" }}>●</span> {t("tokens.alert.api_down")}
            </div>
          </div>
        </div>

        {/* Sidebar preview */}
        <div className="space-y-3 rounded-xl border border-border p-0 lg:col-span-2" style={{ background: "var(--sidebar)" }}>
          <div className="border-b p-3" style={{ borderColor: "var(--sidebar-border)", color: "var(--sidebar-foreground)" }}>
            <p className="text-xs opacity-70">{t("tokens.preview.sidebar")}</p>
          </div>
          <div className="grid grid-cols-2 gap-1 p-3 md:grid-cols-4">
            {["nav.workbench", "nav.translate", "nav.chat", "nav.settings"].map((key, i) => (
              <div
                key={key}
                className="rounded-md px-3 py-2 text-sm"
                style={
                  i === 1
                    ? {
                        background: "var(--sidebar-accent)",
                        color: "var(--sidebar-accent-foreground)",
                      }
                    : { color: "var(--sidebar-foreground)" }
                }
              >
                {t(key)}
              </div>
            ))}
          </div>
        </div>

        {/* Typography */}
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4 lg:col-span-2">
          <p className="text-xs font-medium text-muted-foreground">{t("tokens.group.text")}</p>
          <p style={{ color: "var(--text-strong)" }} className="text-lg font-semibold">{t("tokens.text_strong")} · text-strong</p>
          <p className="text-sm text-foreground">{t("tokens.body_text")} · foreground</p>
          <p className="text-sm" style={{ color: "var(--text-subtle)" }}>{t("tokens.text_subtle")} · text-subtle</p>
          <p className="text-xs" style={{ color: "var(--text-faint)" }}>{t("tokens.text_faint")} · text-faint</p>
          <p className="text-xs" style={{ color: "var(--placeholder)" }}>{t("tokens.placeholder")} · placeholder</p>
        </div>
      </div>
    </section>
  );
}
