// Connected accounts + audit trail. Local mock; swap for FastAPI later.

import { randomId } from "@/lib/id";

export type Platform =
  | "whatsapp"
  | "telegram"
  | "discord"
  | "line"
  | "wechat"
  | "signal"
  | "messenger";

export interface ConnectedAccount {
  id: string;
  platform: Platform;
  handle: string;   // e.g. +1 415 555 0142  or  @yuki
  label?: string;   // e.g. "Sales", "Support"
  connectedAt: number;
  status: "active" | "revoked";
}

export interface AuditEntry {
  id: string;
  at: number;
  platform: Platform;
  handle: string;
  action: "connected" | "disconnected";
  actor: string;    // signed-in user email/name
  reason?: string;
}

const ACC_KEY = "mgpt.bridge.accounts";
const LOG_KEY = "mgpt.bridge.accounts.audit";

export const PLATFORM_META: Record<Platform, { name: string; sample: () => string }> = {
  whatsapp:  { name: "WhatsApp",  sample: () => `+1 415 555 ${rand4()}` },
  telegram:  { name: "Telegram",  sample: () => `@${slug()}` },
  discord:   { name: "Discord",   sample: () => `${slug()}#${rand4().slice(0, 4)}` },
  line:      { name: "LINE",      sample: () => `line:${slug()}` },
  wechat:    { name: "WeChat",    sample: () => `wx_${slug()}` },
  signal:    { name: "Signal",    sample: () => `+44 20 7${rand4()} ${rand4()}` },
  messenger: { name: "Messenger", sample: () => `m.me/${slug()}` },
};

function rand4() { return String(Math.floor(1000 + Math.random() * 9000)); }
function slug() {
  const s = "abcdefghjkmnpqrstvwxyz";
  let out = "";
  for (let i = 0; i < 6; i++) out += s[Math.floor(Math.random() * s.length)];
  return out;
}

function read<T>(k: string, fallback: T): T {
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function write<T>(k: string, v: T) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ }
}

export function loadAccounts(): ConnectedAccount[] {
  const accs = read<ConnectedAccount[]>(ACC_KEY, []);
  if (accs.length) return accs;
  // Seed a couple of demo accounts on first run so the UI is not empty.
  const now = Date.now();
  const seed: ConnectedAccount[] = [
    { id: randomId(), platform: "whatsapp", handle: "+1 415 555 0142", label: "Sales",   connectedAt: now - 86400_000 * 3, status: "active" },
    { id: randomId(), platform: "telegram", handle: "@shuogpt_ops",    label: "Support", connectedAt: now - 86400_000 * 9, status: "active" },
  ];
  write(ACC_KEY, seed);
  return seed;
}

export function saveAccounts(list: ConnectedAccount[]) { write(ACC_KEY, list); }

export function loadAudit(): AuditEntry[] { return read<AuditEntry[]>(LOG_KEY, []); }
export function appendAudit(entry: AuditEntry) {
  const list = loadAudit();
  list.unshift(entry);
  write(LOG_KEY, list.slice(0, 200));
}
