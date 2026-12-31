import { createFileRoute } from "@tanstack/react-router";
import { CloudOff, Check } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageFrame } from "@/components/workbench-layout";
import { useI18n } from "@/lib/i18n";
import { CLOUD_TRANSLATION_HISTORY_LOCK_DETAIL, CLOUD_TRANSLATION_HISTORY_UNLOCKED } from "@/lib/feature-gates";
import { workbenchUrl } from "@/lib/site-config";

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
 * 云端翻译历史仓 UI（登录 / 云列表 / 筛选）已拆。
 * 关闸只显示口径壳；开闸须 SHUO 授权后再接真云仓，不恢复旧演示登录台。
 */
function HistoryPage() {
  const { t } = useI18n();
  const locked = !CLOUD_TRANSLATION_HISTORY_UNLOCKED;

  return (
    <AppShell title={t("history.title")} subtitle={t("history.subtitle")} requireAuth={false}>
      <PageFrame width="wide">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          <div className="panel flex items-start gap-3 border-border bg-surface p-6">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold">
                {locked ? t("history.policy_off.title") : t("history.title")}
              </h2>
              <p className="text-[13.5px] text-muted-foreground">
                {locked ? CLOUD_TRANSLATION_HISTORY_LOCK_DETAIL : t("history.policy_off.body")}
              </p>
              <ul className="mt-2 space-y-1.5 text-[12.5px] text-muted-foreground">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 text-primary" />
                  {t("history.policy_off.b1")}
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 text-primary" />
                  {t("history.policy_off.b2")}
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 text-primary" />
                  {t("history.policy_off.b3")}
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 text-primary" />
                  云端登录台与云列表 UI 已拆除；不当聊天/译文云仓。
                </li>
              </ul>
            </div>
          </div>
        </div>
      </PageFrame>
    </AppShell>
  );
}
