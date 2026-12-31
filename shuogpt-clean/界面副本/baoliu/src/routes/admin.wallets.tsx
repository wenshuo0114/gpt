import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { Lock, Wallet } from "lucide-react";
import { PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "@/lib/feature-gates";

export const Route = createFileRoute("/admin/wallets")({
  component: AdminWalletsPage,
  head: () => ({
    meta: [
      { title: "后台 · 收款地址（锁定）· SHUOGPT" },
      { name: "description", content: "收款地址随收付款闸门锁定；内测不对外收款。" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

/** 独立钱包页：编辑表单已拆，与主控台「收款地址」页同口径。 */
function AdminWalletsPage() {
  const locked = !PAYMENTS_UNLOCKED;

  return (
    <AppShell requireAuth={false} title="收款钱包">
      <div className="mx-auto max-w-3xl space-y-4 px-6 py-10">
        <div className="rounded-xl border border-warning/45 bg-warning/12 px-4 py-3 text-[13px] leading-relaxed text-foreground">
          <div className="flex items-start gap-2 font-semibold text-warning">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{locked ? "收款地址已锁定" : "收款地址（开闸后配置）"}</span>
          </div>
          <p className="mt-1.5 pl-6 text-muted-foreground">
            {locked
              ? `${PAYMENTS_LOCK_DETAIL} 本独立页不再提供地址编辑表单。`
              : "开闸后在运营控制台配置合规收款地址。"}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface px-4 py-4 text-[13px] text-muted-foreground">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Wallet className="h-4 w-4 text-primary" />
            现行规矩
          </div>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>与 `PAYMENTS_UNLOCKED` 同一闸门；内测不对外收款。</li>
            <li>不在页面展示可编辑地址（防误配、防截图泄露）。</li>
            <li>只动本仓壳；**不动 VPS Partner**。密钥/助记词不进聊天、不进 Git。</li>
          </ul>
          <p className="mt-3">
            也可从{" "}
            <Link to="/admin" className="font-semibold text-primary hover:underline">
              /admin
            </Link>{" "}
            控制台「收款地址」页签查看同一口径。
          </p>
        </div>
      </div>
    </AppShell>
  );
}
