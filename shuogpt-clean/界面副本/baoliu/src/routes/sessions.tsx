import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { ArrowRight, Info } from "lucide-react";

export const Route = createFileRoute("/sessions")({
  head: () => ({
    meta: [
      { title: "Translate channel · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "SHUOGPT has migrated to the unified /translate production endpoint; this page only keeps a navigation entry.",
      },
    ],
  }),
  component: SessionsPage,
});

function SessionsPage() {
  const { t } = useI18n();
  return (
    <AppShell title={t("sessions.title")}>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="panel space-y-4 p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-2">
              <Info className="h-4 w-4 text-primary" />
            </span>
            <div className="min-w-0 space-y-2">
              <h1 className="text-lg font-semibold">{t("sessions.merged_title")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("sessions.merged_body_pre")} <code className="rounded bg-surface-2 px-1 py-0.5">/api/sessions</code> Profile
                {t("sessions.merged_body_mid")} <code className="rounded bg-surface-2 px-1 py-0.5">/translate</code>
                {t("sessions.merged_body_post")}
              </p>
              <Link
                to="/translate"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-soft hover:brightness-110"
              >
                {t("sessions.go_translate")} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
