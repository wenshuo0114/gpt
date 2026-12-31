import { Lock, Wallet } from "lucide-react";
import { PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "@/lib/feature-gates";

/**
 * 后台收付款页：旧内存「收付款控制台」（假 KPI / 假订单 / 假调账）已拆。
 * 只留锁定说明壳。开闸须 SHUO 授权 + 正式条款/通道就绪；接真 API，不恢复假店。
 * 只动本仓壳；不动 VPS Partner。
 */
export function PaymentsSection() {
  const locked = !PAYMENTS_UNLOCKED;

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-warning/45 bg-warning/12 px-4 py-3 text-[13px] leading-relaxed text-foreground">
        <div className="flex items-start gap-2 font-semibold text-warning">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{locked ? "收付款已锁定" : "收付款已开闸（须走正式通道）"}</span>
        </div>
        <p className="mt-1.5 pl-6 text-muted-foreground">
          {locked
            ? PAYMENTS_LOCK_DETAIL
            : "开闸后只接正式条款下的自有会员收款（Stripe / 合规加密通道等）；不恢复内存假账本，不代收灰产货。"}
        </p>
      </div>

      <header>
        <div className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground">
          Payments · locked shell
        </div>
        <h2 className="mt-0.5 flex items-center gap-2 text-[16px] font-bold tracking-tight">
          <Wallet className="h-4 w-4 text-primary" />
          收付款
        </h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
          旧「套餐目录 / 假订单 / 通道开关 / 人工调账 / 风控信号」内存运营台已拆除。内测不对外收款；前台下单闸门仍关。
        </p>
      </header>

      <div className="rounded-lg border border-border bg-surface px-4 py-4 text-[13px] leading-relaxed text-muted-foreground">
        <p className="font-semibold text-foreground">现行规矩</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          <li>不创建充值/会员订单；Stripe webhook 关闸直接拒收。</li>
          <li>不展示、不写入内存假收入 / 假退款 / 假调账。</li>
          <li>自有会员能力保留在代码与套餐页结构里；正式条款与通道就绪后再开闸。</li>
          <li>本页只改本仓壳与闸门说明；**不动 VPS Partner 库与硬限**。</li>
        </ul>
      </div>
    </section>
  );
}
