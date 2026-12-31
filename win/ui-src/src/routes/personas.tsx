import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PageFrame } from "@/components/workbench-layout";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { getEffectiveTier } from "@/lib/account-contract";
import { quotasForMembershipTier } from "@/lib/membership-quotas";
import { api, ApiError, extractQuotaCode, type PersonaDto } from "@/lib/api-client";
import { apiPersonas, type Persona } from "@/lib/mock-api";
import {
  UserSquare2,
  MonitorSmartphone,
  Plus,
  X,
  Check,
  Lock,
  Pencil,
  Trash2,
  MessageSquareQuote,
  Sparkles,
  Save,
  Copy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/toast";
import { workbenchUrl } from "@/lib/site-config";

export const Route = createFileRoute("/personas")({
    component: PersonasPage,
  head: () => ({
    meta: [
      { title: "Personas · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Create and manage reusable personas with system prompts and quick replies bound to windows." },
      { property: "og:title", content: "Personas · SHUOGPT" },
      { property: "og:description", content: "Create and manage reusable personas with system prompts and quick replies bound to windows." },
      { property: "og:url", content: workbenchUrl("/personas") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/personas") }],
  }),
});

/**
 * A "window" is one running SHUOGPT instance bound to a connected platform.
 * Personas can be assigned to windows so messages in that window automatically
 * inherit the persona's tone, glossary, system instruction and quick replies.
 */
interface WindowSlot {
  id: string;
  platform: "whatsapp" | "telegram" | "discord" | "line" | "wechat" | "signal" | "messenger" | "web";
  label: string;
  online: boolean;
}

const ALL_WINDOWS: WindowSlot[] = [
  { id: "w1", platform: "whatsapp", label: "WhatsApp · Sales EU", online: true },
  { id: "w2", platform: "whatsapp", label: "WhatsApp · Support APAC", online: true },
  { id: "w3", platform: "telegram", label: "Telegram · Ops", online: true },
  { id: "w3b", platform: "discord", label: "Discord · Community", online: true },
  { id: "w4", platform: "line", label: "LINE · JP Partners", online: false },
  { id: "w5", platform: "wechat", label: "WeChat · CN Team", online: true },
  { id: "w6", platform: "signal", label: "Signal · Legal", online: false },
  { id: "w7", platform: "messenger", label: "Messenger · Growth", online: true },
  { id: "w8", platform: "web", label: "Web Console", online: true },
];

const PLATFORM_TONE: Record<WindowSlot["platform"], string> = {
  whatsapp: "from-primary/30 to-accent/30",
  telegram: "from-primary/30 to-accent/30",
  discord: "from-indigo-500/40 to-primary/30",
  line: "from-primary/30 to-accent/30",
  wechat: "from-primary/30 to-accent/30",
  signal: "from-primary/30 to-accent/30",
  messenger: "from-primary/30 to-accent/30",
  web: "from-foreground/50 to-foreground/30",
};

const BIND_KEY = "mgpt.persona.windows.v1";
const EXT_KEY = "mgpt.persona.ext.v1"; // instructions + quick replies for built-ins & custom

interface PersonaExt {
  instructions: string;
  quickReplies: string[];
}

interface CustomPersona extends Persona {
  custom: true;
}

function load<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
function save<T>(key: string, val: T) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

/** 系统内置人设：可直接选用；名称/简介/指令/话术均不可改。自定义人设全可改。 */
const BUILTIN_IDS = new Set(["neutral", "diplomat", "sales", "support", "engineer", "flirty"]);

/** How many quick replies each built-in persona ships. */
const BUILTIN_QUICK_COUNT: Record<string, number> = {
  neutral: 0,
  diplomat: 2,
  sales: 2,
  support: 2,
  engineer: 2,
  flirty: 2,
};

/** Resolve a built-in persona's localized system instruction + quick replies
 *  from the active dictionary. Built-ins are read-only (no local override). */
function builtinExt(id: string, t: (k: string, f?: string) => string): PersonaExt {
  if (!BUILTIN_IDS.has(id)) return { instructions: "", quickReplies: [] };
  const n = BUILTIN_QUICK_COUNT[id] ?? 0;
  const quickReplies: string[] = [];
  for (let i = 1; i <= n; i++) quickReplies.push(t(`persona.${id}.quick.${i}`));
  return {
    instructions: t(`persona.${id}.instructions`),
    quickReplies,
  };
}

function PersonasPage() {
  const { t } = useI18n();
  const { entitlements, user, refreshUser } = useAppStore();

  const [builtins, setBuiltins] = useState<Persona[] | null>(null);
  const [customs, setCustoms] = useState<CustomPersona[]>([]);
  // `ext` only stores user overrides; built-in defaults come from i18n at
  // render time so they follow the active UI locale.
  const [ext, setExt] = useState<Record<string, PersonaExt>>(() => load<Record<string, PersonaExt>>(EXT_KEY, {}));
  const [bindings, setBindings] = useState<Record<string, string[]>>(() => load<Record<string, string[]>>(BIND_KEY, {}));

  const [bindingEditId, setBindingEditId] = useState<string | null>(null);
  const [editorId, setEditorId] = useState<string | null>(null); // persona id being edited, or "__new__"
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    apiPersonas().then((p) => !cancelled && setBuiltins(p));
    return () => { cancelled = true; };
  }, []);

  const refreshCustoms = useCallback(async () => {
    try {
      const rows = await api.listPersonas();
      setCustoms(rows.map((p: PersonaDto) => ({
        id: String(p.id),
        name: p.name,
        description: p.description,
        custom: true,
      })));
      if (typeof localStorage !== "undefined") {
        try { localStorage.removeItem("mgpt.persona.custom.v1"); } catch {}
      }
    } catch {
      setCustoms(load<CustomPersona[]>("mgpt.persona.custom.v1", []));
    }
  }, []);

  useEffect(() => {
    void refreshCustoms();
    const onFocus = () => void refreshCustoms();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshCustoms]);

  // 进入人设页同步一次会员即可。refreshUser 随 user 换引用，不能进 deps，否则会循环刷新。
  useEffect(() => {
    void refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => save(BIND_KEY, bindings), [bindings]);
  useEffect(() => {
    save(EXT_KEY, ext);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("persona-updated"));
  }, [ext]);
  useEffect(() => {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("persona-updated"));
  }, [customs]);

  useEffect(() => {
    if (!builtins || Object.keys(bindings).length) return;
    setBindings({ diplomat: ["w1"], sales: ["w2", "w7"], support: ["w3"], engineer: ["w8"] });
  }, [builtins]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seat table is authoritative (free 1 · starter 3 · pro 5 · elite 8) — same as API hard limit.
  const tier = getEffectiveTier(user, entitlements);
  const seats = quotasForMembershipTier(tier);
  const personaLimit = seats.personas;
  const windowLimit = seats.instances;

  const personas: (Persona & { custom?: boolean })[] = [...(builtins ?? []), ...customs];
  const boundCount = personas.filter((p) => (bindings[p.id]?.length ?? 0) > 0 || p.id === "neutral").length;
  const customCount = customs.length;
  /** 自定义人设不得超过档位上限（与套餐卡 / membership-quotas / 现网硬限一致） */
  const atPersonaLimit = customCount >= personaLimit;
  const canAddCustom = !atPersonaLimit;

  const toggleBind = (personaId: string, windowId: string) => {
    setBindings((prev) => {
      const cur = prev[personaId] ?? [];
      const has = cur.includes(windowId);
      const next = has ? cur.filter((w) => w !== windowId) : [...cur, windowId];
      return { ...prev, [personaId]: next.slice(0, windowLimit) };
    });
  };

  const openNew = () => {
    if (!canAddCustom) {
      toast.push({ kind: "info", title: t("personas.toast_limit_title"), desc: t("personas.toast_limit_desc").replace("{{limit}}", String(personaLimit)) });
      return;
    }
    setEditorId("__new__");
  };

  const deleteCustom = (id: string) => {
    void (async () => {
      try {
        await api.deletePersona(id);
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 404) {
          const code = err instanceof ApiError ? extractQuotaCode(err.detail) : null;
          const msg = err instanceof ApiError ? err.message : t("personas.toast_deleted_desc");
          toast.push({
            kind: "error",
            title: t("personas.toast_deleted"),
            desc: code ? `${msg} (${code})` : msg,
          });
          return;
        }
      }
      setCustoms((prev) => prev.filter((p) => p.id !== id));
      setBindings((prev) => { const n = { ...prev }; delete n[id]; return n; });
      setExt((prev) => { const n = { ...prev }; delete n[id]; return n; });
      await refreshCustoms();
      toast.success(t("personas.toast_deleted"), t("personas.toast_deleted_desc"));
    })();
  };

  const savePersona = (draft: { id: string; name: string; description: string; instructions: string; quickReplies: string[]; isNew: boolean }) => {
    if (draft.isNew) {
      if (customs.length >= personaLimit) {
        toast.push({ kind: "info", title: t("personas.toast_limit_title"), desc: t("personas.toast_limit_desc").replace("{{limit}}", String(personaLimit)) });
        setEditorId(null);
        return;
      }
      void (async () => {
        try {
          const created = await api.createPersona({ name: draft.name, description: draft.description });
          const id = String(created.id);
          setCustoms((prev) => {
            if (prev.length >= personaLimit) return prev;
            return [...prev.filter((p) => p.id !== id), { id, name: created.name, description: created.description, custom: true }];
          });
          setExt((prev) => ({ ...prev, [id]: { instructions: draft.instructions, quickReplies: draft.quickReplies } }));
          await refreshCustoms();
          toast.success(t("personas.toast_created"), t("personas.toast_created_desc").replace("{{name}}", draft.name));
        } catch (err) {
          const code = err instanceof ApiError ? extractQuotaCode(err.detail) : null;
          const msg = err instanceof ApiError ? err.message : t("personas.toast_limit_desc").replace("{{limit}}", String(personaLimit));
          toast.push({
            kind: "error",
            title: code === "persona_quota" ? t("personas.toast_limit_title") : t("personas.toast_created"),
            desc: code ? `${msg} (${code})` : msg,
          });
        } finally {
          setEditorId(null);
        }
      })();
    } else if (BUILTIN_IDS.has(draft.id)) {
      // 内置只读，不写 override
      setEditorId(null);
      return;
    } else {
      void (async () => {
        try {
          const updated = await api.updatePersona(draft.id, {
            name: draft.name,
            description: draft.description,
          });
          const id = String(updated.id ?? draft.id);
          setCustoms((prev) =>
            prev.map((c) =>
              c.id === draft.id
                ? {
                    ...c,
                    id,
                    name: updated.name ?? draft.name,
                    description: updated.description ?? draft.description,
                  }
                : c,
            ),
          );
          setExt((prev) => ({
            ...prev,
            [id]: { instructions: draft.instructions, quickReplies: draft.quickReplies },
          }));
          if (id !== draft.id) {
            setExt((prev) => {
              const n = { ...prev };
              delete n[draft.id];
              return n;
            });
            setBindings((prev) => {
              if (!(draft.id in prev)) return prev;
              const n = { ...prev, [id]: prev[draft.id] ?? [] };
              delete n[draft.id];
              return n;
            });
          }
          await refreshCustoms();
          toast.success(t("personas.toast_saved"), t("personas.toast_saved_desc").replace("{{name}}", draft.name));
        } catch (err) {
          const code = err instanceof ApiError ? extractQuotaCode(err.detail) : null;
          const msg = err instanceof ApiError ? err.message : t("personas.toast_saved");
          toast.push({
            kind: "error",
            title: t("personas.toast_saved"),
            desc: code ? `${msg} (${code})` : msg,
          });
        } finally {
          setEditorId(null);
        }
      })();
    }
  };

  return (
    <AppShell title={t("personas.title")} subtitle={t("personas.subtitle")}>
      <PageFrame width="wide">
        {/* Quota strip */}
        <div className="panel mb-6 flex flex-wrap items-center gap-4 p-4 text-[12.5px]">
          <div className="flex items-center gap-2">
            <UserSquare2 className="h-4 w-4 text-primary" />
            <span className="text-muted-foreground">{t("personas.plan")}</span>
            <span className="font-bold uppercase tracking-wider text-primary">{tier}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div>
            <span className="text-muted-foreground">{t("personas.quota")}</span>
            <span className="font-semibold">{customCount}</span>
            <span className="text-muted-foreground"> / {personaLimit}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div>
            <span className="text-muted-foreground">{t("personas.bound_count")}</span>
            <span className="font-semibold">{boundCount}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div>
            <span className="text-muted-foreground">{t("personas.window_limit")}</span>
            <span className="font-semibold">{windowLimit}</span>
          </div>
          <button
            onClick={openNew}
            disabled={atPersonaLimit}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("personas.new")}
          </button>
        </div>

        {/* Persona grid */}
        <div className="grid gap-4 lg:grid-cols-2">
          {builtins === null &&
            [...Array(4)].map((_, i) => (
              <div key={i} className="panel h-56 animate-pulse p-5">
                <div className="h-4 w-32 rounded bg-muted" />
                <div className="mt-3 h-3 w-56 rounded bg-muted" />
                <div className="mt-6 h-16 rounded bg-muted" />
              </div>
            ))}

          {personas.map((p, idx) => {
            const bound = bindings[p.id] ?? [];
            const isCustom = !!(p as CustomPersona).custom;
            const locked = !isCustom && idx >= personaLimit && !bound.length;
            const isBindingEdit = bindingEditId === p.id;
            const builtin = builtinExt(p.id, t);
            const override = ext[p.id];
            const pExt: PersonaExt = {
              instructions: override?.instructions ?? builtin.instructions,
              quickReplies: override?.quickReplies ?? builtin.quickReplies,
            };
            const displayName = BUILTIN_IDS.has(p.id) ? t(`persona.${p.id}.name`) : p.name;
            const displayDesc = BUILTIN_IDS.has(p.id) ? t(`persona.${p.id}.description`) : p.description;

            return (
              <div key={p.id} className={cn("panel flex flex-col gap-4 p-5", locked && "opacity-60")}>
                <div className="flex items-start gap-3">
                  <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-primary", isCustom ? "bg-primary/25" : "bg-primary/15")}>
                    <UserSquare2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="truncate text-[15px] font-bold">{displayName}</div>
                      {isCustom && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-primary">
                          <Sparkles className="h-3 w-3" /> {t("personas.badge_custom")}
                        </span>
                      )}
                      {locked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                          <Lock className="h-3 w-3" /> {t("personas.badge_locked")}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-muted-foreground">{displayDesc}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setEditorId(p.id)}
                      disabled={locked}
                      title={BUILTIN_IDS.has(p.id) ? t("personas.view_instructions") : t("personas.edit_instructions")}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/50 hover:text-primary disabled:opacity-50"
                    >
                      <Pencil className="h-3 w-3" /> {BUILTIN_IDS.has(p.id) ? t("personas.btn_view") : t("personas.btn_edit")}
                    </button>
                    {isCustom && (
                      <button
                        onClick={() => deleteCustom(p.id)}
                        title={t("personas.btn_delete_title")}
                        className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-background px-2 py-1 text-[11.5px] font-semibold text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Instruction preview */}
                <div className="rounded-lg border border-border bg-surface p-3">
                  <div className="text-eyebrow mb-1.5 flex items-center gap-1.5">
                    <MessageSquareQuote className="h-3.5 w-3.5" />
                    {t("personas.section_instructions")}
                  </div>
                  <div className="line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
                    {pExt.instructions || <span className="italic">{t("personas.no_instructions")}</span>}
                  </div>
                  {pExt.quickReplies.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {pExt.quickReplies.map((q, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigator.clipboard.writeText(q);
                            toast.success(t("personas.reply_copied"), q.slice(0, 30) + (q.length > 30 ? "..." : ""));
                          }}
                          title={t("personas.copy_reply")}
                          className="inline-flex items-center gap-1 max-w-[300px] truncate rounded-lg border border-border/80 bg-background/80 px-2.5 py-1 text-[11.5px] text-foreground hover:border-primary/50 hover:bg-primary/10 transition-colors"
                        >
                          <Copy className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="truncate">{q}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bound windows */}
                <div className="rounded-lg border border-border bg-surface p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-eyebrow flex items-center gap-1.5">
                      <MonitorSmartphone className="h-3.5 w-3.5" />
                      {t("personas.section_bindings")}
                    </div>
                    <button
                      disabled={locked}
                      onClick={() => setBindingEditId(isBindingEdit ? null : p.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/50 hover:text-primary disabled:opacity-50"
                    >
                      {isBindingEdit ? <><X className="h-3 w-3" />{t("personas.btn_collapse")}</> : <><Plus className="h-3 w-3" />{t("personas.btn_manage")}</>}
                    </button>
                  </div>

                  {bound.length === 0 ? (
                    <div className="mt-2 text-[12px] text-muted-foreground">
                      {t("personas.no_bindings").replace("{{neutral}}", t("persona.neutral.name"))}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {bound.map((wid) => {
                        const w = ALL_WINDOWS.find((x) => x.id === wid);
                        if (!w) return null;
                        return (
                          <span key={wid} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[11.5px] font-semibold">
                            <span className={cn("h-2 w-2 rounded-full bg-gradient-to-br", PLATFORM_TONE[w.platform])} />
                            {w.label}
                            <span className={cn("h-1.5 w-1.5 rounded-full", w.online ? "bg-success" : "bg-muted-foreground/40")} />
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {isBindingEdit && (
                    <div className="mt-3 border-t border-border pt-3">
                      <div className="mb-2 flex items-center justify-between text-[11.5px]">
                        <span className="text-muted-foreground">
                          {t("personas.bindings_limit").replace("{{limit}}", String(windowLimit))}
                        </span>
                        <span className="text-muted-foreground">
                          {t("personas.bindings_selected").replace("{{count}}", String(bound.length))}
                        </span>
                      </div>
                      <div className="mb-2 text-[10.5px] text-muted-foreground/80">
                        {t("personas.bindings_info")}
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {ALL_WINDOWS.map((w) => {
                          const checked = bound.includes(w.id);
                          const atLimit = !checked && bound.length >= windowLimit;
                          return (
                            <button
                              key={w.id}
                              disabled={atLimit}
                              onClick={() => toggleBind(p.id, w.id)}
                              className={cn(
                                "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12px] transition-colors",
                                checked ? "border-primary/50 bg-primary/10 text-primary" : "border-border bg-background hover:border-border-strong",
                                atLimit && "opacity-40",
                              )}
                            >
                              <span className={cn("h-2.5 w-2.5 rounded-full bg-gradient-to-br", PLATFORM_TONE[w.platform])} />
                              <span className="min-w-0 flex-1 truncate font-semibold">{w.label}</span>
                              {checked && <Check className="h-3.5 w-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="panel mt-6 p-5 text-[12.5px] text-muted-foreground">
          <span className="font-semibold text-foreground">{t("personas.how_it_works")}</span>
          {t("personas.how_it_works_desc")}
        </div>

      {editorId && (
        <PersonaEditor
          persona={
            editorId === "__new__"
              ? { id: "__new__", name: "", description: "", instructions: "", quickReplies: [], isNew: true, isCustom: true }
              : (() => {
                  const p = personas.find((x) => x.id === editorId)!;
                  const isBuiltin = BUILTIN_IDS.has(p.id);
                  const builtin = builtinExt(p.id, t);
                  // 内置：始终用 i18n，忽略本地 override
                  const instructions = isBuiltin ? builtin.instructions : (ext[p.id]?.instructions ?? "");
                  const quickReplies = isBuiltin ? builtin.quickReplies : (ext[p.id]?.quickReplies ?? []);
                  const name = isBuiltin ? t(`persona.${p.id}.name`) : p.name;
                  const description = isBuiltin ? t(`persona.${p.id}.description`) : p.description;
                  return { id: p.id, name, description, instructions, quickReplies, isNew: false, isCustom: !!(p as CustomPersona).custom };
                })()
          }
          onClose={() => setEditorId(null)}
          onSave={savePersona}
        />
      )}
      </PageFrame>
    </AppShell>
  );
}

function PersonaEditor({
  persona,
  onClose,
  onSave,
}: {
  persona: { id: string; name: string; description: string; instructions: string; quickReplies: string[]; isNew: boolean; isCustom: boolean };
  onClose: () => void;
  onSave: (draft: { id: string; name: string; description: string; instructions: string; quickReplies: string[]; isNew: boolean }) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(persona.name);
  const [description, setDescription] = useState(persona.description);
  const [instructions, setInstructions] = useState(persona.instructions);
  const [replies, setReplies] = useState<string[]>(persona.quickReplies.length ? persona.quickReplies : [""]);
  const toast = useToast();

  /** 内置：整卡只读；新建可全改，已有自定义只改指令/话术。 */
  const editable = persona.isNew || persona.isCustom;
  const canEditMetadata = persona.isNew;

  const submit = () => {
    if (!editable) {
      onClose();
      return;
    }
    if (!name.trim()) {
      toast.push({ kind: "info", title: t("personas.editor_error_name") });
      return;
    }
    if (!instructions.trim()) {
      toast.push({
        kind: "info",
        title: t("personas.editor_error_instructions_title"),
        desc: t("personas.editor_error_instructions_desc"),
      });
      return;
    }
    onSave({
      id: persona.id,
      name: name.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
      quickReplies: replies.map((r) => r.trim()).filter(Boolean),
      isNew: persona.isNew,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <div className="text-[15px] font-bold">
              {persona.isNew
                ? t("personas.editor_new")
                : editable
                  ? t("personas.editor_edit").replace("{{name}}", persona.name)
                  : t("personas.editor_view").replace("{{name}}", persona.name)}
            </div>
            <div className="mt-0.5 text-[12px] text-muted-foreground">
              {persona.isNew
                ? t("personas.editor_new_desc")
                : persona.isCustom
                  ? t("personas.editor_custom_desc")
                  : t("personas.editor_builtin_desc")}
            </div>
          </div>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div>
            <label className="text-eyebrow mb-1.5 block">{t("personas.editor_name")}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEditMetadata}
              placeholder={t("personas.editor_name_placeholder")}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary disabled:opacity-60"
            />
          </div>
          <div>
            <label className="text-eyebrow mb-1.5 block">{t("personas.editor_description")}</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canEditMetadata}
              placeholder={t("personas.editor_description_placeholder")}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary disabled:opacity-60"
            />
          </div>
          <div>
            <label className="text-eyebrow mb-1.5 block">{t("personas.editor_instructions_label")}</label>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={!editable}
              rows={5}
              placeholder={t("personas.editor_instructions_placeholder")}
              className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[12.5px] leading-relaxed outline-none focus:border-primary disabled:opacity-60"
            />
            <div className="mt-1 text-[11.5px] text-muted-foreground">
              {editable
                ? t("personas.editor_instructions_tip")
                : t("personas.editor_instructions_tip_readonly")}
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-eyebrow">{t("personas.editor_replies_label")}</label>
              {editable && (
                <button
                  type="button"
                  onClick={() => setReplies((r) => [...r, ""])}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11.5px] font-bold text-primary hover:bg-primary/20 transition-colors"
                >
                  <Plus className="h-3 w-3" /> {t("personas.editor_replies_add")}
                </button>
              )}
            </div>
            <div className="space-y-2">
              {replies.length === 0 && !editable ? (
                <div className="rounded-md border border-dashed border-border px-3 py-2 text-[12px] text-muted-foreground">
                  {t("personas.editor_replies_empty")}
                </div>
              ) : (
                replies.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-lg border border-border/80 bg-background/50 p-2">
                    <span className="mt-1.5 w-6 shrink-0 text-center font-mono text-[11px] font-bold text-muted-foreground">#{i + 1}</span>
                    <textarea
                      value={r}
                      disabled={!editable}
                      rows={r.length > 60 || r.includes("\n") ? 3 : 1}
                      onChange={(e) => setReplies((prev) => prev.map((x, idx) => (idx === i ? e.target.value : x)))}
                      placeholder={t("personas.editor_replies_placeholder")}
                      className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-[12.5px] leading-relaxed outline-none focus:border-primary disabled:opacity-60"
                    />
                    {editable && (
                      <button
                        type="button"
                        onClick={() => setReplies((prev) => prev.filter((_, idx) => idx !== i))}
                        className="mt-1 rounded-md border border-border bg-background p-1.5 text-muted-foreground hover:border-destructive/50 hover:text-destructive"
                        title={t("personas.editor_reply_delete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            {editable && (
              <div className="mt-1.5 text-[11.5px] text-muted-foreground">
                {t("personas.editor_replies_tip")}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border p-4">
          <button onClick={onClose} className="rounded-md border border-border bg-background px-4 py-2 text-[12.5px] font-semibold hover:border-border-strong">
            {editable ? t("personas.editor_btn_cancel") : t("personas.editor_btn_close")}
          </button>
          {editable && (
            <button onClick={submit} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90">
              <Save className="h-3.5 w-3.5" />
              {t("personas.editor_btn_save")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
