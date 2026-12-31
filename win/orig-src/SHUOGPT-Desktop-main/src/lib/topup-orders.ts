// Top-up order registry (localStorage only).
//
// NOTE: The on-chain payment gateway is NOT yet online. This module only
// records submitted TxIDs locally so users can track their receipts; it
// intentionally does NOT progress orders to `credited`, does NOT credit
// character quota, and does NOT talk to any settlement backend. All quota
// changes must originate from the server (`GET /users/me`). Do not add
// any local `charactersCredited` mutation here — that would fabricate a
// balance the server never authorized.

import type { ChainId } from "./crypto-wallets";

export type OrderStatus =
  | "pending" // submitted, awaiting manual review
  | "confirming" // seen on chain (informational only)
  | "credited" // reserved for future server-driven state
  | "failed"; // client-side validation failed

export interface TopupOrder {
  txid: string;
  chain: ChainId;
  amount: string;
  note?: string;
  status: OrderStatus;
  confirmations: number;
  requiredConfirmations: number;
  charactersCredited?: number; // never populated locally
  failureReason?: string;
  submittedAt: number;
  updatedAt: number;
  explorerUrl: string;
}

const STORAGE_KEY = "mgpt.topup.orders.v1";
const listeners = new Set<() => void>();

function read(): TopupOrder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as TopupOrder[];
  } catch {
    return [];
  }
}

function write(orders: TopupOrder[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
  listeners.forEach((l) => l());
}

export function subscribeOrders(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) fn();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function listOrders(): TopupOrder[] {
  return read().sort((a, b) => b.submittedAt - a.submittedAt);
}

function explorerFor(chain: ChainId, txid: string) {
  if (chain === "usdt_trc20" || chain === "trx") return `https://tronscan.org/#/transaction/${txid}`;
  return `https://etherscan.io/tx/${txid}`;
}

function requiredConfsFor(chain: ChainId): number {
  if (chain === "usdt_trc20" || chain === "trx") return 20;
  return 12;
}

function looksInvalid(txid: string): string | null {
  const t = txid.trim();
  if (t.length < 20) return "TxID 长度过短，请核对区块浏览器上的完整哈希";
  if (!/^[a-fA-F0-9x]+$/.test(t.replace(/^0x/, ""))) return "TxID 含非法字符，仅接受十六进制";
  return null;
}

export function findOrder(txid: string): TopupOrder | undefined {
  const key = txid.trim().toLowerCase();
  return read().find((o) => o.txid.toLowerCase() === key);
}

export interface SubmitInput {
  txid: string;
  chain: ChainId;
  amount?: string;
  note?: string;
}

export function submitOrder(input: SubmitInput): TopupOrder {
  const txid = input.txid.trim();
  const existing = findOrder(txid);
  if (existing) return existing;
  const invalid = looksInvalid(txid);
  const now = Date.now();
  const order: TopupOrder = {
    txid,
    chain: input.chain,
    amount: input.amount?.trim() || "—",
    note: input.note?.trim() || undefined,
    status: invalid ? "failed" : "pending",
    confirmations: 0,
    requiredConfirmations: requiredConfsFor(input.chain),
    failureReason:
      invalid ??
      "支付渠道尚未开放：TxID 已登记，字符额度将由服务端在支付网关上线后统一入账。",
    submittedAt: now,
    updatedAt: now,
    explorerUrl: explorerFor(input.chain, txid),
  };
  write([order, ...read()]);
  return order;
}

// Manual re-check is a no-op until the server-side settlement API is wired.
export function refreshOrder(txid: string): TopupOrder | undefined {
  return findOrder(txid);
}
