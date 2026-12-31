import { createFileRoute } from "@tanstack/react-router";
import { CloudOff, Trash2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PageFrame } from "@/components/workbench-layout";
import { useI18n } from "@/lib/i18n";
import { CLOUD_TRANSLATION_HISTORY_UNLOCKED } from "@/lib/feature-gates";
import { workbenchUrl } from "@/lib/site-config";
import { deleteTranslation, listTranslations, type TranslationRow } from "@/lib/history-store";

export const Route = createFileRoute("/history")({
  component: HistoryPage,
  head: () => ({
    meta: [
      { title: "Translation History · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Translation history stays local by default; cloud warehouse UI is locked and removed.",
      },
      { property: "og:title", content: "Translation History · SHUOGPT" },
      { property: "og:description", content: "Local keep by policy — not a chat/translation cloud warehouse." },
      { property: "og:url", content: workbenchUrl("/history") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/history") }],
  }),
});

/**
 * 历史记录：本机优先。
 * - 云仓闸关（默认）：显示本机真实译过的每一条（搜索 + 删除），不进云。
 * - 云仓闸开：才接 Supabase 云列表（本页仍只显示本机列表，云列表入口不恢复）。
 */
function HistoryPage() {
  const { t } = useI18n();
  const locked = !CLOUD_TRANSLATION_HISTORY_UNLOCKED;
  const [rows, setRows] = useState<TranslationRow[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = (term = search) => {
    setBusy(true);
    listTranslations({ search: term })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    reload("");
  }, []);

  const 删除 = async (id: string) => {
    await deleteTranslation(id);
    reload();
  };

  return (
    <AppShell title={t("history.title")} subtitle={t("history.subtitle")} requireAuth={false}>
      <PageFrame width="wide">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <div className="panel flex items-start gap-3 border-border bg-surface p-5">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="space-y-1">
              <h2 className="text-base font-bold">
                {locked ? t("history.title") + "（本机保存）" : t("history.title")}
              </h2>
              <p className="text-[13px] text-muted-foreground">
                每一条都在这台电脑上真实保存：翻译页译成一条，这里就多一条。不传云端，也不伪造示例。
              </p>
            </div>
          </div>

          <div className="panel border-border bg-surface p-5">
            <div className="mb-3 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    reload(e.target.value);
                  }}
                  placeholder="搜索原文或译文"
                  className="h-9 w-full rounded-md border border-input bg-surface pl-9 pr-3 text-[13px] outline-none focus:border-ring"
                />
              </div>
              <span className="text-[12px] text-muted-foreground">{rows.length} 条</span>
            </div>

            {busy && rows.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted-foreground">读取中…</p>
            ) : rows.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted-foreground">
                还没有历史。去「翻译」页真的译一句，这里就会出现。
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <li key={row.id} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[13px]">{row.source_text}</p>
                      <p className="text-[13px] text-primary">{row.translated_text}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {row.source_lang || "自动"} → {row.target_lang}
                        {row.tone ? ` · ${row.tone}` : ""}
                        <span className="ml-2">
                          {new Date(row.created_at).toLocaleString()}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void 删除(row.id)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="删除这条"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </PageFrame>
    </AppShell>
  );
}
