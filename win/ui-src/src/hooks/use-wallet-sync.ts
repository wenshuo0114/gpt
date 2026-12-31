import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSummary,
  getTransactions,
  getWallets,
  subscribe,
  syncWalletsFromServer,
  type WalletEntry,
  type WalletSummary,
  type WalletTransaction,
} from "@/lib/crypto-wallets";

export interface UseWalletSyncState {
  wallets: WalletEntry[];
  summary: WalletSummary | null;
  transactions: WalletTransaction[];
  loading: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  retry: () => void;
}

/**
 * Fetch /payments/wallets with loading, timeout and manual retry. Falls back
 * to the last cached snapshot in localStorage when the request fails.
 */
export function useWalletSync(opts: { timeoutMs?: number; autoRefreshMs?: number } = {}): UseWalletSyncState {
  const { timeoutMs = 8_000, autoRefreshMs } = opts;
  const [wallets, setWallets] = useState<WalletEntry[]>(() => getWallets());
  const [summary, setSummary] = useState<WalletSummary | null>(() => getSummary());
  const [transactions, setTransactions] = useState<WalletTransaction[]>(() => getTransactions());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => getSummary()?.updatedAt ?? null);
  const attemptRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await syncWalletsFromServer({ timeoutMs, signal: ctrl.signal });
      setWallets(res.wallets);
      setSummary(res.summary);
      setTransactions(res.transactions);
      setLastSyncedAt(Date.now());
      attemptRef.current = 0;
    } catch (err) {
      const msg =
        (err as Error)?.name === "AbortError"
          ? "钱包同步超时，请稍后重试"
          : (err as Error)?.message || "钱包同步失败";
      setError(msg);
      // Auto-retry once on transient failure with a small backoff.
      if (attemptRef.current < 1) {
        attemptRef.current += 1;
        setTimeout(() => { void load(); }, 1_500);
      }
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, [timeoutMs]);

  useEffect(() => {
    void load();
    const un = subscribe(() => {
      setWallets(getWallets());
      setSummary(getSummary());
      setTransactions(getTransactions());
    });
    return un;
  }, [load]);

  useEffect(() => {
    if (!autoRefreshMs) return;
    const id = setInterval(() => { void load(); }, autoRefreshMs);
    return () => clearInterval(id);
  }, [autoRefreshMs, load]);

  const retry = useCallback(() => {
    attemptRef.current = 0;
    void load();
  }, [load]);

  return { wallets, summary, transactions, loading, error, lastSyncedAt, retry };
}
