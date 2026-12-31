// Pre-submit validation for user-pasted TxIDs.
// Detects the network shape from the hash and cross-checks it against the
// currently selected chain — the goal is to stop users from marking a
// TRC20 deposit as an ERC20 one (or vice versa) before we ever try to
// track it.

import type { ChainId } from "./crypto-wallets";

export type ValidationLevel = "ok" | "warn" | "error";

export interface TxidValidation {
  level: ValidationLevel;
  title: string;
  message: string;
  /** Suggest switching the network dropdown to this chain, if applicable. */
  suggestedChain?: ChainId;
}

export interface ChainExpectation {
  /** Human-readable spec: hash length, prefix, character set. */
  txidPattern: string;
  addressPattern: string;
  gasReminder?: string;
}

const HEX = /^[a-fA-F0-9]+$/;

/** What each chain expects — surfaced in the UI as a hint card. */
export function chainExpectations(chain: ChainId): ChainExpectation {
  switch (chain) {
    case "usdt_trc20":
    case "trx":
      return {
        txidPattern: "txid.exp.tron_hash",
        addressPattern: "txid.exp.tron_addr",
        gasReminder: "txid.exp.tron_gas",
      };
    case "usdt_erc20":
    case "usdc_erc20":
    case "eth":
      return {
        txidPattern: "txid.exp.evm_hash",
        addressPattern: "txid.exp.evm_addr",
        gasReminder: "txid.exp.evm_gas",
      };
  }
}

/** Infer which chain family a TxID *looks* like it belongs to. */
function inferFamily(raw: string): "tron" | "evm" | "unknown" {
  const t = raw.trim();
  if (!t) return "unknown";
  if (/^0x[a-fA-F0-9]{64}$/.test(t)) return "evm";
  if (/^[a-fA-F0-9]{64}$/.test(t) && !t.startsWith("0x")) return "tron";
  return "unknown";
}

function isTronChain(c: ChainId) {
  return c === "usdt_trc20" || c === "trx";
}
function isEvmChain(c: ChainId) {
  return c === "usdt_erc20" || c === "usdc_erc20" || c === "eth";
}

export function validateTxidForChain(
  chain: ChainId,
  txidRaw: string,
): TxidValidation {
  const t = txidRaw.trim();
  if (!t) {
    return { level: "ok", title: "", message: "" };
  }

  // Obvious junk / non-hex
  const stripped = t.replace(/^0x/, "");
  if (!HEX.test(stripped)) {
    return {
      level: "error",
      title: "txid.val.bad_chars_title",
      message: "txid.val.bad_chars_msg",
    };
  }

  if (t.length < 40) {
    return {
      level: "warn",
      title: "txid.val.too_short_title",
      message: "txid.val.too_short_msg",
    };
  }

  const fam = inferFamily(t);

  // Chain vs family cross-check — this is the key network-mismatch guard.
  if (fam === "evm" && isTronChain(chain)) {
    return {
      level: "error",
      title: "txid.val.mismatch_evm_title",
      message: "txid.val.mismatch_evm_msg",
      suggestedChain: "usdt_erc20",
    };
  }
  if (fam === "tron" && isEvmChain(chain)) {
    return {
      level: "error",
      title: "txid.val.mismatch_tron_title",
      message: "txid.val.mismatch_tron_msg",
      suggestedChain: "usdt_trc20",
    };
  }

  if (fam === "unknown") {
    return {
      level: "warn",
      title: "txid.val.unrecognized_title",
      message: "txid.val.unrecognized_msg",
    };
  }

  // Family matches chain — good.
  return {
    level: "ok",
    title: "txid.val.ok_title",
    message: isTronChain(chain) ? "txid.val.ok_tron_msg" : "txid.val.ok_evm_msg",
  };
}
