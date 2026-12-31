// Crypto receiving-wallet store (mock, localStorage-backed).
// Admin edits addresses / QR images at /admin/wallets; user-facing
// components read via getWallets() and subscribe().

export type ChainId =
  | "usdt_trc20"
  | "usdt_erc20"
  | "usdc_erc20"
  | "eth"
  | "trx";

export interface WalletEntry {
  chain: ChainId;
  address: string;
  memo?: string;
  // Optional custom QR image (data URL). If empty, a QR is auto-generated
  // from the address via a public QR service.
  qrImage?: string;
  /** Live on-chain balance for this receiving wallet (mock). */
  balance?: number;
  /** Symbol displayed alongside `balance` (USDT / USDC / ETH / TRX). */
  currency?: string;
  updatedAt: number;
}

export interface WalletTransaction {
  id: string;
  chain: ChainId;
  type: "topup" | "refund" | "adjustment";
  amount: number;
  currency: string;
  status: "pending" | "confirmed" | "failed";
  txid: string;
  at: number;
}

export interface WalletSummary {
  totalUsd: number;
  characterQuotaPreview: number;
  updatedAt: number;
}

export interface ChainMeta {
  id: ChainId;
  label: string;
  short: string;
  network: string;
  asset: string;
  note: string;
  accent: string; // tailwind color hint
}

export const CHAIN_META: ChainMeta[] = [
  {
    id: "usdt_trc20",
    label: "USDT · TRC20 (Tron)",
    short: "USDT-TRC20",
    network: "Tron / TRC20",
    asset: "USDT",
    note: "推荐 · 手续费最低，转账最快",
    accent: "#26a17b",
  },
  {
    id: "usdt_erc20",
    label: "USDT · ERC20 (Ethereum)",
    short: "USDT-ERC20",
    network: "Ethereum / ERC20",
    asset: "USDT",
    note: "以太坊主网，Gas 较高",
    accent: "#26a17b",
  },
  {
    id: "usdc_erc20",
    label: "USDC · ERC20 (Ethereum)",
    short: "USDC-ERC20",
    network: "Ethereum / ERC20",
    asset: "USDC",
    note: "Circle 官方稳定币",
    accent: "#2775ca",
  },
  {
    id: "eth",
    label: "ETH (Ethereum)",
    short: "ETH",
    network: "Ethereum Mainnet",
    asset: "ETH",
    note: "按当前汇率折算字符额度",
    accent: "#627eea",
  },
  {
    id: "trx",
    label: "TRX (Tron)",
    short: "TRX",
    network: "Tron Mainnet",
    asset: "TRX",
    note: "按当前汇率折算字符额度",
    accent: "#eb0029",
  },
];

import { apiRequest } from "./api-client";

/** In-flight coalesce + short TTL so plans page (overview + crypto) doesn't double-hit. */
const WALLETS_TTL_MS = 20_000;
let walletsInflight: Promise<{
  wallets: WalletEntry[];
  summary: WalletSummary | null;
  transactions: WalletTransaction[];
}> | null = null;
let walletsLastOkAt = 0;
let walletsLastOk: {
  wallets: WalletEntry[];
  summary: WalletSummary | null;
  transactions: WalletTransaction[];
} | null = null;

const STORAGE_KEY = "mgpt.crypto.wallets.v1";
const SUMMARY_KEY = "mgpt.crypto.summary.v1";
const TXNS_KEY = "mgpt.crypto.txns.v1";

const DEFAULTS: WalletEntry[] = CHAIN_META.map((c) => ({
  chain: c.id,
  address: "",
  memo: "",
  qrImage: "",
  balance: 0,
  currency: c.asset,
  updatedAt: 0,
}));

type Listener = () => void;
const listeners = new Set<Listener>();

function read(): WalletEntry[] {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as WalletEntry[];
    return CHAIN_META.map(
      (c) => parsed.find((p) => p.chain === c.id) ?? {
        chain: c.id, address: "", memo: "", qrImage: "",
        balance: 0, currency: c.asset, updatedAt: 0,
      },
    );
  } catch {
    return DEFAULTS;
  }
}

function write(entries: WalletEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  listeners.forEach((l) => l());
}

function writeSummary(s: WalletSummary | null) {
  if (typeof window === "undefined") return;
  if (s) localStorage.setItem(SUMMARY_KEY, JSON.stringify(s));
  else localStorage.removeItem(SUMMARY_KEY);
  listeners.forEach((l) => l());
}

function writeTxns(list: WalletTransaction[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TXNS_KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export function getWallets(): WalletEntry[] {
  return read();
}

export function getWallet(chain: ChainId): WalletEntry | undefined {
  return read().find((w) => w.chain === chain);
}

export function getSummary(): WalletSummary | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SUMMARY_KEY);
    return raw ? (JSON.parse(raw) as WalletSummary) : null;
  } catch {
    return null;
  }
}

export function getTransactions(): WalletTransaction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TXNS_KEY);
    return raw ? (JSON.parse(raw) as WalletTransaction[]) : [];
  } catch {
    return [];
  }
}

interface WalletsPayload {
  wallets: Array<{
    chain: ChainId;
    address?: string;
    memo?: string;
    qr_image?: string;
    balance?: number;
    currency?: string;
    updated_at?: string;
  }>;
  summary?: {
    total_usd?: number;
    character_quota_preview?: number;
    updated_at?: string;
  };
  transactions?: Array<{
    id: string;
    chain: ChainId;
    type: WalletTransaction["type"];
    amount: number;
    currency: string;
    status: WalletTransaction["status"];
    txid: string;
    at: string;
  }>;
}

export async function syncWalletsFromServer(
  opts: { timeoutMs?: number; signal?: AbortSignal; force?: boolean } = {},
): Promise<{ wallets: WalletEntry[]; summary: WalletSummary | null; transactions: WalletTransaction[] }> {
  const { timeoutMs = 8_000, signal, force = false } = opts;
  const now = Date.now();
  // Coalesce duplicate mounts (WalletOverview + CryptoPayment) and Strict Mode doubles.
  if (!force && walletsInflight) return walletsInflight;
  if (!force && now - walletsLastOkAt < WALLETS_TTL_MS && walletsLastOk) {
    return walletsLastOk;
  }

  walletsInflight = (async () => {
  try {
    const raw = await apiRequest<WalletsPayload | WalletEntry[] | unknown[]>(
      "/payments/wallets",
      { timeoutMs, signal },
    );

    // Support both new envelope shape and legacy plain-array shape.
    const list = Array.isArray(raw)
      ? (raw as WalletsPayload["wallets"])
      : ((raw as WalletsPayload)?.wallets ?? []);
    const summaryRaw = Array.isArray(raw) ? undefined : (raw as WalletsPayload).summary;
    const txnsRaw = Array.isArray(raw) ? [] : ((raw as WalletsPayload).transactions ?? []);

    const current = read();
    const next = current.map((w) => {
      const match = list.find((b) => b.chain === w.chain);
      if (!match) return w;
      return {
        ...w,
        address: match.address ?? w.address ?? "",
        memo: match.memo ?? w.memo ?? "",
        qrImage: match.qr_image ?? w.qrImage ?? "",
        balance: typeof match.balance === "number" ? match.balance : w.balance ?? 0,
        currency: match.currency ?? w.currency ?? CHAIN_META.find((c) => c.id === w.chain)?.asset,
        updatedAt: match.updated_at ? new Date(match.updated_at).getTime() : w.updatedAt,
      } satisfies WalletEntry;
    });
    write(next);

    const summary: WalletSummary | null = summaryRaw
      ? {
          totalUsd: Number(summaryRaw.total_usd ?? 0),
          characterQuotaPreview: Number(summaryRaw.character_quota_preview ?? 0),
          updatedAt: summaryRaw.updated_at ? new Date(summaryRaw.updated_at).getTime() : Date.now(),
        }
      : null;
    writeSummary(summary);

    const transactions: WalletTransaction[] = txnsRaw.map((t) => ({
      id: t.id,
      chain: t.chain,
      type: t.type,
      amount: Number(t.amount),
      currency: t.currency,
      status: t.status,
      txid: t.txid,
      at: t.at ? new Date(t.at).getTime() : Date.now(),
    }));
    writeTxns(transactions);

    const ok = { wallets: next, summary, transactions };
    walletsLastOk = ok;
    walletsLastOkAt = Date.now();
    return ok;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status && status !== 404 && status !== 500) {
      console.warn("Wallet sync skipped:", (err as Error).message);
    }
    throw err;
  } finally {
    walletsInflight = null;
  }
  })();

  return walletsInflight;
}


export function updateWallet(chain: ChainId, patch: Partial<Omit<WalletEntry, "chain">>) {
  const next = read().map((w) =>
    w.chain === chain ? { ...w, ...patch, updatedAt: Date.now() } : w,
  );
  write(next);
}

export async function updateWalletOnServer(chain: ChainId, patch: Partial<Omit<WalletEntry, "chain">>): Promise<void> {
  // First update locally
  updateWallet(chain, patch);
  walletsLastOk = null;
  walletsLastOkAt = 0;

  // Push to server
  try {
    await apiRequest(`/payments/wallets/${chain}`, {
      method: "PUT",
      body: {
        address: patch.address ?? "",
        memo: patch.memo ?? "",
        qr_image: patch.qrImage ?? "",
      },
    });
  } catch (err) {
    console.error(`Failed to update wallet ${chain} on server:`, err);
    throw err;
  }
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === SUMMARY_KEY || e.key === TXNS_KEY) fn();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function chainMeta(id: ChainId): ChainMeta {
  return CHAIN_META.find((c) => c.id === id)!;
}

// Public QR fallback (no key required). Only used when admin hasn't
// uploaded a custom QR image. Address is URL-encoded.
export function fallbackQrUrl(address: string, size = 220): string {
  const q = encodeURIComponent(address);
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${q}`;
}
