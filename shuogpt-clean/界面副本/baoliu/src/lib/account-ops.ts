/**
 * Account operations engine — persona bio + script library, auto-reply toggle,
 * fingerprint / proxy profiles, phone-number dedup pool, and slow-add scheduler.
 *
 * Everything here is a **frontend simulation** persisted in localStorage; no
 * real automation, no real proxy calls, no real friend-adding. The UI drives
 * timers and updates local records so the operations flow can be reviewed
 * before any backend is wired.
 *
 * Copy / product口径: paced add = orderly outreach under platform rules;
 * never market as ban-evasion or “降低风控”. Dedup = customer CRM only.
 */

// ============================================================
// Types
// ============================================================

export type Platform = "WS" | "FB" | "IG" | "TK" | "IN" | "DC" | "TG" | "LN" | "WC" | "MS";

/** 已开通入口才挂：WhatsApp / Telegram / Discord / LINE / 微信 / Messenger。旧码 FB/IG/TK/IN 仅兼容存量数据。 */
export const WIRED_PLATFORMS: Platform[] = ["WS", "TG", "DC", "LN", "WC", "MS"];

export const PLATFORM_LABEL: Record<Platform, string> = {
  WS: "WhatsApp",
  TG: "Telegram",
  DC: "Discord",
  LN: "LINE",
  WC: "微信",
  MS: "Messenger",
  FB: "Facebook",
  IG: "Instagram",
  TK: "TikTok",
  IN: "LinkedIn",
};

export interface QuickReply {
  trigger: string;
  response: string;
}

export interface PersonaProfile {
  id: string;
  name: string;
  detailedBio: string; // 支持万字长文
  quickReplies: QuickReply[];
  autoReplyEnabled: boolean; // 安全开关：默认关闭
  scriptConfig: {
    replyDelayMin: number; // seconds — human-like typing delay
    replyDelayMax: number;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Pipeline status for number CRM.
 * Legacy "已添加" is normalized on load → "已加未通过".
 */
export type NumberStatus =
  | "未添加" // 新增·未加好友 / 未致电
  | "已加未通过"
  | "已通过"
  | "空号"
  | "无用"
  | "已添加"; // legacy only

export const NUMBER_STATUS_LABEL: Record<NumberStatus, string> = {
  未添加: "未加好友/未致电",
  已加未通过: "已加·未通过",
  已通过: "已通过",
  空号: "空号",
  无用: "无用",
  已添加: "已添加(旧)",
};

/** Active pipeline chips (exclude legacy). */
export const NUMBER_STATUS_OPTIONS: NumberStatus[] = [
  "未添加",
  "已加未通过",
  "已通过",
  "空号",
  "无用",
];

export type ProgressStage =
  | "无进展"
  | "已触达"
  | "意向中"
  | "已报价"
  | "已成交"
  | "已流失";

export const PROGRESS_OPTIONS: ProgressStage[] = [
  "无进展",
  "已触达",
  "意向中",
  "已报价",
  "已成交",
  "已流失",
];

/** Optional CRM gender — empty/unknown OK for legacy rows. */
export type ContactGender = "男" | "女" | "未知";

export const GENDER_OPTIONS: ContactGender[] = ["男", "女", "未知"];

export interface NumberRecord {
  phoneNumber: string;
  status: NumberStatus;
  importDate: string;
  lastAttemptDate?: string;
  /** Date friend request was sent / accepted tracking */
  friendAddDate?: string;
  platform: Platform;
  /**
   * Where the friend was actually added (multi-select).
   * Falls back to `platform` for stats when empty.
   */
  friendPlatforms?: Platform[];
  name?: string;
  region?: string;
  email?: string;
  note?: string;
  progress?: ProgressStage;
  /** Salesperson who owns this lead */
  salesperson?: string;
  /** Team / pool group label */
  group?: string;
  /** Next follow-up date YYYY-MM-DD */
  nextFollowUp?: string;
  /** Customer intention free text */
  intention?: string;
  closedDeal?: boolean;
  /** Optional: 男 / 女 / 未知 — customer-owned CRM only */
  gender?: ContactGender;
  /**
   * Optional birth: `YYYY` or `YYYY-MM-DD`.
   * UI shows approximate age; full date kept for a future birthday reminder (not shipped yet).
   */
  birthDate?: string;
}

/** Display age in whole years from birthDate (YYYY or YYYY-MM-DD). */
export function displayAgeYears(birthDate?: string, now = new Date()): number | undefined {
  if (!birthDate?.trim()) return undefined;
  const s = birthDate.trim();
  const yearOnly = /^(\d{4})$/.exec(s);
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  let y: number;
  let m = 0;
  let d = 1;
  let hasMd = false;
  if (yearOnly) {
    y = Number(yearOnly[1]);
  } else if (full) {
    y = Number(full[1]);
    m = Number(full[2]) - 1;
    d = Number(full[3]);
    hasMd = true;
  } else {
    return undefined;
  }
  const cy = now.getFullYear();
  if (!Number.isFinite(y) || y < 1900 || y > cy) return undefined;
  let age = cy - y;
  if (hasMd) {
    const hadBirthday = now.getMonth() > m || (now.getMonth() === m && now.getDate() >= d);
    if (!hadBirthday) age -= 1;
  }
  if (age < 0 || age > 150) return undefined;
  return age;
}

/** Normalize free-text / import into YYYY or YYYY-MM-DD, or clear. */
export function normalizeBirthDateInput(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  if (/^\d{4}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ageN = Number(s);
  if (Number.isFinite(ageN) && ageN >= 0 && ageN <= 120 && String(ageN) === s) {
    return String(new Date().getFullYear() - Math.floor(ageN));
  }
  return undefined;
}

// ============================================================
// Delete audit (manager acceptance) — append-only local log
// ============================================================

export type DeleteAuditAction = "single" | "delete_matched" | "delete_excluded";
export type DeleteAuditReview = "pending" | "accepted" | "rejected";

export interface NumberDeleteAuditBatch {
  id: string;
  at: string;
  action: DeleteAuditAction;
  /** Operator name for manager review */
  actor: string;
  reason?: string;
  /** Human summary of filters at delete time */
  filterSummary?: string;
  count: number;
  /** Full snapshots of deleted rows */
  records: NumberRecord[];
  review: DeleteAuditReview;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export type ContactImportRow = {
  phoneNumber: string;
  name?: string;
  region?: string;
  email?: string;
  gender?: ContactGender;
  birthDate?: string;
};

export interface AddTaskConfig {
  dailyLimit: number;
  batchSize: number;
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
  batchRestMinutes: number;
}

export type QuotaPeriod = "day" | "week" | "month";

/** Target quota for salesperson or team (local, manager can set). */
export interface OpsQuota {
  id: string;
  salesperson: string;
  period: QuotaPeriod;
  /** Friend-add target count */
  targetAdds: number;
  /** Closed-deal target */
  targetDeals: number;
  setBy: "self" | "manager";
  updatedAt: string;
}

// ============================================================
// Storage keys
// ============================================================

const K_PERSONAS = "shuo.ops.personas.v1";
const K_NUMBERS = "shuo.ops.numbers.v1";
const K_SCHED_CFG = "shuo.ops.sched.v1";
const K_SCHED_LOG = "shuo.ops.sched.log.v1";
const K_QUOTAS = "shuo.ops.quotas.v1";
const K_DELETE_AUDIT = "shuo.ops.number-delete-audit.v1";

/** Keep last N delete batches for manager review. */
const DELETE_AUDIT_MAX_BATCHES = 200;

function load<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save<T>(key: string, val: T) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

// ============================================================
// Personas
// ============================================================

export function loadPersonas(): PersonaProfile[] {
  return load<PersonaProfile[]>(K_PERSONAS, []);
}
export function savePersonas(list: PersonaProfile[]) {
  save(K_PERSONAS, list);
}

export function createPersona(name: string): PersonaProfile {
  const now = new Date().toISOString();
  return {
    id: "p_" + Date.now().toString(36),
    name,
    detailedBio: "",
    quickReplies: [],
    autoReplyEnabled: false,
    scriptConfig: { replyDelayMin: 3, replyDelayMax: 12 },
    createdAt: now,
    updatedAt: now,
  };
}

// ============================================================
// Number pool + deduplication engine
// ============================================================

function normalizeStatus(s: string | undefined): NumberStatus {
  if (s === "已添加") return "已加未通过";
  if (
    s === "未添加" ||
    s === "已加未通过" ||
    s === "已通过" ||
    s === "空号" ||
    s === "无用"
  ) {
    return s;
  }
  return "未添加";
}

function migrateNumberRecord(raw: NumberRecord): NumberRecord {
  return {
    ...raw,
    status: normalizeStatus(raw.status),
    progress: raw.progress || "无进展",
  };
}

export function loadNumbers(): NumberRecord[] {
  const list = load<NumberRecord[]>(K_NUMBERS, []);
  return list.map(migrateNumberRecord);
}
export function saveNumbers(list: NumberRecord[]) {
  save(K_NUMBERS, list);
}

export interface ImportResult {
  inserted: number;
  duplicatesSkipped: number;
  blacklistedSkipped: number;
  normalized: number;
}

export type ImportMeta = {
  defaultSalesperson?: string;
  defaultGroup?: string;
  /** Override import date (YYYY-MM-DD); default today */
  importDate?: string;
};

function cleanPhoneDigits(raw: string): string | null {
  const digits = String(raw ?? "")
    .trim()
    .replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (/^(0+|1{5,}|12345)$/.test(digits)) return null;
  if (digits.length === 11 && digits.startsWith("1")) return digits;
  if (digits.length > 15) return digits.slice(-15);
  return digits;
}

function isBlockedStatus(status: NumberStatus): boolean {
  return status === "空号" || status === "无用" || status === "已通过" || status === "已加未通过" || status === "已添加";
}

export function importAndFilter(
  existing: NumberRecord[],
  rawNumbers: string[] | ContactImportRow[],
  platform: Platform,
  meta: ImportMeta = {},
): { records: NumberRecord[]; result: ImportResult } {
  const map = new Map(existing.map((r) => [r.phoneNumber, r] as const));
  let inserted = 0;
  let duplicatesSkipped = 0;
  let blacklistedSkipped = 0;

  type CleanRow = ContactImportRow & { phoneNumber: string };
  const clean: CleanRow[] = [];
  const seenBatch = new Set<string>();

  for (const item of rawNumbers) {
    const isObj = typeof item === "object" && item !== null && "phoneNumber" in item;
    const phoneRaw = isObj ? (item as ContactImportRow).phoneNumber : String(item ?? "");
    const num = cleanPhoneDigits(phoneRaw);
    if (!num || seenBatch.has(num)) continue;
    seenBatch.add(num);
    if (isObj) {
      const row = item as ContactImportRow;
      clean.push({
        phoneNumber: num,
        name: row.name?.trim() || undefined,
        region: row.region?.trim() || undefined,
        email: row.email?.trim() || undefined,
        gender: row.gender,
        birthDate: row.birthDate?.trim() || undefined,
      });
    } else {
      clean.push({ phoneNumber: num });
    }
  }
  const normalized = clean.length;
  const today = meta.importDate || new Date().toISOString().slice(0, 10);

  for (const row of clean) {
    const prev = map.get(row.phoneNumber);
    if (prev) {
      if (isBlockedStatus(prev.status) && prev.status !== "未添加") {
        // still skip re-import of terminal / already-worked; allow field fill-in on 未添加 only
        if (prev.status === "空号" || prev.status === "无用") {
          blacklistedSkipped++;
          continue;
        }
        blacklistedSkipped++;
        continue;
      }
      duplicatesSkipped++;
      // Enrich empty fields on duplicate of 未添加
      if (prev.status === "未添加") {
        map.set(row.phoneNumber, {
          ...prev,
          name: prev.name || row.name,
          region: prev.region || row.region,
          email: prev.email || row.email,
          gender: prev.gender || row.gender,
          birthDate: prev.birthDate || row.birthDate,
        });
      }
      continue;
    }
    map.set(row.phoneNumber, {
      phoneNumber: row.phoneNumber,
      status: "未添加",
      importDate: today,
      platform,
      name: row.name,
      region: row.region,
      email: row.email,
      gender: row.gender,
      birthDate: row.birthDate,
      progress: "无进展",
      salesperson: meta.defaultSalesperson?.trim() || undefined,
      group: meta.defaultGroup?.trim() || undefined,
    });
    inserted++;
  }

  return {
    records: Array.from(map.values()),
    result: { inserted, duplicatesSkipped, blacklistedSkipped, normalized },
  };
}

export function updateNumberStatus(
  list: NumberRecord[],
  phone: string,
  status: NumberStatus,
): NumberRecord[] {
  const today = new Date().toISOString().slice(0, 10);
  return list.map((r) => {
    if (r.phoneNumber !== phone) return r;
    const next: NumberRecord = {
      ...r,
      status,
      lastAttemptDate: today,
    };
    if (status === "已加未通过" || status === "已通过" || status === "已添加") {
      next.friendAddDate = r.friendAddDate || today;
      // Default destination platform when marking friend-added
      if (!next.friendPlatforms?.length) {
        next.friendPlatforms = [r.platform];
      }
    }
    if (status === "已通过") {
      next.progress = r.progress === "无进展" || !r.progress ? "已触达" : r.progress;
    }
    return next;
  });
}

export function updateNumberFields(
  list: NumberRecord[],
  phone: string,
  patch: Partial<NumberRecord>,
): NumberRecord[] {
  return list.map((r) => (r.phoneNumber === phone ? { ...r, ...patch, phoneNumber: r.phoneNumber } : r));
}

export function countByImportDate(list: NumberRecord[], date: string): number {
  return list.filter((r) => r.importDate === date).length;
}

export function followUpsDue(list: NumberRecord[], onOrBefore: string): NumberRecord[] {
  return list.filter((r) => r.nextFollowUp && r.nextFollowUp <= onOrBefore && r.status !== "无用" && r.status !== "空号");
}

// ============================================================
// Quotas (local salesperson / manager targets)
// ============================================================

export function loadQuotas(): OpsQuota[] {
  return load<OpsQuota[]>(K_QUOTAS, []);
}
export function saveQuotas(list: OpsQuota[]) {
  save(K_QUOTAS, list);
}

export function upsertQuota(list: OpsQuota[], q: Omit<OpsQuota, "id" | "updatedAt"> & { id?: string }): OpsQuota[] {
  const now = new Date().toISOString();
  const id = q.id || `q_${Date.now().toString(36)}`;
  const row: OpsQuota = { ...q, id, updatedAt: now };
  const idx = list.findIndex(
    (x) => x.salesperson === row.salesperson && x.period === row.period,
  );
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = { ...row, id: list[idx].id };
    return next;
  }
  return [...list, row];
}

export function periodBounds(period: QuotaPeriod, ref = new Date()): { start: string; end: string } {
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const d = ref.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (dt: Date) =>
    `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

  if (period === "day") {
    const s = iso(ref);
    return { start: s, end: s };
  }
  if (period === "week") {
    const day = ref.getDay() || 7; // Mon=1 … Sun=7
    const start = new Date(y, m, d - (day - 1));
    const end = new Date(y, m, d + (7 - day));
    return { start: iso(start), end: iso(end) };
  }
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  return { start: iso(start), end: iso(end) };
}

export function progressInPeriod(
  list: NumberRecord[],
  salesperson: string | "all",
  period: QuotaPeriod,
  ref = new Date(),
): { adds: number; deals: number; newImports: number } {
  const { start, end } = periodBounds(period, ref);
  let adds = 0;
  let deals = 0;
  let newImports = 0;
  for (const r of list) {
    if (salesperson !== "all" && (r.salesperson || "") !== salesperson) continue;
    if (r.importDate >= start && r.importDate <= end) newImports++;
    const friendDay = r.friendAddDate || r.lastAttemptDate || "";
    if (
      friendDay &&
      friendDay >= start &&
      friendDay <= end &&
      (r.status === "已加未通过" || r.status === "已通过" || r.status === "已添加")
    ) {
      adds++;
    }
    if (r.closedDeal || r.progress === "已成交") {
      const day = r.lastAttemptDate || r.friendAddDate || r.importDate;
      if (day >= start && day <= end) deals++;
    }
  }
  return { adds, deals, newImports };
}

/** Count friend-adds by destination platform (multi-select aware). */
export function friendAddStatsByPlatform(
  list: NumberRecord[],
  opts?: { onlyStatuses?: NumberStatus[]; importDate?: string },
): Record<Platform, number> {
  const out = {} as Record<Platform, number>;
  for (const p of Object.keys(PLATFORM_LABEL) as Platform[]) out[p] = 0;
  const only = opts?.onlyStatuses;
  for (const r of list) {
    const st = r.status === "已添加" ? "已加未通过" : r.status;
    if (only && !only.includes(st)) continue;
    if (opts?.importDate && r.importDate !== opts.importDate) continue;
    const isFriend =
      st === "已加未通过" || st === "已通过" || r.status === "已添加" || Boolean(r.friendAddDate);
    if (!isFriend) continue;
    const plats =
      r.friendPlatforms && r.friendPlatforms.length > 0 ? r.friendPlatforms : [r.platform];
    for (const p of plats) {
      if (p in out) out[p]++;
    }
  }
  return out;
}

export function isFriendAddedStatus(status: NumberStatus): boolean {
  return status === "已加未通过" || status === "已通过" || status === "已添加";
}

// ============================================================
// Delete audit API
// ============================================================

export function loadDeleteAudit(): NumberDeleteAuditBatch[] {
  return load<NumberDeleteAuditBatch[]>(K_DELETE_AUDIT, []);
}

export function saveDeleteAudit(list: NumberDeleteAuditBatch[]) {
  save(K_DELETE_AUDIT, list);
}

export type AppendDeleteAuditInput = {
  action: DeleteAuditAction;
  actor: string;
  reason?: string;
  filterSummary?: string;
  records: NumberRecord[];
};

/** Append a delete batch. Returns updated list, or null if nothing to log. */
export function appendDeleteAudit(
  existing: NumberDeleteAuditBatch[],
  input: AppendDeleteAuditInput,
): NumberDeleteAuditBatch[] | null {
  if (!input.records.length) return null;
  const batch: NumberDeleteAuditBatch = {
    id: `del_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    action: input.action,
    actor: (input.actor || "").trim() || "unknown",
    reason: input.reason?.trim() || undefined,
    filterSummary: input.filterSummary,
    count: input.records.length,
    records: input.records.map((r) => ({ ...r })),
    review: "pending",
  };
  const next = [batch, ...existing];
  return next.length > DELETE_AUDIT_MAX_BATCHES
    ? next.slice(0, DELETE_AUDIT_MAX_BATCHES)
    : next;
}

export function setAuditReview(
  list: NumberDeleteAuditBatch[],
  id: string,
  review: DeleteAuditReview,
  reviewedBy: string,
  reviewNote?: string,
): NumberDeleteAuditBatch[] {
  const now = new Date().toISOString();
  return list.map((b) =>
    b.id === id
      ? {
          ...b,
          review,
          reviewedBy: reviewedBy.trim() || "manager",
          reviewedAt: now,
          reviewNote: reviewNote?.trim() || b.reviewNote,
        }
      : b,
  );
}

/**
 * Restore deleted snapshots into the number pool (skip phones already present).
 * Returns updated numbers list + how many restored.
 */
export function restoreFromAuditBatch(
  numbers: NumberRecord[],
  batch: NumberDeleteAuditBatch,
  phones?: string[],
): { records: NumberRecord[]; restored: number } {
  const allow = phones ? new Set(phones) : null;
  const map = new Map(numbers.map((r) => [r.phoneNumber, r] as const));
  let restored = 0;
  for (const r of batch.records) {
    if (allow && !allow.has(r.phoneNumber)) continue;
    if (map.has(r.phoneNumber)) continue;
    map.set(r.phoneNumber, { ...r });
    restored++;
  }
  return { records: Array.from(map.values()), restored };
}

export function pendingAuditStats(list: NumberDeleteAuditBatch[]): {
  batches: number;
  rows: number;
} {
  let batches = 0;
  let rows = 0;
  for (const b of list) {
    if (b.review === "pending") {
      batches++;
      rows += b.count;
    }
  }
  return { batches, rows };
}

// ============================================================
// Scheduler — slow, jittered friend-add simulation
// ============================================================

export function loadSchedulerConfig(): AddTaskConfig {
  return load<AddTaskConfig>(K_SCHED_CFG, {
    dailyLimit: 30,
    batchSize: 4,
    minIntervalSeconds: 45,
    maxIntervalSeconds: 180,
    batchRestMinutes: 15,
  });
}
export function saveSchedulerConfig(cfg: AddTaskConfig) {
  save(K_SCHED_CFG, cfg);
}

export interface SchedulerLog {
  at: string;
  phone: string;
  action: string;
  ok: boolean;
}

const SCHED_LOG_MAX = 80;
const SCHED_LOG_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

function pruneSchedulerLog(list: SchedulerLog[]): SchedulerLog[] {
  const cutoff = Date.now() - SCHED_LOG_MAX_AGE_MS;
  const kept = list.filter((e) => {
    const t = Date.parse(e.at);
    return Number.isFinite(t) ? t >= cutoff : true;
  });
  return kept.slice(0, SCHED_LOG_MAX);
}

export function loadSchedulerLog(): SchedulerLog[] {
  const raw = load<SchedulerLog[]>(K_SCHED_LOG, []);
  const pruned = pruneSchedulerLog(Array.isArray(raw) ? raw : []);
  if (pruned.length !== (raw?.length || 0)) save(K_SCHED_LOG, pruned);
  return pruned;
}
export function appendSchedulerLog(entry: SchedulerLog) {
  const list = pruneSchedulerLog([entry, ...loadSchedulerLog()]);
  save(K_SCHED_LOG, list);
}
export function clearSchedulerLog() {
  save(K_SCHED_LOG, []);
}

/**
 * Simple frontend scheduler that walks `pendingNumbers` and calls `onAdd`
 * with random delays. Cancellation via the returned `stop()`.
 */
export class SlowAddScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  addedToday = 0;

  constructor(private cfg: AddTaskConfig) {}

  isRunning() {
    return this.running;
  }

  start(pending: string[], onAdd: (phone: string) => Promise<boolean>, onTick?: () => void) {
    if (this.running) return;
    this.running = true;
    let pointer = 0;

    const step = async () => {
      if (!this.running) return;
      if (this.addedToday >= this.cfg.dailyLimit || pointer >= pending.length) {
        this.running = false;
        return;
      }
      const remainingBudget = this.cfg.dailyLimit - this.addedToday;
      const batch = Math.min(this.cfg.batchSize, remainingBudget, pending.length - pointer);
      for (let i = 0; i < batch; i++) {
        if (!this.running) return;
        const phone = pending[pointer++];
        const ok = await onAdd(phone);
        this.addedToday++;
        appendSchedulerLog({
          at: new Date().toISOString(),
          phone,
          action: ok ? "added" : "failed",
          ok,
        });
        onTick?.();
        const jitter =
          Math.floor(
            Math.random() *
              (this.cfg.maxIntervalSeconds - this.cfg.minIntervalSeconds + 1) +
              this.cfg.minIntervalSeconds,
          ) * 1000;
        await new Promise((r) => (this.timer = setTimeout(r, jitter)));
      }
      // long batch rest
      this.timer = setTimeout(step, this.cfg.batchRestMinutes * 60 * 1000);
    };

    step();
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
