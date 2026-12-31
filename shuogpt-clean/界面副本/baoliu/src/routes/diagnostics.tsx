import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { DiagnosticsDashboard } from "@/components/DiagnosticsDashboard";

export const Route = createFileRoute("/diagnostics")({
  component: DiagnosticsPage,
  head: () => ({
    meta: [
      { title: "Diagnostics · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "SHUOGPT service diagnostics dashboard." },
    ],
  }),
});

function DiagnosticsPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
        <DiagnosticsDashboard />
      </div>
    </AppShell>
  );
}
