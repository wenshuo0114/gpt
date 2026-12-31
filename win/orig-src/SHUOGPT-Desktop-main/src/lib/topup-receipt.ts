// Build a printable receipt for a top-up order and hand it off to the
// browser's native "Save as PDF" via window.print(). This keeps the
// bundle lean and gives us proper CJK rendering for free.

import { CHAIN_META } from "./crypto-wallets";
import type { TopupOrder } from "./topup-orders";

const STATUS_LABEL: Record<TopupOrder["status"], string> = {
  pending: "待确认 · Pending",
  confirming: "确认中 · Confirming",
  credited: "已到账 · Credited",
  failed: "失败 · Failed",
};

function esc(s: string | number | undefined | null): string {
  if (s == null) return "—";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function receiptNumber(order: TopupOrder): string {
  // Deterministic short receipt id from txid + submittedAt
  const raw = `${order.txid}-${order.submittedAt}`;
  let h = 0;
  for (let i = 0; i < raw.length; i++) h = (h * 31 + raw.charCodeAt(i)) >>> 0;
  const stamp = new Date(order.submittedAt);
  const y = stamp.getFullYear();
  const m = String(stamp.getMonth() + 1).padStart(2, "0");
  const d = String(stamp.getDate()).padStart(2, "0");
  return `MG-${y}${m}${d}-${h.toString(36).toUpperCase().slice(0, 6)}`;
}

function buildHtml(order: TopupOrder): string {
  const meta = CHAIN_META.find((c) => c.id === order.chain);
  const receiptId = receiptNumber(order);
  const issuedAt = new Date().toLocaleString();
  const submittedAt = new Date(order.submittedAt).toLocaleString();
  const updatedAt = new Date(order.updatedAt).toLocaleString();
  const credited = order.charactersCredited
    ? `+${order.charactersCredited.toLocaleString()} chars`
    : "—";
  const confirmProgress = `${order.confirmations} / ${order.requiredConfirmations}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>SHUOGPT · Top-up receipt ${esc(receiptId)}</title>
  <style>
    :root {
      --fg: #0b1220;
      --muted: #5b6577;
      --border: #dfe3ea;
      --accent: #1f4bff;
      --ok: #128a5a;
      --warn: #b45309;
      --err: #b91c1c;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #f5f6f8;
      color: var(--fg);
      font-family: -apple-system, "PingFang SC", "Microsoft YaHei", "Hiragino Sans", "Noto Sans CJK SC", "Segoe UI", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 720px;
      margin: 24px auto;
      background: #ffffff;
      padding: 40px 44px;
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 4px 18px rgba(11, 18, 32, 0.06);
    }
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 18px;
      border-bottom: 2px solid var(--fg);
    }
    .brand-mark {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.18em;
      color: var(--muted);
      text-transform: uppercase;
    }
    .brand-name {
      font-size: 22px;
      font-weight: 900;
      letter-spacing: 0.02em;
      margin-top: 4px;
    }
    .brand-sub {
      font-size: 12px;
      color: var(--muted);
      margin-top: 2px;
    }
    .doc-meta {
      text-align: right;
      font-size: 12px;
      color: var(--muted);
    }
    .doc-meta .id {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", Consolas, monospace;
      font-size: 13px;
      color: var(--fg);
      font-weight: 700;
    }
    h1 {
      font-size: 20px;
      margin: 22px 0 6px;
      letter-spacing: 0.01em;
    }
    .lede {
      font-size: 12.5px;
      color: var(--muted);
      margin: 0 0 20px;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid var(--border);
    }
    .status.credited { color: var(--ok); border-color: rgba(18,138,90,0.4); background: rgba(18,138,90,0.08); }
    .status.confirming { color: var(--accent); border-color: rgba(31,75,255,0.4); background: rgba(31,75,255,0.08); }
    .status.pending { color: var(--warn); border-color: rgba(180,83,9,0.4); background: rgba(180,83,9,0.08); }
    .status.failed { color: var(--err); border-color: rgba(185,28,28,0.4); background: rgba(185,28,28,0.08); }
    dl.grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px 24px;
      margin: 18px 0 0;
      padding: 18px 20px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: #fbfbfd;
    }
    dl.grid.full { grid-template-columns: 1fr; }
    dl.grid > div { min-width: 0; }
    dt {
      font-size: 10.5px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
      font-weight: 700;
      margin-bottom: 4px;
    }
    dd {
      margin: 0;
      font-size: 13.5px;
      font-weight: 600;
      word-break: break-all;
    }
    dd.mono {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", Consolas, monospace;
      font-size: 12.5px;
    }
    dd.big {
      font-size: 18px;
      font-weight: 800;
      color: var(--ok);
    }
    .section-title {
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--muted);
      font-weight: 700;
      margin: 22px 0 8px;
    }
    .notice {
      margin-top: 22px;
      padding: 14px 16px;
      border-left: 3px solid var(--accent);
      background: rgba(31,75,255,0.06);
      font-size: 12px;
      color: var(--fg);
      line-height: 1.55;
      border-radius: 4px;
    }
    footer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 11px;
      color: var(--muted);
    }
    .stamp {
      display: inline-block;
      transform: rotate(-8deg);
      padding: 6px 14px;
      border: 2px solid var(--ok);
      color: var(--ok);
      font-weight: 900;
      letter-spacing: 0.15em;
      border-radius: 6px;
      font-size: 12px;
    }
    .stamp.failed { border-color: var(--err); color: var(--err); }
    .stamp.pending { border-color: var(--warn); color: var(--warn); }
    .toolbar {
      max-width: 720px;
      margin: 0 auto 12px;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 16px 0;
    }
    .toolbar button {
      appearance: none;
      border: 1px solid var(--border);
      background: #fff;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .toolbar button.primary {
      background: var(--fg);
      color: #fff;
      border-color: var(--fg);
    }
    @media print {
      body { background: #fff; }
      .toolbar { display: none; }
      .sheet { border: none; box-shadow: none; margin: 0; padding: 32px 36px; border-radius: 0; }
      @page { size: A4; margin: 14mm; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.close()">关闭</button>
    <button class="primary" onclick="window.print()">保存为 PDF / 打印</button>
  </div>
  <div class="sheet">
    <header>
      <div>
        <div class="brand-mark">Official receipt · 官方付款凭证</div>
        <div class="brand-name">SHUOGPT</div>
        <div class="brand-sub">AI translation workbench · official in-app support</div>
      </div>
      <div class="doc-meta">
        <div>Receipt no.</div>
        <div class="id">${esc(receiptId)}</div>
        <div style="margin-top:6px">Issued</div>
        <div>${esc(issuedAt)}</div>
      </div>
    </header>

    <h1>加密货币充值凭证 · Crypto top-up receipt</h1>
    <p class="lede">本凭证由 SHUOGPT 系统根据你提交的交易哈希 (TxID) 生成，用于财务/报销存档。字符额度永久有效，独立于会员周期。</p>

    <div>
      <span class="status ${esc(order.status)}">${esc(STATUS_LABEL[order.status])}</span>
      ${
        order.status === "credited"
          ? '<span style="margin-left:12px" class="stamp">CREDITED · 已到账</span>'
          : order.status === "failed"
            ? '<span style="margin-left:12px" class="stamp failed">FAILED · 未入账</span>'
            : '<span style="margin-left:12px" class="stamp pending">IN PROGRESS · 进行中</span>'
      }
    </div>

    <div class="section-title">交易信息 · Transaction</div>
    <dl class="grid">
      <div>
        <dt>网络 Network</dt>
        <dd>${esc(meta?.label ?? order.chain)}</dd>
      </div>
      <div>
        <dt>资产 Asset</dt>
        <dd>${esc(meta?.asset ?? "—")}</dd>
      </div>
      <div>
        <dt>金额 Amount</dt>
        <dd>${esc(order.amount)}</dd>
      </div>
      <div>
        <dt>到账字符 Credited</dt>
        <dd class="big">${esc(credited)}</dd>
      </div>
      <div>
        <dt>确认数 Confirmations</dt>
        <dd>${esc(confirmProgress)}</dd>
      </div>
      <div>
        <dt>备注 Note</dt>
        <dd>${esc(order.note ?? "—")}</dd>
      </div>
    </dl>

    <div class="section-title">链上信息 · On-chain</div>
    <dl class="grid full">
      <div>
        <dt>TxID / Transaction hash</dt>
        <dd class="mono">${esc(order.txid)}</dd>
      </div>
      <div>
        <dt>区块浏览器 Explorer</dt>
        <dd class="mono">${esc(order.explorerUrl)}</dd>
      </div>
      <div>
        <dt>提交时间 Submitted</dt>
        <dd>${esc(submittedAt)}</dd>
      </div>
      <div>
        <dt>最近更新 Updated</dt>
        <dd>${esc(updatedAt)}</dd>
      </div>
      ${
        order.failureReason
          ? `<div><dt>失败原因 Failure reason</dt><dd style="color:var(--err)">${esc(order.failureReason)}</dd></div>`
          : ""
      }
    </dl>

    <div class="notice">
      本凭证仅证明系统接收并处理了对应的 TxID，最终入账以区块链确认结果为准。请核对 TxID 与你在钱包/交易所看到的完全一致。若有异议，请在 7 日内通过站内官方客服联系并附上本凭证编号。
    </div>

    <footer>
      <div>SHUOGPT · 加密货币收款凭证 · 端到端加密工单</div>
      <div>Receipt ${esc(receiptId)}</div>
    </footer>
  </div>
</body>
</html>`;
}

export function openReceipt(order: TopupOrder): boolean {
  if (typeof window === "undefined") return false;
  const html = buildHtml(order);
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

export function downloadReceiptHtml(order: TopupOrder) {
  if (typeof window === "undefined") return;
  const html = buildHtml(order);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `SHUOGPT-receipt-${receiptNumber(order)}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
