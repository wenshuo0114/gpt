import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useToast } from "@/components/toast";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  UsersRound,
  Fingerprint,
  Phone,
  Play,
  Pause,
  Upload,
  Plus,
  Trash2,
  Save,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Wand2,
  Lock,
  Crown,
  RefreshCw,
} from "lucide-react";
import {
  type PersonaProfile,
  type NumberRecord,
  type Platform,
  type AddTaskConfig,
  PLATFORM_LABEL,
  WIRED_PLATFORMS,
  loadPersonas,
  savePersonas,
  createPersona as createLocalPersona,
  loadNumbers,
  saveNumbers,
  updateNumberStatus,
  loadSchedulerConfig,
  saveSchedulerConfig,
  loadSchedulerLog,
  SlowAddScheduler,
  type SchedulerLog,
} from "@/lib/account-ops";
import { CUSTOMER_ENV_CONFIG_LOCK_DETAIL, CUSTOMER_ENV_CONFIG_UNLOCKED } from "@/lib/feature-gates";
import { ContactArchivePanel } from "@/components/contact-archive-panel";
import { parseDocumentToReplies } from "@/utils/script-importer";
import { quotasForMembershipTier } from "@/lib/membership-quotas";
import { api, ApiError, extractQuotaCode, type PersonaDto, type TeamMemberDto } from "@/lib/api-client";

export const Route = createFileRoute("/accounts")({
  component: AccountsPage,
  head: () => ({
    meta: [
      { title: "Account Ops Center · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Persona scripts, sub-accounts, locked customer-owned env fields, contact dedup, paced friend-add.",
      },
    ],
  }),
});

type TabId = "personas" | "subaccounts" | "devices" | "numbers" | "scheduler";

import { TIER_RANK, getEffectiveTier, tierAtLeast } from "@/lib/account-contract";
type Tier = "free" | "starter" | "pro" | "elite";

const TAB_REQUIREMENT: Record<TabId, { min: Tier }> = {
  personas: { min: "starter" },
  subaccounts: { min: "pro" },
  devices: { min: "starter" },
  numbers: { min: "elite" },
  scheduler: { min: "elite" },
};

function SyncMembershipButton({ className }: { className?: string }) {
  const { refreshUser } = useAppStore();
  const { t } = useI18n();
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const u = await refreshUser();
      const tierName = u?.tier ? t(`plans.${u.tier}`) : t("accounts.latest_status");
      toast.success(
        t("accounts.sync_ok"),
        t("accounts.sync_ok_detail").replace("{name}", tierName),
      );
    } catch {
      toast.info(t("accounts.sync_done"));
    } finally {
      setTimeout(() => setSyncing(false), 500);
    }
  };

  return (
    <button
      type="button"
      onClick={handleSync}
      disabled={syncing}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-[12px] font-bold text-primary transition-colors hover:bg-primary/20 disabled:opacity-50 shadow-xs",
        className,
      )}
    >
      <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin text-primary")} />
      {syncing ? t("accounts.syncing") : t("accounts.sync")}
    </button>
  );
}

function TierGate({ min, children }: { min: Tier; children: React.ReactNode }) {
  // Contract: gate strictly on server-issued user_tier (via entitlements).
  // Sub-accounts inherit the parent tier from the API — never read a cached
  // sub-account `plan` to elevate this decision.
  const { user, entitlements, refreshUser } = useAppStore();
  const { t } = useI18n();
  const tier = getEffectiveTier(user, entitlements);
  const planLabel = t(`plans.${min}`);

  // Entering a gated module → pull latest membership (admin may have just upgraded)
  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  if (tierAtLeast(tier, min)) return <>{children}</>;
  return (
    <div className="panel flex flex-col items-center justify-center gap-4 p-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-primary/25 to-accent/20">
        {min === "elite" ? <Crown className="h-6 w-6 text-primary" /> : <Lock className="h-6 w-6 text-primary" />}
      </div>
      <div>
        <div className="text-[16px] font-bold">{t("accounts.gate_need").replace("{plan}", planLabel)}</div>
        <div className="mt-1 text-[13px] text-muted-foreground">
          {t("accounts.gate_current")}
          <b className="text-foreground">
            {entitlements?.planName || tier}
          </b>
          （{tier}）· {t("accounts.gate_unlock")}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <SyncMembershipButton />
        <a
          href="/plans"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-[13px] font-bold text-primary-foreground hover:bg-primary/90"
        >
          <Crown className="h-3.5 w-3.5" /> {t("accounts.upgrade")}
        </a>
      </div>
    </div>
  );
}

function AccountsPage() {
  const [tab, setTab] = useState<TabId>("personas");
  const { user, entitlements, refreshUser } = useAppStore();
  const { t } = useI18n();
  const tier = getEffectiveTier(user, entitlements);

  const seats = quotasForMembershipTier(tier);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  return (
    <AppShell
      title={t("accounts.title")}
      subtitle={t("accounts.subtitle")}
    >
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-muted-foreground">{t("accounts.member_status")}：</span>
            <b className="rounded bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">
              {entitlements?.planName || tier}
            </b>
            <span className="font-mono text-xs text-muted-foreground">({tier})</span>
            <span className="text-muted-foreground">
              · {t("personas.quota")}{seats.personas}
              · {t("accounts.subaccounts.quota_short")}{seats.subAccounts}
              · {t("personas.window_limit")}{seats.instances}
            </span>
          </div>
          <SyncMembershipButton />
        </div>
        <div className="mb-5 flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface p-1">
          {(
            [
              { id: "personas", label: t("accounts.tab.personas"), icon: UsersRound },
              { id: "subaccounts", label: t("accounts.tab.subaccounts"), icon: Crown },
              { id: "devices", label: t("accounts.tab.devices"), icon: Fingerprint },
              { id: "numbers", label: t("accounts.tab.numbers"), icon: Phone },
              { id: "scheduler", label: t("accounts.tab.scheduler"), icon: Wand2 },
            ] as { id: TabId; label: string; icon: typeof UsersRound }[]
          ).map((tItem) => {
            const Icon = tItem.icon;
            const active = tab === tItem.id;
            const req = TAB_REQUIREMENT[tItem.id];
            const locked = TIER_RANK[tier] < TIER_RANK[req.min];
            const reqLabel = t(`plans.${req.min}`);
            return (
              <button
                key={tItem.id}
                onClick={() => setTab(tItem.id)}
                title={locked ? `${t("accounts.need_tier")}${reqLabel}` : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-semibold transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-background hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tItem.label}
                {locked && (
                  <span className={cn(
                    "ml-0.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                    active ? "bg-foreground/20 text-primary-foreground" : "bg-warning/15 text-warning dark:text-warning",
                  )}>
                    {req.min === "elite" ? <Crown className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                    {reqLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {tab === "personas" && (
          <TierGate min={TAB_REQUIREMENT.personas.min}>
            <PersonasTab />
          </TierGate>
        )}
        {tab === "subaccounts" && (
          <TierGate min={TAB_REQUIREMENT.subaccounts.min}>
            <SubAccountsTab />
          </TierGate>
        )}
        {tab === "devices" && (
          <TierGate min={TAB_REQUIREMENT.devices.min}>
            <DevicesTab />
          </TierGate>
        )}
        {tab === "numbers" && (
          <TierGate min={TAB_REQUIREMENT.numbers.min}>
            <NumbersTab />
          </TierGate>
        )}
        {tab === "scheduler" && (
          <TierGate min={TAB_REQUIREMENT.scheduler.min}>
            <SchedulerTab />
          </TierGate>
        )}

        <div className="mt-6 rounded-lg border border-warning/30 bg-warning/5 p-4 text-[13px] text-warning dark:text-warning">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-bold">{t("accounts.compliance_title")}</div>
              <div className="mt-1 leading-relaxed">
                {t("accounts.compliance_body")}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function mergeOfficialPersonas(official: PersonaDto[], local: PersonaProfile[]): PersonaProfile[] {
  const byId = new Map(local.map((p) => [p.id, p]));
  const officialIds = new Set<string>();
  const merged = official.map((row) => {
    const id = String(row.id);
    officialIds.add(id);
    const existing = byId.get(id);
    const description = String(row.description ?? "");
    if (existing) {
      return {
        ...existing,
        id,
        name: row.name,
        // Official description is source of truth for bio after sync / PUT.
        detailedBio: description || existing.detailedBio,
      };
    }
    const base = createLocalPersona(row.name);
    return { ...base, id, name: row.name, detailedBio: description };
  });
  const extras = local.filter((p) => !officialIds.has(p.id));
  return [...merged, ...extras];
}

// ============================================================
// Tab 1 · Personas + script library + auto-reply toggle
// ============================================================

function PersonasTab() {
  const toast = useToast();
  const { entitlements, user } = useAppStore();
  const { t } = useI18n();
  const tier = getEffectiveTier(user, entitlements);
  const quota = quotasForMembershipTier(tier).personas;
  const planName = entitlements?.planName ?? t(`plans.${tier}`);
  const [list, setList] = useState<PersonaProfile[]>(() => loadPersonas());
  const [activeId, setActiveId] = useState<string | null>(list[0]?.id ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  const atLimit = list.length >= quota;

  const active = list.find((p) => p.id === activeId) ?? null;

  const reloadOfficialPersonas = useCallback(async () => {
    try {
      const rows = await api.listPersonas();
      setList((prev) => mergeOfficialPersonas(rows, prev));
      if (typeof window !== "undefined") window.dispatchEvent(new Event("persona-updated"));
      return rows;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    savePersonas(list);
  }, [list]);

  useEffect(() => {
    if (!activeId && list.length > 0) {
      setActiveId(list[0].id);
    }
  }, [activeId, list]);

  useEffect(() => {
    void reloadOfficialPersonas();
  }, [reloadOfficialPersonas]);

  const addPersona = async () => {
    if (atLimit) {
      toast.push({
        kind: "error",
        title: t("accounts.personas.limit_title"),
        desc: t("accounts.personas.limit_desc").replace("{plan}", planName).replace("{quota}", String(quota)),
      });
      return;
    }
    try {
      const created = await api.createPersona({
        name: t("accounts.personas.default_name").replace("{n}", String(list.length + 1)),
        description: "",
      });
      const id = String(created.id);
      const next: PersonaProfile = {
        ...createLocalPersona(created.name),
        id,
        name: created.name,
      };
      setList((prev) => mergeOfficialPersonas([created], [...prev.filter((p) => p.id !== id), next]));
      setActiveId(id);
      await reloadOfficialPersonas();
      toast.success(t("accounts.personas.created_title"), t("accounts.personas.created_desc"));
    } catch (e) {
      const code = e instanceof ApiError ? extractQuotaCode(e.detail) : null;
      const msg = e instanceof ApiError ? e.message : t("accounts.personas.create_fail");
      toast.push({
        kind: "error",
        title: code === "persona_quota" ? t("accounts.personas.limit_title") : t("accounts.personas.create_fail"),
        desc: code ? `${msg} (${code})` : msg,
      });
    }
  };

  const patch = (id: string, patch: Partial<PersonaProfile>) => {
    setList((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p)),
    );
  };

  const saveOfficialPersona = async () => {
    if (!active) return;
    try {
      await api.updatePersona(active.id, {
        name: active.name.trim() || active.name,
        description: active.detailedBio,
      });
      await reloadOfficialPersonas();
      toast.success(t("accounts.personas.saved_title"), t("accounts.personas.saved_desc"));
    } catch (e) {
      const code = e instanceof ApiError ? extractQuotaCode(e.detail) : null;
      const msg = e instanceof ApiError ? e.message : t("accounts.personas.save_fail");
      toast.push({
        kind: "error",
        title: t("accounts.personas.save_fail"),
        desc: code ? `${msg} (${code})` : msg,
      });
    }
  };

  const removeActive = async () => {
    if (!active) return;
    if (!confirm(t("accounts.personas.delete_confirm").replace("{name}", active.name))) return;
    try {
      await api.deletePersona(active.id);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) {
        const code = e instanceof ApiError ? extractQuotaCode(e.detail) : null;
        const msg = e instanceof ApiError ? e.message : t("accounts.personas.delete_btn");
        toast.push({
          kind: "error",
          title: t("accounts.personas.delete_btn"),
          desc: code ? `${msg} (${code})` : msg,
        });
        return;
      }
    }
    setList((prev) => prev.filter((p) => p.id !== active.id));
    setActiveId(null);
    await reloadOfficialPersonas();
  };

  const importScript = async (file: File) => {
    if (!active) return;
    try {
      const lines = await parseDocumentToReplies(file);
      if (!lines.length) throw new Error(t("accounts.personas.import_empty"));
      const quickReplies = [
        ...active.quickReplies,
        ...lines.map((l, i) => ({ trigger: `auto_${Date.now()}_${i}`, response: l })),
      ];
      patch(active.id, { quickReplies });
      toast.success(
        t("accounts.personas.import_done_title"),
        t("accounts.personas.import_done_desc").replace("{count}", String(lines.length)),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : t("accounts.personas.import_failed");
      toast.push({ kind: "error", title: t("accounts.personas.import_failed"), desc: message });
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">

      <div className="panel flex flex-col p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-eyebrow truncate">{t("accounts.personas.lib_title")} · {list.length} / {quota}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{planName}</div>
          </div>
          <button
            onClick={() => void addPersona()}
            disabled={atLimit}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> {t("accounts.personas.create_btn")}
          </button>
        </div>
        {atLimit && (
          <div className="mb-2 rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-[11.5px] text-warning dark:text-warning">
            {t("accounts.personas.limit_banner").replace("{plan}", planName)}<a href="/plans" className="font-bold underline">{t("accounts.personas.upgrade_expand")}</a>
          </div>
        )}

        <div className="flex flex-col gap-1">
          {list.length === 0 && (
            <div className="rounded-md border border-dashed border-border p-4 text-center text-[13px] text-muted-foreground">
              {t("accounts.personas.empty")}
            </div>
          )}
          {list.map((p) => {
            const isActive = p.id === activeId;
            return (
              <button
                key={p.id}
                onClick={() => setActiveId(p.id)}
                className={cn(
                  "flex items-center justify-between rounded-md border px-2.5 py-2 text-left text-[13.5px] transition-colors",
                  isActive
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border bg-background hover:border-border-strong",
                )}
              >
                <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                <span
                  className={cn(
                    "ml-2 shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold",
                    p.autoReplyEnabled
                      ? "bg-success/15 text-success dark:text-success"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {p.autoReplyEnabled ? t("accounts.personas.badge_on") : t("accounts.personas.badge_off")}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!active ? (
        <div className="panel grid place-items-center p-10 text-center text-[14px] text-muted-foreground">
          {t("accounts.personas.select_placeholder")}
        </div>
      ) : (
        <div className="panel flex flex-col gap-5 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={active.name}
              onChange={(e) => patch(active.id, { name: e.target.value })}
              className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-[14px] font-bold outline-none focus:border-primary"
              placeholder={t("accounts.personas.name_placeholder")}
            />
            <button
              onClick={() => void removeActive()}
              className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-background px-2.5 py-2 text-[12.5px] font-semibold text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("accounts.personas.delete_btn")}
            </button>
            <button
              type="button"
              onClick={() => void saveOfficialPersona()}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-2 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90"
            >
              <Save className="h-3.5 w-3.5" /> {t("accounts.personas.save_official_btn")}
            </button>
          </div>

          <div>
            <label className="text-eyebrow mb-1 block">{t("accounts.personas.bio_label")}</label>
            <textarea
              value={active.detailedBio}
              onChange={(e) => patch(active.id, { detailedBio: e.target.value })}
              rows={10}
              placeholder={t("accounts.personas.bio_placeholder")}
              className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[13.5px] leading-relaxed outline-none focus:border-primary"
            />
            <div className="mt-1 text-[12px] text-muted-foreground">
              {t("accounts.personas.bio_hint").replace("{count}", active.detailedBio.length.toLocaleString())}
            </div>
          </div>

          {/* Auto-reply safety toggle */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[14.5px] font-bold">{t("accounts.personas.auto_engine_title")}</div>
                <div className="mt-0.5 text-[12.5px] text-muted-foreground">
                  {t("accounts.personas.auto_engine_desc")}
                </div>
              </div>
              <button
                onClick={() => patch(active.id, { autoReplyEnabled: !active.autoReplyEnabled })}
                className={cn(
                  "shrink-0 rounded-lg px-4 py-2 text-[13px] font-bold transition-all",
                  active.autoReplyEnabled
                    ? "bg-success text-primary-foreground hover:bg-success"
                    : "border border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20 dark:text-destructive",
                )}
              >
                {active.autoReplyEnabled ? t("accounts.personas.auto_enabled") : t("accounts.personas.auto_disabled")}
              </button>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-[13px]">
                <div className="mb-1 text-muted-foreground">{t("accounts.personas.delay_min")}</div>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={active.scriptConfig.replyDelayMin}
                  onChange={(e) =>
                    patch(active.id, {
                      scriptConfig: {
                        ...active.scriptConfig,
                        replyDelayMin: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums outline-none focus:border-primary"
                />
              </label>
              <label className="text-[13px]">
                <div className="mb-1 text-muted-foreground">{t("accounts.personas.delay_max")}</div>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={active.scriptConfig.replyDelayMax}
                  onChange={(e) =>
                    patch(active.id, {
                      scriptConfig: {
                        ...active.scriptConfig,
                        replyDelayMax: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums outline-none focus:border-primary"
                />
              </label>
            </div>
          </div>

          {/* Quick replies */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[14.5px] font-bold">{t("accounts.personas.scripts_title")}</div>
                <div className="text-[12.5px] text-muted-foreground">
                  {t("accounts.personas.scripts_count").replace("{count}", String(active.quickReplies.length))}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,.docx,.md,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importScript(f);
                    e.target.value = "";
                  }}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] font-semibold hover:border-primary/50"
                >
                  <Upload className="h-3.5 w-3.5" /> {t("accounts.personas.import_doc")}
                </button>
                <button
                  onClick={() =>
                    patch(active.id, {
                      quickReplies: [
                        ...active.quickReplies,
                        { trigger: `manual_${Date.now()}`, response: "" },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-primary hover:bg-primary/20"
                >
                  <Plus className="h-3.5 w-3.5" /> {t("accounts.personas.add_manual")}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {active.quickReplies.map((qr, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-md border border-border bg-background p-2"
                >
                  <div className="grid h-6 w-6 shrink-0 place-items-center rounded bg-primary/10 text-[11px] font-bold text-primary">
                    {idx + 1}
                  </div>
                  <textarea
                    value={qr.response}
                    onChange={(e) => {
                      const next = [...active.quickReplies];
                      next[idx] = { ...qr, response: e.target.value };
                      patch(active.id, { quickReplies: next });
                    }}
                    rows={1}
                    className="min-h-[32px] flex-1 resize-y rounded border border-transparent bg-transparent px-1.5 py-1 text-[13.5px] outline-none focus:border-primary"
                  />
                  <button
                    onClick={() =>
                      patch(active.id, {
                        quickReplies: active.quickReplies.filter((_, i) => i !== idx),
                      })
                    }
                    className="shrink-0 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {active.quickReplies.length === 0 && (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-[13px] text-muted-foreground">
                  {t("accounts.personas.scripts_empty")}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Tab · Sub-accounts (official /team/members)
// ============================================================

function SubAccountsTab() {
  const toast = useToast();
  const { entitlements, user, refreshUser } = useAppStore();
  const { t } = useI18n();
  const tier = getEffectiveTier(user, entitlements);
  const seats = quotasForMembershipTier(tier);
  const limit = seats.subAccounts;
  const planName = entitlements?.planName ?? t(`plans.${tier}`);

  const [members, setMembers] = useState<TeamMemberDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const used = members.length;
  const atLimit = limit <= 0 || used >= limit;

  const reload = async () => {
    setLoading(true);
    try {
      const list = await api.listTeamMembers();
      setMembers(list);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : t("accounts.subaccounts.load_fail");
      toast.push({ kind: "error", title: t("accounts.subaccounts.load_fail"), desc: msg });
      setMembers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshUser();
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onCreate = async () => {
    if (atLimit) {
      toast.error(
        t("accounts.subaccounts.limit_title"),
        t("accounts.subaccounts.limit_desc")
          .replace("{plan}", planName)
          .replace("{quota}", String(limit)),
      );
      return;
    }
    const em = email.trim();
    if (!em || !password) {
      toast.info(t("accounts.subaccounts.need_fields"));
      return;
    }
    setCreating(true);
    try {
      await api.createTeamMember({
        email: em,
        password,
        name: name.trim() || undefined,
      });
      toast.success(t("accounts.subaccounts.created_title"), t("accounts.subaccounts.created_desc"));
      setEmail("");
      setPassword("");
      setName("");
      await reload();
    } catch (e) {
      const code = e instanceof ApiError ? extractQuotaCode(e.detail) : null;
      const msg = e instanceof ApiError ? e.message : t("accounts.subaccounts.create_fail");
      toast.push({
        kind: "error",
        title:
          code === "sub_account_quota"
            ? t("accounts.subaccounts.limit_title")
            : t("accounts.subaccounts.create_fail"),
        desc: code ? `${msg} (${code})` : msg,
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-eyebrow">
              {t("accounts.subaccounts.title")} · {loading ? "…" : `${used} / ${limit}`}
            </div>
            <div className="mt-0.5 text-[12px] text-muted-foreground">
              {t("accounts.subaccounts.hint").replace("{plan}", planName)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] font-semibold text-muted-foreground hover:bg-background"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("accounts.sync")}
          </button>
        </div>

        {limit <= 0 ? (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 text-[13px] text-warning">
            {t("accounts.subaccounts.tier_zero")}
          </div>
        ) : loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-[13px] text-muted-foreground">
            {t("accounts.subaccounts.empty")}
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {members.map((m, i) => (
              <li key={String(m.id ?? m.email ?? i)} className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{m.name || m.email || "—"}</div>
                  <div className="truncate text-[12px] text-muted-foreground">{m.email}</div>
                </div>
                <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[11px] font-mono text-muted-foreground">
                  {String(m.user_tier ?? m.plan ?? "—")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel space-y-3 p-4">
        <div className="text-eyebrow">{t("accounts.subaccounts.create")}</div>
        <Field label={t("accounts.subaccounts.field_name")}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px]"
            placeholder={t("accounts.subaccounts.ph_name")}
          />
        </Field>
        <Field label={t("accounts.subaccounts.field_email")}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px]"
            placeholder="member@example.com"
          />
        </Field>
        <Field label={t("accounts.subaccounts.field_password")}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px]"
            placeholder="••••••••"
          />
        </Field>
        <button
          type="button"
          disabled={creating || atLimit}
          onClick={() => void onCreate()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-[13px] font-bold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? t("accounts.subaccounts.creating") : t("accounts.subaccounts.create_btn")}
        </button>
        {atLimit && (
          <div className="text-[12px] text-muted-foreground">
            {t("accounts.subaccounts.limit_desc")
              .replace("{plan}", planName)
              .replace("{quota}", String(limit))}
          </div>
        )}
      </div>
    </div>
  );
}


// ============================================================
// Tab 2 · 客户自备代理/指纹（填写台已拆；只留锁定壳）
// ============================================================

function DevicesTab() {
  const { t } = useI18n();
  const locked = !CUSTOMER_ENV_CONFIG_UNLOCKED;

  return (
    <div className="panel flex flex-col items-center justify-center gap-4 p-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-muted">
        <Lock className="h-6 w-6 text-muted-foreground" />
      </div>
      <div>
        <div className="text-[16px] font-bold">{t("accounts.devices.locked_title")}</div>
        <div className="mt-2 max-w-md text-[13px] leading-relaxed text-muted-foreground">
          {locked ? CUSTOMER_ENV_CONFIG_LOCK_DETAIL : t("accounts.devices.locked_body")}
        </div>
        <ul className="mx-auto mt-3 max-w-md list-disc space-y-1 pl-5 text-left text-[12.5px] text-muted-foreground">
          <li>不卖住宅线路，不做指纹路由中继，不代持聊天软件密码。</li>
          <li>旧「指纹沙盒 / 静态代理绑定」填写台已拆除；开闸后再接合规自备表单。</li>
          <li>登录侧「设备环境变化 → 二次验证」是账号安全，不是本页商品。</li>
        </ul>
      </div>
      <Link
        to="/terms"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-[13px] font-bold hover:border-primary/50"
      >
        {t("accounts.devices.locked_terms_link")}
      </Link>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[13px]">
      <div className="mb-1 text-muted-foreground">{label}</div>
      {children}
    </label>
  );
}

// ============================================================
// Tab 3 · Number pool with Contact embed
// ============================================================

function NumbersTab() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[12.5px] text-muted-foreground">
        {t("accounts.numbers.banner_prefix")}{" "}
        <a href="/contact" className="font-semibold text-primary underline">
          /contact
        </a>
        {t("accounts.numbers.banner_suffix")}
      </div>
      <ContactArchivePanel mode="full" />
    </div>
  );
}

// ============================================================
// Tab 4 · Slow-add scheduler
// ============================================================

function SchedulerTab() {
  const toast = useToast();
  const { t } = useI18n();
  const [cfg, setCfg] = useState<AddTaskConfig>(() => loadSchedulerConfig());
  const [numbers, setNumbers] = useState<NumberRecord[]>(() => loadNumbers());
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<SchedulerLog[]>(() => loadSchedulerLog());
  const [addedToday, setAddedToday] = useState(0);
  const schedulerRef = useRef<SlowAddScheduler | null>(null);

  useEffect(() => {
    saveSchedulerConfig(cfg);
  }, [cfg]);

  const pending = useMemo(
    () => numbers.filter((n) => n.status === "未添加").map((n) => n.phoneNumber),
    [numbers],
  );

  const start = () => {
    if (running || !pending.length) {
      toast.push({ kind: "info", title: t("accounts.scheduler.no_numbers_title"), desc: t("accounts.scheduler.no_numbers_desc") });
      return;
    }
    const s = new SlowAddScheduler(cfg);
    schedulerRef.current = s;
    setRunning(true);
    s.start(
      pending,
      async (phone) => {
        // Simulated add: 80% → 已加未通过, 20% → 无用
        await new Promise((r) => setTimeout(r, 300));
        const ok = Math.random() > 0.2;
        setNumbers((prev) => {
          const next = updateNumberStatus(prev, phone, ok ? "已加未通过" : "无用");
          saveNumbers(next);
          return next;
        });
        return ok;
      },
      () => {
        setAddedToday(s.addedToday);
        setLogs(loadSchedulerLog());
        if (!s.isRunning()) setRunning(false);
      },
    );
  };

  const stop = () => {
    schedulerRef.current?.stop();
    setRunning(false);
    toast.push({ kind: "info", title: t("accounts.scheduler.paused_title") });
  };

  useEffect(() => () => schedulerRef.current?.stop(), []);

  return (
    <div className="flex flex-col gap-4">
      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[14.5px] font-bold">{t("accounts.scheduler.title")}</div>
            <div className="mt-0.5 text-[12.5px] text-muted-foreground">
              {t("accounts.scheduler.desc")}
            </div>
          </div>
          <div className="flex gap-2">
            {running ? (
              <button
                onClick={stop}
                className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-[13px] font-bold text-primary-foreground hover:bg-destructive"
              >
                <Pause className="h-3.5 w-3.5" /> {t("accounts.scheduler.pause_btn")}
              </button>
            ) : (
              <button
                onClick={start}
                className="inline-flex items-center gap-1.5 rounded-md bg-success px-3 py-1.5 text-[13px] font-bold text-primary-foreground hover:bg-success"
              >
                <Play className="h-3.5 w-3.5" /> {t("accounts.scheduler.start_btn")}
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-5">
          <Field label={t("accounts.scheduler.daily_limit")}>
            <input
              type="number"
              value={cfg.dailyLimit}
              onChange={(e) => setCfg({ ...cfg, dailyLimit: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums"
            />
          </Field>
          <Field label={t("accounts.scheduler.batch_size")}>
            <input
              type="number"
              value={cfg.batchSize}
              onChange={(e) => setCfg({ ...cfg, batchSize: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums"
            />
          </Field>
          <Field label={t("accounts.scheduler.min_interval")}>
            <input
              type="number"
              value={cfg.minIntervalSeconds}
              onChange={(e) => setCfg({ ...cfg, minIntervalSeconds: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums"
            />
          </Field>
          <Field label={t("accounts.scheduler.max_interval")}>
            <input
              type="number"
              value={cfg.maxIntervalSeconds}
              onChange={(e) => setCfg({ ...cfg, maxIntervalSeconds: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums"
            />
          </Field>
          <Field label={t("accounts.scheduler.batch_rest")}>
            <input
              type="number"
              value={cfg.batchRestMinutes}
              onChange={(e) => setCfg({ ...cfg, batchRestMinutes: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 tabular-nums"
            />
          </Field>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-3 text-[13px]">
          <div className="rounded-md border border-border bg-surface p-2">
            <div className="text-eyebrow">{t("accounts.scheduler.pending_count")}</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-primary">{pending.length}</div>
          </div>
          <div className="rounded-md border border-border bg-surface p-2">
            <div className="text-eyebrow">{t("accounts.scheduler.added_today")}</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums">{addedToday}</div>
          </div>
          <div className="rounded-md border border-border bg-surface p-2">
            <div className="text-eyebrow">{t("accounts.scheduler.status")}</div>
            <div
              className={cn(
                "mt-0.5 text-lg font-bold",
                running ? "text-success dark:text-success" : "text-muted-foreground",
              )}
            >
              {running ? t("accounts.scheduler.running") : t("accounts.scheduler.idle")}
            </div>
          </div>
        </div>
      </div>

      <div className="panel p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[14.5px] font-bold">{t("accounts.scheduler.log_title")}</div>
          <button
            onClick={() => {
              localStorage.removeItem("shuo.ops.sched.log.v1");
              setLogs([]);
            }}
            className="text-[12px] text-muted-foreground hover:text-foreground"
          >
            {t("accounts.scheduler.clear_log")}
          </button>
        </div>
        <div className="max-h-[320px] overflow-y-auto">
          {logs.length === 0 && (
            <div className="py-6 text-center text-[13px] text-muted-foreground">{t("accounts.scheduler.log_empty")}</div>
          )}
          {logs.map((l, i) => (
            <div
              key={i}
              className="flex items-center gap-2 border-t border-border py-1.5 text-[13px] first:border-t-0"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  l.ok ? "bg-success" : "bg-destructive",
                )}
              />
              <span className="font-mono text-muted-foreground">
                {new Date(l.at).toLocaleTimeString()}
              </span>
              <span className="font-mono">{l.phone}</span>
              <span className="ml-auto text-muted-foreground">{l.action}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
