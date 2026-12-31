import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { workbenchUrl } from "@/lib/site-config";

export const Route = createFileRoute("/terms")({
  component: TermsPage,
  head: () => ({
    meta: [
      { title: "Beta Notice Draft · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Informal draft notice for beta testing only — not a lawyer-drafted document.",
      },
      { property: "og:title", content: "Beta Notice Draft · SHUOGPT" },
      { property: "og:url", content: workbenchUrl("/terms") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/terms") }],
  }),
});

function TermsPage() {
  const { t } = useI18n();
  return (
    <AppShell title={t("terms.page_title")} subtitle={t("terms.page_subtitle")} requireAuth={false}>
      <div className="mx-auto max-w-2xl space-y-5 px-4 py-8 text-sm leading-relaxed">
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-950 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1 text-[13px]">
            <div className="font-bold">{t("terms.notice_title")}</div>
            <ul className="list-disc space-y-0.5 pl-4 text-[12.5px] opacity-95">
              <li dangerouslySetInnerHTML={{ __html: t("terms.notice_1") }} />
              <li dangerouslySetInnerHTML={{ __html: t("terms.notice_2") }} />
              <li>{t("terms.notice_3")}</li>
            </ul>
          </div>
        </div>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s1_title")}</h2>
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s1_body") }} />
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s2_title")}</h2>
          <p className="text-muted-foreground">{t("terms.s2_body")}</p>
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s3_title")}</h2>
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s3_body") }} />
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s4_title")}</h2>
          <p className="text-muted-foreground">{t("terms.s4_body")}</p>
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s5_title")}</h2>
          <p className="text-muted-foreground">{t("terms.s5_body")}</p>
        </section>

        <section id="customer-env" className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s6_title")}</h2>
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s6_body1") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s6_body2") }} />
          <p className="text-muted-foreground">{t("terms.s6_body3")}</p>
        </section>

        <section id="contacts-ops" className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s7_title")}</h2>
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body1") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body2") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body3") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body4") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body5") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body6") }} />
          <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: t("terms.s7_body7") }} />
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s8_title")}</h2>
          <p className="text-muted-foreground">{t("terms.s8_body")}</p>
        </section>

        <section className="panel space-y-3 p-5">
          <h2 className="text-base font-bold">{t("terms.s9_title")}</h2>
          <p className="text-muted-foreground">{t("terms.s9_body")}</p>
        </section>

        <p className="text-center text-[12px] text-muted-foreground">
          {t("terms.draft_footer")}
          <br />
          <Link to="/auth" className="mt-2 inline-block text-primary hover:underline">
            {t("terms.back_to_login")}
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
