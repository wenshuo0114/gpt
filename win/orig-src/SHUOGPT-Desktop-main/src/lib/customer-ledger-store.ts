/**
 * 客户基本资料台账（本机演示库）。
 * 填写必须写原因；提交后进审查；通过后才算正式台账。
 */

import { randomId } from "@/lib/id";

export const CUSTOMER_LEDGER_KEY = "mgpt.customer.ledger.v1";
export const CUSTOMER_LEDGER_AUDIT_KEY = "mgpt.customer.ledger.audit.v1";

/** 八大项：台账主体字段（备注另属会话顶栏，不进此项） */
export const CUSTOMER_LEDGER_FIELDS = [
  { key: "displayName", label: "显示名 / 称呼", placeholder: "如：田中先生 / María" },
  { key: "org", label: "公司 / 组织", placeholder: "公司或工作室全称" },
  { key: "title", label: "职务 / 角色", placeholder: "采购 / BD / 店主…" },
  { key: "primaryContact", label: "主联系方式", placeholder: "手机或邮箱" },
  { key: "channelHandle", label: "通道账号", placeholder: "@handle / 微信号 / 手机号" },
  { key: "region", label: "地区 / 时区", placeholder: "东京 · JST / 马德里 · CET" },
  { key: "language", label: "沟通语言", placeholder: "日本語 / Español / 中文…" },
  { key: "intent", label: "业务意向 / 品类", placeholder: "样品询盘、复购、售后…" },
] as const;

export type CustomerLedgerFieldKey = (typeof CUSTOMER_LEDGER_FIELDS)[number]["key"];

export type CustomerLedgerStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected";

export type CustomerLedgerRecord = {
  id: string;
  /** 桥接会话联系人 id（可空：独立建档） */
  bridgeContactId?: string;
  platform?: string;
  fields: Record<CustomerLedgerFieldKey, string>;
  /** 填写 / 提交原因（必填才能送审） */
  fillReason: string;
  status: CustomerLedgerStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
};

export type CustomerLedgerAudit = {
  id: string;
  at: number;
  recordId: string;
  action: "create" | "update" | "submit" | "approve" | "reject" | "reopen";
  actor: string;
  detail: string;
};

function loadJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(key, JSON.stringify(value));
}

export function emptyFields(): Record<CustomerLedgerFieldKey, string> {
  return {
    displayName: "",
    org: "",
    title: "",
    primaryContact: "",
    channelHandle: "",
    region: "",
    language: "",
    intent: "",
  };
}

export function loadCustomerLedger(): CustomerLedgerRecord[] {
  return loadJson<CustomerLedgerRecord[]>(CUSTOMER_LEDGER_KEY, []);
}

export function saveCustomerLedger(rows: CustomerLedgerRecord[]) {
  saveJson(CUSTOMER_LEDGER_KEY, rows);
}

export function loadCustomerLedgerAudit(): CustomerLedgerAudit[] {
  return loadJson<CustomerLedgerAudit[]>(CUSTOMER_LEDGER_AUDIT_KEY, []);
}

function pushAudit(entry: Omit<CustomerLedgerAudit, "id" | "at">) {
  const row: CustomerLedgerAudit = {
    id: randomId(),
    at: Date.now(),
    ...entry,
  };
  const next = [row, ...loadCustomerLedgerAudit()].slice(0, 200);
  saveJson(CUSTOMER_LEDGER_AUDIT_KEY, next);
  return row;
}

export function upsertCustomerLedger(
  input: {
    id?: string;
    bridgeContactId?: string;
    platform?: string;
    fields: Record<CustomerLedgerFieldKey, string>;
    fillReason: string;
    actor: string;
  },
): CustomerLedgerRecord {
  const list = loadCustomerLedger();
  const now = Date.now();
  if (input.id) {
    const idx = list.findIndex((r) => r.id === input.id);
    if (idx >= 0) {
      const prev = list[idx];
      const next: CustomerLedgerRecord = {
        ...prev,
        fields: { ...input.fields },
        fillReason: input.fillReason.trim(),
        platform: input.platform ?? prev.platform,
        bridgeContactId: input.bridgeContactId ?? prev.bridgeContactId,
        updatedAt: now,
        // 已通过/驳回后再改，回到草稿，需重新送审
        status:
          prev.status === "approved" || prev.status === "rejected"
            ? "draft"
            : prev.status === "pending_review"
              ? "draft"
              : prev.status,
        reviewNote: undefined,
        reviewedBy: undefined,
        reviewedAt: undefined,
      };
      list[idx] = next;
      saveCustomerLedger(list);
      pushAudit({
        recordId: next.id,
        action: "update",
        actor: input.actor,
        detail: `ledger.audit.detail.update|${next.fillReason || ""}`,
      });
      return next;
    }
  }
  const created: CustomerLedgerRecord = {
    id: randomId(),
    bridgeContactId: input.bridgeContactId,
    platform: input.platform,
    fields: { ...input.fields },
    fillReason: input.fillReason.trim(),
    status: "draft",
    createdAt: now,
    updatedAt: now,
    createdBy: input.actor,
  };
  saveCustomerLedger([created, ...list]);
  pushAudit({
    recordId: created.id,
    action: "create",
    actor: input.actor,
    detail: `ledger.audit.detail.create|${created.fillReason || ""}`,
  });
  return created;
}

export function submitCustomerLedgerForReview(
  id: string,
  actor: string,
): { ok: true; record: CustomerLedgerRecord } | { ok: false; error: string } {
  const list = loadCustomerLedger();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return { ok: false, error: "ledger.err.not_found" };
  const row = list[idx];
  if (!row.fillReason.trim()) {
    return { ok: false, error: "ledger.err.no_reason" };
  }
  const filled = CUSTOMER_LEDGER_FIELDS.filter((f) => row.fields[f.key].trim()).length;
  if (filled === 0) {
    return { ok: false, error: "ledger.err.need_one_field" };
  }
  const next: CustomerLedgerRecord = {
    ...row,
    status: "pending_review",
    updatedAt: Date.now(),
  };
  list[idx] = next;
  saveCustomerLedger(list);
  pushAudit({
    recordId: id,
    action: "submit",
    actor,
    detail: `ledger.audit.detail.submit|${row.fillReason.trim()}|${filled}`,
  });
  return { ok: true, record: next };
}

export function reviewCustomerLedger(
  id: string,
  decision: "approve" | "reject",
  actor: string,
  reviewNote: string,
): { ok: true; record: CustomerLedgerRecord } | { ok: false; error: string } {
  const list = loadCustomerLedger();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return { ok: false, error: "ledger.err.not_found" };
  const row = list[idx];
  if (row.status !== "pending_review") {
    return { ok: false, error: "ledger.err.not_pending" };
  }
  if (decision === "reject" && !reviewNote.trim()) {
    return { ok: false, error: "ledger.err.reject_need_note" };
  }
  const next: CustomerLedgerRecord = {
    ...row,
    status: decision === "approve" ? "approved" : "rejected",
    reviewNote: reviewNote.trim(),
    reviewedBy: actor,
    reviewedAt: Date.now(),
    updatedAt: Date.now(),
  };
  list[idx] = next;
  saveCustomerLedger(list);
  pushAudit({
    recordId: id,
    action: decision === "approve" ? "approve" : "reject",
    actor,
    detail:
      decision === "approve"
        ? `ledger.audit.detail.approve|${reviewNote.trim()}`
        : `ledger.audit.detail.reject|${reviewNote.trim()}`,
  });
  return { ok: true, record: next };
}

export function findLedgerByBridgeContact(
  bridgeContactId: string,
): CustomerLedgerRecord | undefined {
  return loadCustomerLedger().find((r) => r.bridgeContactId === bridgeContactId);
}

export function statusLabel(s: CustomerLedgerStatus, t?: (k: string) => string): string {
  const key = `ledger.status.${s}`;
  if (t) return t(key);
  switch (s) {
    case "draft":
      return "草稿";
    case "pending_review":
      return "待审查";
    case "approved":
      return "已通过";
    case "rejected":
      return "已驳回";
  }
}
