import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { ContactArchivePanel } from "@/components/contact-archive-panel";
import { PUBLIC_HTTPS } from "@/lib/site-config";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/contact")({
  component: ContactPage,
  head: () => ({
    meta: [
      { title: "Contact Database · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Business contact database: multi-format import, filtering, export, and dual-database comparison. Choose your own path, nothing hardcoded to disk.",
      },
      { property: "og:title", content: "Contact Database · SHUOGPT" },
      { property: "og:url", content: `${PUBLIC_HTTPS.workbench}/contact` },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: `${PUBLIC_HTTPS.workbench}/contact` }],
  }),
});

function ContactPage() {
  const { t } = useI18n();
  return (
    <AppShell
      title={t("contact.title")}
      subtitle={t("contact.page_subtitle")}
      requireAuth
    >
      <div className="mx-auto max-w-5xl px-1 py-2">
        <ContactArchivePanel mode="full" />
      </div>
    </AppShell>
  );
}
