/**
 * Embedded Contact Archive workbench (Web + Desktop shell).
 * Full local query / import / export / dedup / CRM pipeline — no hardcoded disk paths.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileSearch,
  GitCompare,
  Phone,
  Search,
  Trash2,
  Upload,
  Filter,
  Layers,
  Plus,
  Eraser,
  Bell,
  BarChart3,
  UserPlus,
  ClipboardList,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  type Platform,
  type NumberRecord,
  type NumberStatus,
  type ProgressStage,
  type ContactGender,
  type OpsQuota,
  type QuotaPeriod,
  type NumberDeleteAuditBatch,
  type DeleteAuditAction,
  PLATFORM_LABEL,
  WIRED_PLATFORMS,
  NUMBER_STATUS_OPTIONS,
  PROGRESS_OPTIONS,
  GENDER_OPTIONS,
  displayAgeYears,
  normalizeBirthDateInput,
  loadNumbers,
  saveNumbers,
  importAndFilter,
  updateNumberStatus,
  updateNumberFields,
  countByImportDate,
  followUpsDue,
  loadQuotas,
  saveQuotas,
  upsertQuota,
  progressInPeriod,
  friendAddStatsByPlatform,
  isFriendAddedStatus,
  loadDeleteAudit,
  saveDeleteAudit,
  appendDeleteAudit,
  setAuditReview,
  restoreFromAuditBatch,
  pendingAuditStats,
} from "@/lib/account-ops";
import {
  PHONE_IMPORT_ACCEPT,
  PHONE_IMPORT_FORMAT_GROUPS,
  extractPhonesFromText,
  extractPhonesFromFiles,
  exportNumbersAsCsv,
  exportNumbersAsTxt,
  downloadTextFile,
  downloadTextFilesSequential,
  chunkRows,
  EXPORT_CHUNK_OPTIONS,
  EXPORT_CHUNK_MAX,
  clampExportChunkSize,
  type ExportChunkSize,
  diffPhoneLists,
  normalizePhone,
} from "@/lib/contact-import";
import {
  contactStatusKey,
  contactProgressKey,
  tf,
} from "@/lib/contact-i18n";

export type ContactArchivePanelProps = {
  /** compact = numbers tab inside accounts; full = dedicated /contact page */
  mode?: "compact" | "full";
  className?: string;
};

const PAGE_SIZE_OPTIONS = [100, 200, 500, 1000, 2000] as const;

type QueryDraft = {
  statuses: NumberStatus[]; // empty = all
  search: string;
  name: string;
  region: string;
  email: string;
  prefix: string;
  countryCode: string;
  minLen: string;
  maxLen: string;
  salesperson: string;
  group: string;
  importDate: string;
  friendAddDate: string;
  progress: ProgressStage | "all";
  /** Filter by gender; empty = any */
  gender: ContactGender | "";
  /** Filter by import platform and/or friend-destination (clickable WA/TG tiles). */
  platform: Platform | "";
};

const EMPTY_QUERY: QueryDraft = {
  statuses: [],
  search: "",
  name: "",
  region: "",
  email: "",
  prefix: "",
  countryCode: "",
  minLen: "",
  maxLen: "",
  salesperson: "",
  group: "",
  importDate: "",
  friendAddDate: "",
  progress: "all",
  gender: "",
  platform: "",
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function queryActive(q: QueryDraft): boolean {
  return Boolean(
    q.statuses.length ||
      q.search.trim() ||
      q.name.trim() ||
      q.region.trim() ||
      q.email.trim() ||
      q.prefix.trim() ||
      q.countryCode.trim() ||
      q.minLen ||
      q.maxLen ||
      q.salesperson.trim() ||
      q.group.trim() ||
      q.importDate ||
      q.friendAddDate ||
      q.progress !== "all" ||
      q.gender ||
      q.platform,
  );
}

/** 筛选用：只留数字。勿用 normalizePhone——前缀/区号常短于 7 位会被整段丢弃。 */
function queryDigits(raw: string): string {
  return String(raw ?? "").replace(/\D/g, "");
}

function applyQuery(list: NumberRecord[], q: QueryDraft): NumberRecord[] {
  const normalizedSearch = queryDigits(q.search);
  const normalizedPrefix = queryDigits(q.prefix);
  const normalizedCountryCode = queryDigits(q.countryCode);
  const min = q.minLen ? Number(q.minLen) : undefined;
  const max = q.maxLen ? Number(q.maxLen) : undefined;
  const nameQ = q.name.trim().toLowerCase();
  const regionQ = q.region.trim().toLowerCase();
  const emailQ = q.email.trim().toLowerCase();
  const salesQ = q.salesperson.trim().toLowerCase();
  const groupQ = q.group.trim().toLowerCase();

  return list.filter((r) => {
    const st = r.status === "已添加" ? "已加未通过" : r.status;
    if (q.statuses.length && !q.statuses.includes(st)) return false;
    const phone = queryDigits(r.phoneNumber);
    if (normalizedSearch && !phone.includes(normalizedSearch)) return false;
    if (normalizedPrefix && !phone.startsWith(normalizedPrefix)) return false;
    if (normalizedCountryCode && !phone.startsWith(normalizedCountryCode)) return false;
    if (min !== undefined && phone.length < min) return false;
    if (max !== undefined && phone.length > max) return false;
    if (nameQ && !(r.name || "").toLowerCase().includes(nameQ)) return false;
    if (regionQ && !(r.region || "").toLowerCase().includes(regionQ)) return false;
    if (emailQ && !(r.email || "").toLowerCase().includes(emailQ)) return false;
    if (salesQ && !(r.salesperson || "").toLowerCase().includes(salesQ)) return false;
    if (groupQ && !(r.group || "").toLowerCase().includes(groupQ)) return false;
    if (q.importDate && r.importDate !== q.importDate) return false;
    if (q.friendAddDate && (r.friendAddDate || "") !== q.friendAddDate) return false;
    if (q.progress !== "all" && (r.progress || "无进展") !== q.progress) return false;
    if (q.gender) {
      if (q.gender === "未知") {
        if (r.gender && r.gender !== "未知") return false;
      } else if (r.gender !== q.gender) {
        return false;
      }
    }
    // Clickable platform tiles: match import channel OR friend-destination multi-select
    if (q.platform) {
      const dest = r.friendPlatforms?.length ? r.friendPlatforms : [];
      const hit = r.platform === q.platform || dest.includes(q.platform);
      if (!hit) return false;
    }
    return true;
  });
}

function queriesEqual(a: QueryDraft, b: QueryDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function ContactArchivePanel({ mode = "full", className }: ContactArchivePanelProps) {
  const toast = useToast();
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const diffARef = useRef<HTMLInputElement>(null);
  const diffBRef = useRef<HTMLInputElement>(null);

  const [list, setList] = useState<NumberRecord[]>(() => loadNumbers());
  const [platform, setPlatform] = useState<Platform>("WS");
  const [draft, setDraft] = useState<QueryDraft>(EMPTY_QUERY);
  const [applied, setApplied] = useState<QueryDraft>(EMPTY_QUERY);
  const [rawInput, setRawInput] = useState("");
  const [pageSize, setPageSize] = useState(mode === "full" ? 500 : 200);
  const [page, setPage] = useState(1);
  const [dragOver, setDragOver] = useState(false);
  const [diffResult, setDiffResult] = useState<{
    onlyA: string[];
    onlyB: string[];
    both: string[];
  } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(mode === "full");
  const [importSalesperson, setImportSalesperson] = useState("");
  const [importGroup, setImportGroup] = useState("");
  const [importDateOverride, setImportDateOverride] = useState("");
  const [newDateView, setNewDateView] = useState(todayIso());
  const [quotas, setQuotas] = useState<OpsQuota[]>(() => loadQuotas());
  const [quotaSales, setQuotaSales] = useState("");
  const [quotaPeriod, setQuotaPeriod] = useState<QuotaPeriod>("day");
  const [quotaAdds, setQuotaAdds] = useState("30");
  const [quotaDeals, setQuotaDeals] = useState("3");
  const [quotaSetBy, setQuotaSetBy] = useState<"self" | "manager">("self");
  const [reportDays, setReportDays] = useState("7");
  const [reportTpl, setReportTpl] = useState({
    adds: true,
    deals: true,
    intention: true,
    platforms: true,
    followUps: true,
  });
  const [reportFill, setReportFill] = useState({
    addsCount: "",
    dealsCount: "",
    intentionNote: "",
    platformNote: "",
    days: "1",
  });
  const [expandedPhone, setExpandedPhone] = useState<string | null>(null);
  const [deleteAudit, setDeleteAudit] = useState<NumberDeleteAuditBatch[]>(() => loadDeleteAudit());
  const [auditOnlyPending, setAuditOnlyPending] = useState(true);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [lastActor, setLastActor] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{
    action: DeleteAuditAction;
    records: NumberRecord[];
    phones: string[];
    successTitle: string;
    successDesc: string;
  } | null>(null);
  const [deleteActorDraft, setDeleteActorDraft] = useState("");
  const [deleteReasonDraft, setDeleteReasonDraft] = useState("");
  const [deleteReasonErr, setDeleteReasonErr] = useState(false);
  const [friendPlatFilter, setFriendPlatFilter] = useState<Platform[]>([]);
  const [exportChunk, setExportChunk] = useState<ExportChunkSize>(1000);

  useEffect(() => {
    saveNumbers(list);
  }, [list]);

  useEffect(() => {
    saveQuotas(quotas);
  }, [quotas]);

  useEffect(() => {
    saveDeleteAudit(deleteAudit);
  }, [deleteAudit]);

  const statusLabel = useCallback(
    (s: NumberStatus) => t(contactStatusKey(s === "已添加" ? "已加未通过" : s)),
    [t],
  );
  const progressLabel = useCallback(
    (p: ProgressStage | string) => t(contactProgressKey(p || "无进展")),
    [t],
  );

  const summarizeFilters = useCallback(
    (q: QueryDraft) => {
      const parts: string[] = [];
      if (q.statuses.length) parts.push(q.statuses.map((s) => statusLabel(s)).join("+"));
      if (q.search.trim()) parts.push(`q=${q.search.trim()}`);
      if (q.name.trim()) parts.push(`name=${q.name.trim()}`);
      if (q.region.trim()) parts.push(`region=${q.region.trim()}`);
      if (q.email.trim()) parts.push(`email=${q.email.trim()}`);
      if (q.salesperson.trim()) parts.push(`sales=${q.salesperson.trim()}`);
      if (q.group.trim()) parts.push(`group=${q.group.trim()}`);
      if (q.importDate) parts.push(`import=${q.importDate}`);
      if (q.friendAddDate) parts.push(`friend=${q.friendAddDate}`);
      if (q.progress !== "all") parts.push(`progress=${q.progress}`);
      if (q.gender) parts.push(`gender=${q.gender}`);
      if (q.platform) parts.push(`plat=${PLATFORM_LABEL[q.platform] || q.platform}`);
      return parts.join(" · ") || "—";
    },
    [statusLabel],
  );

  const openDeleteAudit = useCallback(
    (
      action: DeleteAuditAction,
      records: NumberRecord[],
      successTitle: string,
      successDesc: string,
    ) => {
      if (!records.length) return;
      setPendingDelete({
        action,
        records,
        phones: records.map((r) => r.phoneNumber),
        successTitle,
        successDesc,
      });
      setDeleteActorDraft(lastActor || importSalesperson || "");
      setDeleteReasonDraft("");
      setDeleteReasonErr(false);
    },
    [lastActor, importSalesperson],
  );

  const commitDeleteAudit = useCallback(() => {
    if (!pendingDelete) return;
    const reason = deleteReasonDraft.trim();
    if (!reason) {
      setDeleteReasonErr(true);
      toast.push({ kind: "error", title: t("contact.delete_need_reason") });
      return;
    }
    const actor = deleteActorDraft.trim() || lastActor || importSalesperson || "unknown";
    const drop = new Set(pendingDelete.phones);
    const nextAudit = appendDeleteAudit(deleteAudit, {
      action: pendingDelete.action,
      actor,
      reason,
      filterSummary: summarizeFilters(applied),
      records: pendingDelete.records,
    });
    if (!nextAudit) {
      toast.push({ kind: "error", title: t("contact.audit_write_fail") });
      return;
    }
    setLastActor(actor);
    setDeleteAudit(nextAudit);
    setList((prev) => prev.filter((r) => !drop.has(r.phoneNumber)));
    toast.success(pendingDelete.successTitle, pendingDelete.successDesc);
    setPendingDelete(null);
    setDeleteReasonDraft("");
    setDeleteReasonErr(false);
  }, [
    pendingDelete,
    deleteReasonDraft,
    deleteActorDraft,
    lastActor,
    importSalesperson,
    deleteAudit,
    applied,
    summarizeFilters,
    toast,
    t,
  ]);

  const hasActiveQuery = queryActive(applied);
  const draftDirty = !queriesEqual(draft, applied);

  /** Stats + table both use applied filter (empty filter = full pool). */
  const filteredRows = useMemo(() => applyQuery(list, applied), [list, applied]);

  const stats = useMemo(() => {
    const s: Record<string, number> = {
      total: filteredRows.length,
      pool: list.length,
      未添加: 0,
      已加未通过: 0,
      已通过: 0,
      空号: 0,
      无用: 0,
    };
    for (const r of filteredRows) {
      const st = r.status === "已添加" ? "已加未通过" : r.status;
      if (st in s) s[st]++;
    }
    return s;
  }, [filteredRows, list.length]);

  /** Extra breakdowns on filtered set: progress / sales / region */
  const filteredBreakdown = useMemo(() => {
    const byProgress: Record<string, number> = {};
    const bySales: Record<string, number> = {};
    const byRegion: Record<string, number> = {};
    for (const r of filteredRows) {
      const prog = r.progress || "无进展";
      byProgress[prog] = (byProgress[prog] || 0) + 1;
      const sales = (r.salesperson || "").trim() || "__none__";
      bySales[sales] = (bySales[sales] || 0) + 1;
      const region = (r.region || "").trim() || "__none__";
      byRegion[region] = (byRegion[region] || 0) + 1;
    }
    const top = (m: Record<string, number>, n = 8) =>
      Object.entries(m)
        .sort((a, b) => b[1] - a[1])
        .slice(0, n);
    return {
      progress: top(byProgress),
      sales: top(bySales),
      region: top(byRegion),
    };
  }, [filteredRows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageStart = (page - 1) * pageSize;
  const visibleRows = filteredRows.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    setPage(1);
  }, [applied, pageSize]);

  useEffect(() => {
    setPage((current) => Math.min(Math.max(1, current), totalPages));
  }, [totalPages]);

  const newOnDate = useMemo(
    () => countByImportDate(filteredRows, newDateView),
    [filteredRows, newDateView],
  );
  const newOnDateRows = useMemo(
    () => filteredRows.filter((r) => r.importDate === newDateView),
    [filteredRows, newDateView],
  );

  const today = todayIso();
  const dueFollowUps = useMemo(() => followUpsDue(filteredRows, today), [filteredRows, today]);

  const salespeople = useMemo(() => {
    const set = new Set<string>();
    for (const r of list) if (r.salesperson?.trim()) set.add(r.salesperson.trim());
    for (const q of quotas) if (q.salesperson.trim()) set.add(q.salesperson.trim());
    return Array.from(set).sort();
  }, [list, quotas]);

  const runSearch = useCallback(() => {
    setApplied({ ...draft, statuses: [...draft.statuses] });
    setPage(1);
    toast.push({
      kind: "info",
      title: t("contact.search_done"),
      desc: queryActive(draft) ? t("contact.search_done_filtered") : t("contact.search_done_all"),
    });
  }, [draft, toast, t]);

  const clearFilters = () => {
    setDraft(EMPTY_QUERY);
    setApplied(EMPTY_QUERY);
    setPage(1);
    toast.push({
      kind: "info",
      title: t("contact.filters_cleared"),
      desc: t("contact.filters_cleared_detail"),
    });
  };

  const friendStats = useMemo(() => friendAddStatsByPlatform(filteredRows), [filteredRows]);
  /** Import-channel counts (so bulk import is not all zeros on tiles). */
  const importStats = useMemo(() => {
    const out = {} as Record<Platform, number>;
    for (const p of Object.keys(PLATFORM_LABEL) as Platform[]) out[p] = 0;
    // Count against full pool for tiles; table still uses filteredRows
    for (const r of list) {
      if (r.platform in out) out[r.platform]++;
    }
    return out;
  }, [list]);
  const friendTotal = useMemo(
    () =>
      filteredRows.filter((r) =>
        isFriendAddedStatus(r.status === "已添加" ? "已加未通过" : r.status),
      ).length,
    [filteredRows],
  );
  const displayedFriendStats = useMemo(() => {
    if (!friendPlatFilter.length) return friendStats;
    const out = { ...friendStats };
    for (const p of Object.keys(out) as Platform[]) {
      if (!friendPlatFilter.includes(p)) out[p] = 0;
    }
    return out;
  }, [friendStats, friendPlatFilter]);

  /** Click a platform tile → filter table by that channel (toggle off if same). */
  const togglePlatformTile = useCallback(
    (p: Platform) => {
      const next = applied.platform === p ? "" : p;
      const q: QueryDraft = { ...draft, platform: next };
      setDraft(q);
      setApplied({ ...q, statuses: [...q.statuses] });
      setPage(1);
      // Keep friend-stat checkboxes in sync for visual feedback
      setFriendPlatFilter(next ? [next] : []);
      toast.success(
        next
          ? `${PLATFORM_LABEL[p]} · ${t("contact.platform_filter_on")}`
          : t("contact.platform_filter_off"),
        next
          ? tf(t("contact.platform_filter_detail"), {
              importN: importStats[p],
              friendN: friendStats[p],
            })
          : t("contact.filters_cleared_detail"),
      );
    },
    [applied.platform, draft, toast, t, importStats, friendStats],
  );

  const auditPending = useMemo(() => pendingAuditStats(deleteAudit), [deleteAudit]);
  const visibleAudit = useMemo(
    () => (auditOnlyPending ? deleteAudit.filter((b) => b.review === "pending") : deleteAudit),
    [deleteAudit, auditOnlyPending],
  );

  const toggleStatus = (s: NumberStatus) => {
    setDraft((d) => {
      const has = d.statuses.includes(s);
      return {
        ...d,
        statuses: has ? d.statuses.filter((x) => x !== s) : [...d.statuses, s],
      };
    });
  };

  const doImport = useCallback(
    (
      rows:
        | {
            phoneNumber: string;
            name?: string;
            region?: string;
            email?: string;
            gender?: "男" | "女" | "未知";
            birthDate?: string;
          }[]
        | string[],
    ) => {
      const { records, result } = importAndFilter(list, rows, platform, {
        defaultSalesperson: importSalesperson || undefined,
        defaultGroup: importGroup || undefined,
        importDate: importDateOverride || undefined,
      });
      setList(records);
      toast.success(
        t("contact.import_done"),
        tf(t("contact.import_done_detail"), {
          inserted: result.inserted,
          dup: result.duplicatesSkipped,
          skip: result.blacklistedSkipped,
        }),
      );
      setRawInput("");
    },
    [list, platform, toast, importSalesperson, importGroup, importDateOverride, t],
  );

  const doSmartImportText = (text: string) => {
    const extracted = extractPhonesFromText(text);
    if (!extracted.length) {
      doImport(text.split(/\r?\n/));
      return;
    }
    doImport(
      extracted.map((e) => ({
        phoneNumber: e.phoneNumber,
        name: e.name,
        region: e.region,
        email: e.email,
        gender: e.gender,
        birthDate: e.birthDate,
      })),
    );
  };

  const importFiles = async (files: FileList | File[] | null) => {
    if (!files || !files.length) return;
    const { phones, errors } = await extractPhonesFromFiles(files);
    if (phones.length) {
      doImport(
        phones.map((p) => ({
          phoneNumber: p.phoneNumber,
          name: p.name,
          region: p.region,
          email: p.email,
          gender: p.gender,
          birthDate: p.birthDate,
        })),
      );
    } else if (!errors.length) {
      toast.push({
        kind: "info",
        title: t("contact.import_none"),
        desc: t("contact.import_none_detail"),
      });
    }
    for (const e of errors) {
      toast.push({ kind: "error", title: tf(t("contact.import_fail"), { name: e.name }), desc: e.message });
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    await importFiles(e.dataTransfer.files);
  };

  const exportCsv = async () => {
    const rows = hasActiveQuery ? filteredRows : list;
    if (!rows.length) return;
    const day = new Date().toISOString().slice(0, 10);
    const parts = chunkRows(rows, exportChunk);
    const files = parts.map((chunk, i) => ({
      filename:
        parts.length === 1
          ? `shuogpt-contacts-${day}.csv`
          : `shuogpt-contacts-${day}-part${i + 1}of${parts.length}.csv`,
      content: exportNumbersAsCsv(chunk),
      mime: "text/csv;charset=utf-8",
    }));
    await downloadTextFilesSequential(files);
    toast.success(
      t("contact.exported") + " CSV",
      tf(t("contact.exported_volumes"), {
        parts: parts.length,
        n: rows.length,
        size: exportChunk,
      }),
    );
  };

  const exportTxt = async () => {
    const rows = hasActiveQuery ? filteredRows : list;
    if (!rows.length) return;
    const day = new Date().toISOString().slice(0, 10);
    const parts = chunkRows(rows, exportChunk);
    const files = parts.map((chunk, i) => ({
      filename:
        parts.length === 1
          ? `shuogpt-phones-${day}.txt`
          : `shuogpt-phones-${day}-part${i + 1}of${parts.length}.txt`,
      content: exportNumbersAsTxt(chunk.map((r) => r.phoneNumber)),
    }));
    await downloadTextFilesSequential(files);
    toast.success(
      t("contact.exported") + " TXT",
      tf(t("contact.exported_volumes"), {
        parts: parts.length,
        n: rows.length,
        size: exportChunk,
      }),
    );
  };

  /** Delete only rows matching current applied filter (筛出的) — audited. */
  const deleteMatched = () => {
    if (!hasActiveQuery) {
      toast.push({
        kind: "info",
        title: t("contact.need_search"),
        desc: t("contact.need_search_delete"),
      });
      return;
    }
    const rows = filteredRows.slice();
    if (!rows.length) return;
    openDeleteAudit(
      "delete_matched",
      rows,
      t("contact.deleted_matched"),
      tf(t("contact.rows_n"), { n: rows.length }),
    );
  };

  /** Delete rows NOT matching filter — audited. */
  const deleteExcluded = () => {
    if (!hasActiveQuery) {
      toast.push({
        kind: "info",
        title: t("contact.need_search"),
        desc: t("contact.need_search_exclude"),
      });
      return;
    }
    const keep = new Set(filteredRows.map((r) => r.phoneNumber));
    const removed = list.filter((r) => !keep.has(r.phoneNumber));
    if (!removed.length) {
      toast.push({
        kind: "info",
        title: t("contact.no_excluded"),
        desc: t("contact.no_excluded_detail"),
      });
      return;
    }
    openDeleteAudit(
      "delete_excluded",
      removed,
      t("contact.deleted_excluded"),
      tf(t("contact.rows_n"), { n: removed.length }),
    );
  };

  const deleteSingle = (row: NumberRecord) => {
    openDeleteAudit("single", [row], t("contact.deleted_matched"), "1");
  };

  const runDiffFiles = async (a: File | null, b: File | null) => {
    if (!a || !b) {
      toast.push({ kind: "info", title: t("contact.diff_need_files"), desc: t("contact.diff_need_files_detail") });
      return;
    }
    const ra = await extractPhonesFromFiles([a]);
    const rb = await extractPhonesFromFiles([b]);
    const diff = diffPhoneLists(
      ra.phones.map((p) => p.phoneNumber),
      rb.phones.map((p) => p.phoneNumber),
    );
    setDiffResult(diff);
    toast.success(
      t("contact.diff_done"),
      `${t("contact.diff_only_a")} ${diff.onlyA.length} · ${t("contact.diff_only_b")} ${diff.onlyB.length} · ${t("contact.diff_both")} ${diff.both.length}`,
    );
  };

  const patchRow = (phone: string, patch: Partial<NumberRecord>) => {
    setList((prev) => updateNumberFields(prev, phone, patch));
  };

  const saveQuota = () => {
    const sp = quotaSales.trim() || "salesperson";
    const next = upsertQuota(quotas, {
      salesperson: sp,
      period: quotaPeriod,
      targetAdds: Math.max(0, Number(quotaAdds) || 0),
      targetDeals: Math.max(0, Number(quotaDeals) || 0),
      setBy: quotaSetBy,
    });
    setQuotas(next);
    toast.success(
      t("contact.quota_saved"),
      `${sp} · ${periodLabel(quotaPeriod)}`,
    );
  };

  const periodLabel = (p: QuotaPeriod) =>
    p === "day" ? t("contact.quota_day") : p === "week" ? t("contact.quota_week") : t("contact.quota_month");

  const generateReportText = () => {
    const days = Math.max(1, Number(reportDays) || 7);
    const unassignedLabel = t("contact.report_doc_unassigned");
    const lines: string[] = [
      t("contact.report_doc_title").replace("{date}", today),
      t("contact.report_doc_window").replace("{days}", String(days)),
      "—".repeat(24),
    ];
    if (reportTpl.adds) {
      lines.push(
        t("contact.report_doc_adds_line")
          .replace("{filled}", reportFill.addsCount || "—")
          .replace("{total}", String(stats.已加未通过 + stats.已通过)),
      );
    }
    if (reportTpl.deals) {
      lines.push(
        t("contact.report_doc_deals_line")
          .replace("{filled}", reportFill.dealsCount || "—")
          .replace(
            "{total}",
            String(list.filter((r) => r.closedDeal || r.progress === "已成交").length),
          ),
      );
    }
    if (reportTpl.intention) {
      lines.push(t("contact.report_doc_intention_line").replace("{note}", reportFill.intentionNote || "—"));
    }
    if (reportTpl.platforms) {
      lines.push(t("contact.report_doc_platform_line").replace("{note}", reportFill.platformNote || "—"));
    }
    if (reportTpl.followUps) {
      lines.push(t("contact.report_doc_followups_line").replace("{count}", String(dueFollowUps.length)));
    }
    lines.push(t("contact.report_doc_workdays_line").replace("{days}", reportFill.days || "1"));
    lines.push("");
    lines.push(t("contact.report_doc_by_sales"));
    const people = salespeople.length ? salespeople : ["（未分配）"];
    for (const sp of people) {
      const key = sp === "（未分配）" ? "" : sp;
      const day = progressInPeriod(list, key || "all", "day");
      const week = progressInPeriod(list, key === "" ? "all" : key, "week");
      const month = progressInPeriod(list, key === "" ? "all" : key, "month");
      const qDay = quotas.find((q) => q.salesperson === (key || sp) && q.period === "day");
      const pct = (n: number, t?: number) =>
        t && t > 0 ? `${Math.min(999, Math.round((n / t) * 100))}%` : "—";
      lines.push(
        t("contact.report_doc_sales_line")
          .replace("{name}", sp === "（未分配）" ? unassignedLabel : sp || unassignedLabel)
          .replace(
            "{quota}",
            qDay ? `/${qDay.targetAdds}(${pct(day.adds, qDay.targetAdds)})` : "",
          )
          .replace("{dayAdds}", String(day.adds))
          .replace("{weekAdds}", String(week.adds))
          .replace("{monthAdds}", String(month.adds))
          .replace("{dayDeals}", String(day.deals)),
      );
    }
    const text = lines.join("\n");
    downloadTextFile(`shuogpt-report-${today}.txt`, text);
    toast.success(t("contact.report_done"), t("contact.report_done_detail"));
  };

  return (
    <div className={cn("flex flex-col gap-4", className)} data-testid="contact-archive-panel">
      {/* 使用说明 */}
      <div className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-[12.5px] leading-relaxed text-muted-foreground">
        <b className="text-foreground">{t("contact.usage_title")}</b>
        <p className="mt-1 font-medium text-foreground/90">{t("contact.usage_beta")}</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>{t("contact.usage_import")}</li>
          <li>{t("contact.usage_filter")}</li>
          <li>{t("contact.usage_new")}</li>
          <li>{t("contact.usage_follow")}</li>
          <li>{t("contact.usage_delete")}</li>
          <li>{t("contact.usage_quota")}</li>
        </ol>
        <ul className="mt-2 list-disc space-y-0.5 pl-4">
          <li>{t("contact.usage_path")}</li>
        </ul>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PHONE_IMPORT_FORMAT_GROUPS.map((g) => (
            <span
              key={g.label}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-foreground"
              title={g.exts.join(" ")}
            >
              <Layers className="h-3 w-3 text-primary" />
              {g.label}
              <span className="text-muted-foreground">{g.exts.slice(0, 4).join(" ")}</span>
            </span>
          ))}
        </div>
      </div>

      {/* stats — always on filtered hits (full pool when no filter applied) */}
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 font-semibold",
              hasActiveQuery
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-muted/40 text-muted-foreground",
            )}
          >
            {hasActiveQuery ? t("contact.stat.scope_filtered") : t("contact.stat.scope_pool")}
          </span>
          {hasActiveQuery && (
            <span className="text-muted-foreground">
              {tf(t("contact.stat.pool_total"), { n: stats.pool })}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label={t("contact.stat.total")} value={stats.total} />
          <Stat label={t("contact.stat.not_added")} value={stats.未添加} tone="text-primary" />
          <Stat
            label={t("contact.stat.pending")}
            value={stats.已加未通过}
            tone="text-warning"
          />
          <Stat
            label={t("contact.stat.accepted")}
            value={stats.已通过}
            tone="text-success dark:text-success"
          />
          <Stat label={t("contact.stat.empty")} value={stats.空号} tone="text-muted-foreground" />
          <Stat
            label={t("contact.stat.junk")}
            value={stats.无用}
            tone="text-destructive dark:text-destructive"
          />
        </div>
      </div>

      {/* 筛选内细分：进展 / 业务员 / 地区 */}
      <div className="panel p-4">
        <div className="mb-2 text-[14.5px] font-bold">{t("contact.stat.breakdown")}</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <BreakdownList
            title={t("contact.stat.by_progress")}
            rows={filteredBreakdown.progress.map(([k, v]) => [
              k === "无进展" || PROGRESS_OPTIONS.includes(k as ProgressStage)
                ? progressLabel(k)
                : k,
              v,
            ])}
          />
          <BreakdownList
            title={t("contact.stat.by_sales")}
            rows={filteredBreakdown.sales.map(([k, v]) => [
              k === "__none__" ? t("contact.stat.unassigned") : k,
              v,
            ])}
          />
          <BreakdownList
            title={t("contact.stat.by_region")}
            rows={filteredBreakdown.region.map(([k, v]) => [
              k === "__none__" ? t("contact.stat.unknown_region") : k,
              v,
            ])}
          />
        </div>
      </div>

      {/* 加好友去向统计（筛选内） */}
      <div className="panel p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[14.5px] font-bold">
            <ClipboardList className="h-4 w-4 text-primary" /> {t("contact.friend_stats_title")}
          </div>
          <span className="rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 text-[12px] font-semibold text-primary">
            {t("contact.friend_stats_total")}: {friendTotal}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {hasActiveQuery ? t("contact.stat.scope_filtered") : t("contact.stat.scope_pool")}
          </span>
        </div>
        <p className="mb-2 text-[12.5px] text-muted-foreground">{t("contact.friend_stats_hint")}</p>
        <div className="mb-2 text-[12px] font-semibold text-muted-foreground">
          {t("contact.friend_filter_platforms")}
          {applied.platform ? (
            <span className="ml-2 text-primary">
              · {PLATFORM_LABEL[applied.platform]} {t("contact.platform_filter_active")}
            </span>
          ) : null}
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {WIRED_PLATFORMS.map((p) => {
            const on = applied.platform === p || friendPlatFilter.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePlatformTile(p)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] font-semibold transition",
                  on
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border bg-background hover:border-primary/40",
                )}
              >
                {PLATFORM_LABEL[p]}
                <span className="tabular-nums text-muted-foreground">
                  {importStats[p]}/{friendPlatFilter.length ? displayedFriendStats[p] : friendStats[p]}
                </span>
              </button>
            );
          })}
          {applied.platform ? (
            <button
              type="button"
              onClick={() => togglePlatformTile(applied.platform as Platform)}
              className="rounded-md border border-border px-2 py-1 text-[12px] text-muted-foreground hover:text-foreground"
            >
              {t("contact.platform_filter_clear")}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {WIRED_PLATFORMS.map((p) => {
            const active = applied.platform === p;
            const friendN = friendPlatFilter.length ? displayedFriendStats[p] : friendStats[p];
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePlatformTile(p)}
                title={t("contact.platform_tile_hint")}
                className={cn(
                  "rounded-lg border px-2 py-2 text-center transition",
                  active
                    ? "border-primary bg-primary/15 ring-1 ring-primary/40"
                    : "border-border bg-muted/20 hover:border-primary/50 hover:bg-primary/5",
                )}
              >
                <div className={cn("text-[11px] font-semibold", active ? "text-primary" : "text-muted-foreground")}>
                  {PLATFORM_LABEL[p]}
                </div>
                <div className="text-lg font-bold tabular-nums text-foreground">{importStats[p]}</div>
                <div className="text-[10px] text-muted-foreground">
                  {t("contact.stat_import_short")} · {t("contact.stat_friend_short")} {friendN}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 新增按日 — 两行网格：标签齐顶、控件统一 h-9 */}
      <div className="panel-sidebar p-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="flex h-9 items-center gap-1.5 self-end text-[14.5px] font-bold text-sidebar-foreground">
            <UserPlus className="h-4 w-4 shrink-0 text-primary" />
            {t("contact.new_by_day")}
          </div>

          <div className="grid grid-cols-[auto_auto_auto] items-end gap-x-3 gap-y-1">
            <span className="text-[11px] font-medium leading-none text-muted-foreground">
              {t("contact.pick_date")}
            </span>
            <span className="text-[11px] font-medium leading-none text-muted-foreground">
              {t("contact.new_count")}
            </span>
            <span className="text-[11px] leading-none text-transparent select-none" aria-hidden>
              ·
            </span>

            <input
              type="date"
              value={newDateView}
              onChange={(e) => setNewDateView(e.target.value)}
              className="box-border h-9 w-[10.75rem] rounded-md border border-sidebar-border bg-background px-2 text-[13px] leading-none text-foreground"
            />
            <div className="box-border flex h-9 w-[4.75rem] items-center justify-center rounded-md border border-sidebar-border bg-background">
              <span className="text-[15px] font-bold tabular-nums leading-none text-primary">{newOnDate}</span>
            </div>
            <button
              type="button"
              className="box-border inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-md border border-primary/40 bg-primary/10 px-3 text-[12.5px] font-semibold leading-none text-primary hover:bg-primary/15"
              onClick={() => {
                const q: QueryDraft = {
                  ...EMPTY_QUERY,
                  importDate: newDateView,
                  platform: draft.platform,
                };
                setDraft(q);
                setApplied({ ...q, statuses: [] });
                setPage(1);
                toast.success(
                  t("contact.show_day_new"),
                  `${newDateView} · ${tf(t("contact.rows_n"), { n: newOnDate })}`,
                );
                requestAnimationFrame(() => {
                  document
                    .querySelector('[data-testid="contact-search-submit"]')
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                });
              }}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" /> {t("contact.show_day_new")}
            </button>
          </div>

          <span className="flex h-9 max-w-full items-center self-end truncate text-[12px] text-muted-foreground">
            {tf(t("contact.preview_prefix"), { n: Math.min(5, newOnDateRows.length) })}
            {newOnDateRows
              .slice(0, 5)
              .map((r) => r.phoneNumber)
              .join(" · ") || t("contact.dash")}
          </span>
        </div>
      </div>

      {/* 回访提醒 */}
      {dueFollowUps.length > 0 && (
        <div className="rounded-xl border border-warning/45 bg-warning/12 px-3 py-2 text-[12.5px]">
          <div className="flex items-center gap-1.5 font-bold text-warning">
            <Bell className="h-4 w-4" /> {t("contact.followup_title")} · {dueFollowUps.length}
          </div>
          <ul className="mt-1 max-h-24 overflow-auto pl-1 text-muted-foreground">
            {dueFollowUps.slice(0, 12).map((r) => (
              <li key={r.phoneNumber}>
                <span className="font-mono text-foreground">{r.phoneNumber}</span>
                {r.name ? ` · ${r.name}` : ""} · {t("contact.followup_date")} {r.nextFollowUp}
                {r.salesperson ? ` · ${r.salesperson}` : ""}
              </li>
            ))}
            {dueFollowUps.length > 12 && (
              <li>{tf(t("contact.more_n"), { n: dueFollowUps.length - 12 })}</li>
            )}
          </ul>
        </div>
      )}

      {/* import */}
      <div
        className={cn(
          "panel p-4 transition-colors",
          dragOver && "border-primary bg-primary/5",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[14.5px] font-bold">
            <Phone className="h-4 w-4 text-primary" /> {t("contact.import_title")}
          </div>
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as Platform)}
            className="rounded-md border border-border bg-background px-2 py-1 text-[12.5px]"
          >
            {WIRED_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_LABEL[p]}
              </option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={PHONE_IMPORT_ACCEPT}
            className="hidden"
            onChange={(e) => {
              void importFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] font-semibold hover:border-primary/50"
          >
            <Upload className="h-3.5 w-3.5" /> {t("contact.import_files")}
          </button>
          <span className="text-[12px] text-muted-foreground">{t("contact.import_hint")}</span>
        </div>
        <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="text-[12px] text-muted-foreground">
            {t("contact.import_sales")}
            <input
              value={importSalesperson}
              onChange={(e) => setImportSalesperson(e.target.value)}
              placeholder={t("contact.placeholder.sales")}
              className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
            />
          </label>
          <label className="text-[12px] text-muted-foreground">
            {t("contact.import_group")}
            <input
              value={importGroup}
              onChange={(e) => setImportGroup(e.target.value)}
              placeholder={t("contact.placeholder.group")}
              className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
            />
          </label>
          <label className="text-[12px] text-muted-foreground">
            {t("contact.import_date")}
            <input
              type="date"
              value={importDateOverride}
              onChange={(e) => setImportDateOverride(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
            />
          </label>
        </div>
        <textarea
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          rows={mode === "full" ? 5 : 4}
          placeholder={t("contact.import_placeholder")}
          data-testid="contact-import-textarea"
          className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[13px] outline-none focus:border-primary"
        />
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={!rawInput.trim()}
            onClick={() => doSmartImportText(rawInput)}
            data-testid="contact-import-submit"
            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-[13px] font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> {t("contact.import_submit")}
          </button>
        </div>
      </div>

      {/* query + table */}
      <div className="panel flex flex-col p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {NUMBER_STATUS_OPTIONS.map((f) => {
              const on = draft.statuses.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleStatus(f)}
                  title={t("contact.start_search")}
                  className={cn(
                    "rounded-md border px-2 py-1 text-[12px] font-semibold",
                    on
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border bg-background hover:border-border-strong",
                  )}
                >
                  {statusLabel(f)}
                </button>
              );
            })}
            {draft.statuses.length > 0 && (
              <button
                type="button"
                className="rounded-md border border-border px-2 py-1 text-[12px] text-muted-foreground"
                onClick={() => setDraft((d) => ({ ...d, statuses: [] }))}
              >
                {t("contact.status_any")}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
          >
            <Filter className="h-3.5 w-3.5" /> {showAdvanced ? t("contact.advanced_hide") : t("contact.advanced")}
          </button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={draft.search}
              onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runSearch();
                }
              }}
              placeholder={t("contact.search_phone")}
              className="rounded-md border border-border bg-background py-1 pl-7 pr-2 text-[13px]"
            />
          </div>
          <button
            type="button"
            onClick={runSearch}
            data-testid="contact-search-submit"
            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90"
          >
            <Search className="h-3.5 w-3.5" /> {t("contact.start_search")}
          </button>
          <button
            type="button"
            onClick={clearFilters}
            data-testid="contact-clear-filters"
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
          >
            <Eraser className="h-3.5 w-3.5" /> {t("contact.clear_filters")}
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <label
              className="mr-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground"
              title={tf(t("contact.export_chunk_tip"), { max: EXPORT_CHUNK_MAX })}
            >
              {t("contact.export_chunk")}
              <select
                value={
                  (EXPORT_CHUNK_OPTIONS as readonly number[]).includes(exportChunk)
                    ? String(exportChunk)
                    : "custom"
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "custom") {
                    setExportChunk(clampExportChunkSize(exportChunk));
                    return;
                  }
                  setExportChunk(clampExportChunkSize(Number(v)));
                }}
                className="rounded-md border border-border bg-background px-1.5 py-1 text-[12px] font-semibold text-foreground"
              >
                {EXPORT_CHUNK_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
                <option value="custom">{t("contact.export_chunk_custom")}</option>
              </select>
              <input
                type="number"
                min={1}
                max={EXPORT_CHUNK_MAX}
                value={exportChunk}
                onChange={(e) => setExportChunk(clampExportChunkSize(Number(e.target.value) || 1))}
                className="w-[4.5rem] rounded-md border border-border bg-background px-1.5 py-1 text-[12px] font-semibold text-foreground tabular-nums"
                title={tf(t("contact.export_chunk_custom_tip"), { max: EXPORT_CHUNK_MAX })}
                aria-label={t("contact.export_chunk_custom")}
              />
            </label>
            <button
              type="button"
              onClick={() => void exportCsv()}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => void exportTxt()}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
            >
              <Download className="h-3.5 w-3.5" /> TXT
            </button>
            <button
              type="button"
              onClick={deleteMatched}
              className="inline-flex items-center gap-1 rounded-md border border-destructive/30 px-2 py-1 text-[12px] font-semibold text-destructive"
              title={t("contact.delete_matched_tip")}
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("contact.delete_matched")}
            </button>
            <button
              type="button"
              onClick={deleteExcluded}
              className="inline-flex items-center gap-1 rounded-md border border-warning/45 px-2 py-1 text-[12px] font-semibold text-warning"
              title={t("contact.delete_excluded_tip")}
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("contact.delete_excluded")}
            </button>
          </div>
        </div>

        {draftDirty && (
          <div className="mb-2 text-[12px] font-medium text-warning">
            {t("contact.draft_dirty")}
          </div>
        )}

        {showAdvanced && (
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.name")}
              <input
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder={t("contact.placeholder.fuzzy")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.region")}
              <input
                value={draft.region}
                onChange={(e) => setDraft((d) => ({ ...d, region: e.target.value }))}
                placeholder={t("contact.placeholder.city")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.email")}
              <input
                value={draft.email}
                onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                placeholder={t("contact.placeholder.email")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.gender")}
              <select
                value={draft.gender}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, gender: e.target.value as ContactGender | "" }))
                }
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              >
                <option value="">{t("contact.gender.any")}</option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {t(`contact.gender.${g}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.sales")}
              <input
                value={draft.salesperson}
                onChange={(e) => setDraft((d) => ({ ...d, salesperson: e.target.value }))}
                list="contact-sales-list"
                placeholder={t("contact.field.sales")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
              <datalist id="contact-sales-list">
                {salespeople.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.group")}
              <input
                value={draft.group}
                onChange={(e) => setDraft((d) => ({ ...d, group: e.target.value }))}
                placeholder={t("contact.field.group")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.prefix")}
              <input
                value={draft.prefix}
                onChange={(e) => setDraft((d) => ({ ...d, prefix: e.target.value }))}
                placeholder={t("contact.placeholder.prefix")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.cc")}
              <input
                value={draft.countryCode}
                onChange={(e) => setDraft((d) => ({ ...d, countryCode: e.target.value }))}
                placeholder={t("contact.placeholder.cc")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.min_len")}
              <input
                value={draft.minLen}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, minLen: e.target.value.replace(/\D/g, "") }))
                }
                placeholder={t("contact.placeholder.min_len")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.max_len")}
              <input
                value={draft.maxLen}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, maxLen: e.target.value.replace(/\D/g, "") }))
                }
                placeholder={t("contact.placeholder.max_len")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.import_date")}
              <input
                type="date"
                value={draft.importDate}
                onChange={(e) => setDraft((d) => ({ ...d, importDate: e.target.value }))}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.friend_date")}
              <input
                type="date"
                value={draft.friendAddDate}
                onChange={(e) => setDraft((d) => ({ ...d, friendAddDate: e.target.value }))}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.progress")}
              <select
                value={draft.progress}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    progress: e.target.value as ProgressStage | "all",
                  }))
                }
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              >
                <option value="all">{t("contact.all")}</option>
                {PROGRESS_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {progressLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[12px] text-muted-foreground sm:col-span-2">
              {t("contact.field.page_size")}
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                data-testid="contact-page-size"
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              >
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {tf(t("contact.rows_n"), { n })}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end text-[12px] text-muted-foreground sm:col-span-2">
              <FileSearch className="mr-1 h-3.5 w-3.5" />
              {tf(t("contact.hit_summary"), { hit: filteredRows.length, page: visibleRows.length, total: list.length })}
            </div>
          </div>
        )}

        <div
          className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/25 px-2 py-1.5 text-[12px] text-muted-foreground"
          data-testid="contact-pagination"
        >
          <span>
            {tf(t("contact.pagination"), { page, pages: totalPages, n: visibleRows.length, hit: filteredRows.length })}
            {hasActiveQuery ? t("contact.filtered") : t("contact.full_pool")}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(1)}
              data-testid="contact-page-first"
              className="rounded border border-border px-2 py-1 font-semibold disabled:opacity-40"
            >
              {t("contact.page_first")}
            </button>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              data-testid="contact-page-prev"
              className="rounded border border-border px-2 py-1 font-semibold disabled:opacity-40"
            >
              {t("contact.page_prev")}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              data-testid="contact-page-next"
              className="rounded border border-border px-2 py-1 font-semibold disabled:opacity-40"
            >
              {t("contact.page_next")}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
              data-testid="contact-page-last"
              className="rounded border border-border px-2 py-1 font-semibold disabled:opacity-40"
            >
              {t("contact.page_last")}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-[13px]">
            <thead className="text-left text-[12px] text-muted-foreground">
              <tr>
                <th className="pb-2">{t("contact.col.phone")}</th>
                <th className="pb-2">{t("contact.col.name")}</th>
                <th className="pb-2">{t("contact.col.gender")}</th>
                <th className="pb-2">{t("contact.col.age")}</th>
                <th className="pb-2">{t("contact.col.region")}</th>
                <th className="pb-2">{t("contact.col.status")}</th>
                <th className="pb-2">{t("contact.col.sales")}</th>
                <th className="pb-2">{t("contact.col.progress")}</th>
                <th className="pb-2">{t("contact.col.import")}</th>
                <th className="pb-2 text-right">{t("contact.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => {
                const open = expandedPhone === r.phoneNumber;
                const age = displayAgeYears(r.birthDate);
                return (
                  <Fragment key={r.phoneNumber}>
                    <tr className="border-t border-border" data-testid="contact-row">
                      <td className="py-1.5 font-mono">{r.phoneNumber}</td>
                      <td className="py-1.5">{r.name || t("contact.dash")}</td>
                      <td className="py-1.5">
                        {r.gender ? t(`contact.gender.${r.gender}`) : t("contact.dash")}
                      </td>
                      <td className="py-1.5 tabular-nums">
                        {age !== undefined ? age : t("contact.dash")}
                      </td>
                      <td className="py-1.5">{r.region || t("contact.dash")}</td>
                      <td className="py-1.5">
                        <select
                          value={r.status === "已添加" ? "已加未通过" : r.status}
                          onChange={(e) =>
                            setList((prev) =>
                              updateNumberStatus(
                                prev,
                                r.phoneNumber,
                                e.target.value as NumberStatus,
                              ),
                            )
                          }
                          className="max-w-[9rem] rounded border border-border bg-background px-1.5 py-0.5 text-[12px]"
                        >
                          {NUMBER_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {statusLabel(st)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 text-[12px]">{r.salesperson || t("contact.dash")}</td>
                      <td className="py-1.5 text-[12px]">{progressLabel(r.progress || "无进展")}</td>
                      <td className="py-1.5 text-muted-foreground">{r.importDate}</td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPhone((p) => (p === r.phoneNumber ? null : r.phoneNumber))
                          }
                          className="mr-1 rounded px-1.5 py-0.5 text-[12px] font-semibold text-primary hover:bg-primary/10"
                        >
                          {open ? t("contact.collapse") : t("contact.edit")}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSingle(r)}
                          className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-t border-border/60 bg-muted/20">
                        <td colSpan={10} className="px-2 py-3">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <Field
                              label={t("contact.field.name")}
                              value={r.name || ""}
                              onChange={(v) => patchRow(r.phoneNumber, { name: v })}
                            />
                            <label className="text-[12px] text-muted-foreground">
                              {t("contact.field.gender")}
                              <select
                                value={r.gender || ""}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  patchRow(r.phoneNumber, {
                                    gender: v ? (v as ContactGender) : undefined,
                                  });
                                }}
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              >
                                <option value="">{t("contact.dash")}</option>
                                {GENDER_OPTIONS.map((g) => (
                                  <option key={g} value={g}>
                                    {t(`contact.gender.${g}`)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="text-[12px] text-muted-foreground">
                              {t("contact.field.birth")}
                              <input
                                value={r.birthDate || ""}
                                onChange={(e) =>
                                  patchRow(r.phoneNumber, {
                                    birthDate: e.target.value.trim() || undefined,
                                  })
                                }
                                onBlur={(e) => {
                                  const next = normalizeBirthDateInput(e.target.value);
                                  patchRow(r.phoneNumber, { birthDate: next });
                                }}
                                placeholder="1990 / 1990-05-01"
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
                              />
                              <span className="mt-0.5 block text-[10px] text-muted-foreground">
                                {t("contact.field.birth_hint")}
                                {age !== undefined ? ` · ${t("contact.field.age")} ${age}` : ""}
                              </span>
                            </label>
                            <Field
                              label={t("contact.field.region")}
                              value={r.region || ""}
                              onChange={(v) => patchRow(r.phoneNumber, { region: v })}
                            />
                            <Field
                              label={t("contact.field.email")}
                              value={r.email || ""}
                              onChange={(v) => patchRow(r.phoneNumber, { email: v })}
                            />
                            <Field
                              label={t("contact.field.sales")}
                              value={r.salesperson || ""}
                              onChange={(v) => patchRow(r.phoneNumber, { salesperson: v })}
                            />
                            <Field
                              label={t("contact.field.group")}
                              value={r.group || ""}
                              onChange={(v) => patchRow(r.phoneNumber, { group: v })}
                            />
                            <label className="text-[12px] text-muted-foreground">
                              {t("contact.field.progress")}
                              <select
                                value={r.progress || "无进展"}
                                onChange={(e) =>
                                  patchRow(r.phoneNumber, {
                                    progress: e.target.value as ProgressStage,
                                    closedDeal: e.target.value === "已成交",
                                  })
                                }
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              >
                                {PROGRESS_OPTIONS.map((p) => (
                                  <option key={p} value={p}>
                                    {progressLabel(p)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="text-[12px] text-muted-foreground">
                              {t("contact.field.friend_date")}
                              <input
                                type="date"
                                value={r.friendAddDate || ""}
                                onChange={(e) =>
                                  patchRow(r.phoneNumber, { friendAddDate: e.target.value || undefined })
                                }
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              />
                            </label>
                            <label className="text-[12px] text-muted-foreground">
                              {t("contact.followup_date")}
                              <input
                                type="date"
                                value={r.nextFollowUp || ""}
                                onChange={(e) =>
                                  patchRow(r.phoneNumber, { nextFollowUp: e.target.value || undefined })
                                }
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              />
                            </label>
                            <div className="col-span-2 text-[12px] text-muted-foreground sm:col-span-4">
                              <div className="mb-1 font-semibold">{t("contact.field.friend_platforms")}</div>
                              <p className="mb-1.5 text-[11px] text-muted-foreground">
                                {t("contact.field.friend_platforms_hint")}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {WIRED_PLATFORMS.map((p) => {
                                  const checked = (r.friendPlatforms || []).includes(p);
                                  return (
                                    <button
                                      key={p}
                                      type="button"
                                      onClick={() => {
                                        const cur = new Set(r.friendPlatforms || []);
                                        if (cur.has(p)) cur.delete(p);
                                        else cur.add(p);
                                        const arr = Array.from(cur) as Platform[];
                                        setList((prev) => {
                                          let next = prev;
                                          // First friend-platform mark → promote status so stats update
                                          if (
                                            arr.length &&
                                            (r.status === "未添加" || !r.status)
                                          ) {
                                            next = updateNumberStatus(
                                              next,
                                              r.phoneNumber,
                                              "已加未通过",
                                            );
                                          }
                                          return updateNumberFields(next, r.phoneNumber, {
                                            friendPlatforms: arr.length ? arr : undefined,
                                            friendAddDate:
                                              r.friendAddDate ||
                                              (arr.length ? todayIso() : r.friendAddDate),
                                          });
                                        });
                                        toast.success(
                                          checked
                                            ? `${PLATFORM_LABEL[p]} · ${t("contact.friend_plat_off")}`
                                            : `${PLATFORM_LABEL[p]} · ${t("contact.friend_plat_on")}`,
                                          r.phoneNumber,
                                        );
                                      }}
                                      className={cn(
                                        "inline-flex min-h-8 min-w-[4.5rem] items-center justify-center gap-1 rounded-md border px-2.5 py-1 text-[12px] font-semibold transition",
                                        checked
                                          ? "border-primary bg-primary/15 text-primary ring-1 ring-primary/30"
                                          : "border-border bg-background hover:border-primary/50",
                                      )}
                                    >
                                      {PLATFORM_LABEL[p]}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            <label className="col-span-2 text-[12px] text-muted-foreground sm:col-span-2">
                              {t("contact.field.intention")}
                              <input
                                value={r.intention || ""}
                                onChange={(e) => patchRow(r.phoneNumber, { intention: e.target.value })}
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              />
                            </label>
                            <label className="col-span-2 text-[12px] text-muted-foreground sm:col-span-2">
                              {t("contact.field.note")}
                              <textarea
                                value={r.note || ""}
                                onChange={(e) => patchRow(r.phoneNumber, { note: e.target.value })}
                                rows={2}
                                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                              />
                            </label>
                            <label className="flex items-center gap-2 text-[12px] sm:col-span-2">
                              <input
                                type="checkbox"
                                checked={Boolean(r.closedDeal || r.progress === "已成交")}
                                onChange={(e) =>
                                  patchRow(r.phoneNumber, {
                                    closedDeal: e.target.checked,
                                    progress: e.target.checked
                                      ? "已成交"
                                      : r.progress === "已成交"
                                        ? "意向中"
                                        : r.progress,
                                  })
                                }
                              />
                              {t("contact.field.closed")}
                            </label>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-foreground">
                    {t("contact.empty_rows")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 删除审计 · 主管验收 */}
      {mode === "full" && (
        <div className="panel p-4" data-testid="contact-delete-audit">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-[14.5px] font-bold">
              <ShieldCheck className="h-4 w-4 text-primary" /> {t("contact.audit_title")}
            </div>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[12px] font-semibold">
              {t("contact.audit_pending")}:{" "}
              {tf(t("contact.audit_batches"), { n: auditPending.batches })} ·{" "}
              {tf(t("contact.audit_rows"), { n: auditPending.rows })}
            </span>
            <label className="ml-auto inline-flex items-center gap-1.5 text-[12.5px]">
              <input
                type="checkbox"
                checked={auditOnlyPending}
                onChange={(e) => setAuditOnlyPending(e.target.checked)}
              />
              {t("contact.audit_only_pending")}
            </label>
            <button
              type="button"
              className="rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
              onClick={() => {
                const pending = deleteAudit.filter((b) => b.review === "pending");
                const rows = pending.flatMap((b) => b.records);
                if (!rows.length) return;
                downloadTextFile(
                  `shuogpt-delete-audit-pending-${todayIso()}.csv`,
                  exportNumbersAsCsv(rows),
                  "text/csv;charset=utf-8",
                );
                toast.success(t("contact.exported"), tf(t("contact.rows_n"), { n: rows.length }));
              }}
            >
              {t("contact.audit_export_pending")}
            </button>
          </div>
          <p className="mb-3 text-[12.5px] text-muted-foreground">{t("contact.audit_hint")}</p>
          {visibleAudit.length === 0 ? (
            <div className="text-[12.5px] text-muted-foreground">{t("contact.audit_empty")}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[12.5px]">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-1">{t("contact.audit_time")}</th>
                    <th className="pb-1">{t("contact.audit_actor")}</th>
                    <th className="pb-1">{t("contact.audit_action")}</th>
                    <th className="pb-1">{t("contact.audit_count")}</th>
                    <th className="pb-1">{t("contact.audit_reason")}</th>
                    <th className="pb-1">{t("contact.audit_status")}</th>
                    <th className="pb-1 text-right">{t("contact.col.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAudit.map((b) => {
                    const open = expandedAuditId === b.id;
                    return (
                      <Fragment key={b.id}>
                        <tr className="border-t border-border">
                          <td className="py-1.5 whitespace-nowrap">
                            {b.at.replace("T", " ").slice(0, 19)}
                          </td>
                          <td className="py-1.5">{b.actor}</td>
                          <td className="py-1.5">{t(`contact.audit.action.${b.action}`)}</td>
                          <td className="py-1.5 tabular-nums">{b.count}</td>
                          <td className="py-1.5 max-w-[12rem] truncate" title={b.reason}>
                            {b.reason || t("contact.dash")}
                          </td>
                          <td className="py-1.5">{t(`contact.audit.review.${b.review}`)}</td>
                          <td className="py-1.5 text-right space-x-1">
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 font-semibold text-primary hover:bg-primary/10"
                              onClick={() =>
                                setExpandedAuditId((id) => (id === b.id ? null : b.id))
                              }
                            >
                              {open ? t("contact.collapse") : t("contact.edit")}
                            </button>
                            {b.review === "pending" && (
                              <>
                                <button
                                  type="button"
                                  className="rounded px-1.5 py-0.5 font-semibold text-success"
                                  onClick={() => {
                                    const who =
                                      window.prompt(
                                        t("contact.audit_reviewer_prompt"),
                                        lastActor || "",
                                      ) || "manager";
                                    setDeleteAudit(
                                      setAuditReview(deleteAudit, b.id, "accepted", who),
                                    );
                                    toast.success(t("contact.audit_reviewed"));
                                  }}
                                >
                                  {t("contact.audit_accept")}
                                </button>
                                <button
                                  type="button"
                                  className="rounded px-1.5 py-0.5 font-semibold text-destructive"
                                  onClick={() => {
                                    const who =
                                      window.prompt(
                                        t("contact.audit_reviewer_prompt"),
                                        lastActor || "",
                                      ) || "manager";
                                    setDeleteAudit(
                                      setAuditReview(deleteAudit, b.id, "rejected", who),
                                    );
                                    toast.success(t("contact.audit_reviewed"));
                                  }}
                                >
                                  {t("contact.audit_reject")}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 font-semibold"
                              onClick={() => {
                                const { records, restored } = restoreFromAuditBatch(list, b);
                                setList(records);
                                setDeleteAudit(
                                  setAuditReview(
                                    deleteAudit,
                                    b.id,
                                    b.review === "pending" ? "accepted" : b.review,
                                    lastActor || "restore",
                                    `restored:${restored}`,
                                  ),
                                );
                                toast.success(
                                  t("contact.audit_restored"),
                                  tf(t("contact.audit_restored_detail"), { n: restored }),
                                );
                              }}
                            >
                              {t("contact.audit_restore")}
                            </button>
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 font-semibold"
                              onClick={() => {
                                downloadTextFile(
                                  `shuogpt-delete-audit-${b.id}.csv`,
                                  exportNumbersAsCsv(b.records),
                                  "text/csv;charset=utf-8",
                                );
                              }}
                            >
                              {t("contact.audit_export")}
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr className="border-t border-border/50 bg-muted/15">
                            <td colSpan={7} className="px-2 py-2">
                              <div className="text-[11px] text-muted-foreground mb-1">
                                {b.filterSummary || t("contact.dash")}
                              </div>
                              <pre className="max-h-28 overflow-auto font-mono text-[11px]">
                                {b.records
                                  .slice(0, 40)
                                  .map(
                                    (r) =>
                                      `${r.phoneNumber}\t${r.name || ""}\t${r.status}\t${r.salesperson || ""}`,
                                  )
                                  .join("\n")}
                                {b.records.length > 40
                                  ? `\n… +${b.records.length - 40}`
                                  : ""}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 定额 + 报表（主管 / 业务员） */}
      {mode === "full" && (
        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[14.5px] font-bold">
            <BarChart3 className="h-4 w-4 text-primary" /> {t("contact.quota_title")}
          </div>
          <p className="mb-3 text-[12.5px] text-muted-foreground">{t("contact.quota_hint")}</p>

          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <label className="text-[12px] text-muted-foreground">
              {t("contact.field.sales")}
              <input
                value={quotaSales}
                onChange={(e) => setQuotaSales(e.target.value)}
                list="contact-sales-list"
                placeholder={t("contact.field.sales")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.quota_period")}
              <select
                value={quotaPeriod}
                onChange={(e) => setQuotaPeriod(e.target.value as QuotaPeriod)}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              >
                <option value="day">{t("contact.quota_day")}</option>
                <option value="week">{t("contact.quota_week")}</option>
                <option value="month">{t("contact.quota_month")}</option>
              </select>
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.quota_adds")}
              <input
                value={quotaAdds}
                onChange={(e) => setQuotaAdds(e.target.value.replace(/\D/g, ""))}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.quota_deals")}
              <input
                value={quotaDeals}
                onChange={(e) => setQuotaDeals(e.target.value.replace(/\D/g, ""))}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] text-muted-foreground">
              {t("contact.quota_setby")}
              <select
                value={quotaSetBy}
                onChange={(e) => setQuotaSetBy(e.target.value as "self" | "manager")}
                className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
              >
                <option value="self">{t("contact.quota_self")}</option>
                <option value="manager">{t("contact.quota_manager")}</option>
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                onClick={saveQuota}
                className="w-full rounded-md bg-primary px-3 py-1.5 text-[13px] font-bold text-primary-foreground"
              >
                {t("contact.quota_save")}
              </button>
            </div>
          </div>

          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="pb-1">{t("contact.field.sales")}</th>
                  <th className="pb-1">{t("contact.quota_period")}</th>
                  <th className="pb-1">{t("contact.quota_adds")}</th>
                  <th className="pb-1">OK</th>
                  <th className="pb-1">%</th>
                  <th className="pb-1">{t("contact.quota_deals")}</th>
                  <th className="pb-1">OK</th>
                  <th className="pb-1">{t("contact.quota_setby")}</th>
                </tr>
              </thead>
              <tbody>
                {quotas.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-3 text-muted-foreground">
                      {t("contact.quota_empty")}
                    </td>
                  </tr>
                )}
                {quotas.map((q) => {
                  const prog = progressInPeriod(list, q.salesperson, q.period);
                  const addPct =
                    q.targetAdds > 0 ? Math.round((prog.adds / q.targetAdds) * 100) : 0;
                  const dealPct =
                    q.targetDeals > 0 ? Math.round((prog.deals / q.targetDeals) * 100) : 0;
                  return (
                    <tr key={q.id} className="border-t border-border">
                      <td className="py-1.5 font-semibold">{q.salesperson}</td>
                      <td className="py-1.5">{periodLabel(q.period)}</td>
                      <td className="py-1.5 tabular-nums">{q.targetAdds}</td>
                      <td className="py-1.5 tabular-nums">{prog.adds}</td>
                      <td className="py-1.5 tabular-nums text-primary">{addPct}%</td>
                      <td className="py-1.5 tabular-nums">{q.targetDeals}</td>
                      <td className="py-1.5 tabular-nums">
                        {prog.deals}（{dealPct}%）
                      </td>
                      <td className="py-1.5">{q.setBy === "manager" ? t("contact.quota_manager") : t("contact.quota_self")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="mb-2 text-[13px] font-bold">{t("contact.report_tpl")}</div>
            <div className="mb-2 flex flex-wrap gap-3 text-[12.5px]">
              {(
                [
                  ["adds", t("contact.report_adds")],
                  ["deals", t("contact.report_deals")],
                  ["intention", t("contact.report_intention")],
                  ["platforms", t("contact.report_platforms")],
                  ["followUps", t("contact.report_followups")],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={reportTpl[k]}
                    onChange={(e) => setReportTpl((t) => ({ ...t, [k]: e.target.checked }))}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="text-[12px] text-muted-foreground">
                {t("contact.report_adds")}
                <input
                  value={reportFill.addsCount}
                  onChange={(e) => setReportFill((f) => ({ ...f, addsCount: e.target.value }))}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
              <label className="text-[12px] text-muted-foreground">
                {t("contact.report_deals")}
                <input
                  value={reportFill.dealsCount}
                  onChange={(e) => setReportFill((f) => ({ ...f, dealsCount: e.target.value }))}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
              <label className="text-[12px] text-muted-foreground">
                {t("contact.report_work_days")}
                <input
                  value={reportFill.days}
                  onChange={(e) => setReportFill((f) => ({ ...f, days: e.target.value }))}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
              <label className="text-[12px] text-muted-foreground">
                {t("contact.report_window")}
                <input
                  value={reportDays}
                  onChange={(e) => setReportDays(e.target.value.replace(/\D/g, ""))}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
              <label className="col-span-2 text-[12px] text-muted-foreground">
                {t("contact.report_intention")}
                <input
                  value={reportFill.intentionNote}
                  onChange={(e) => setReportFill((f) => ({ ...f, intentionNote: e.target.value }))}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
              <label className="col-span-2 text-[12px] text-muted-foreground">
                {t("contact.report_platforms")}
                <input
                  value={reportFill.platformNote}
                  onChange={(e) => setReportFill((f) => ({ ...f, platformNote: e.target.value }))}
                  placeholder={t("contact.placeholder.platform_note")}
                  className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={generateReportText}
                className="rounded-md bg-primary px-3 py-1.5 text-[13px] font-bold text-primary-foreground"
              >
                {t("contact.report_generate")}
              </button>
              <span className="self-center text-[12px] text-muted-foreground">
                {t("contact.quota_hint")}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* full-mode: list diff */}
      {mode === "full" && (
        <div className="panel p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[14.5px] font-bold">
            <GitCompare className="h-4 w-4 text-primary" /> {t("contact.diff_title")}
          </div>
          <p className="mb-3 text-[12.5px] text-muted-foreground">
            {t("contact.diff_hint")}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-[12px]">
              {t("contact.diff_a")}
              <input ref={diffARef} type="file" accept={PHONE_IMPORT_ACCEPT} className="mt-1 block text-[12px]" />
            </label>
            <label className="text-[12px]">
              {t("contact.diff_b")}
              <input ref={diffBRef} type="file" accept={PHONE_IMPORT_ACCEPT} className="mt-1 block text-[12px]" />
            </label>
            <button
              type="button"
              className="rounded-md bg-primary px-3 py-1.5 text-[13px] font-bold text-primary-foreground"
              onClick={() =>
                void runDiffFiles(
                  diffARef.current?.files?.[0] ?? null,
                  diffBRef.current?.files?.[0] ?? null,
                )
              }
            >
              {t("contact.diff_run")}
            </button>
            {diffResult && (
              <button
                type="button"
                className="rounded-md border border-border px-3 py-1.5 text-[12.5px] font-semibold"
                onClick={() => {
                  if (diffResult.both.length) doImport(diffResult.both);
                }}
              >
                {t("contact.diff_import_both")}
              </button>
            )}
          </div>
          {diffResult && (
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <DiffBox title={t("contact.diff_only_a")} items={diffResult.onlyA} />
              <DiffBox title={t("contact.diff_only_b")} items={diffResult.onlyB} />
              <DiffBox title={t("contact.diff_both")} items={diffResult.both} />
            </div>
          )}
        </div>
      )}

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-delete-audit-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-warning/40 bg-surface p-5 shadow-2xl">
            <h2 id="contact-delete-audit-title" className="text-[15px] font-semibold">
              {t("contact.delete_dialog_title")}
            </h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {tf(t("contact.delete_n"), { n: pendingDelete.records.length })}{" "}
              {t("contact.delete_dialog_hint")}
            </p>
            <label className="mt-4 block text-[12px] font-medium">
              {t("contact.delete_actor_prompt")}
              <input
                value={deleteActorDraft}
                onChange={(e) => setDeleteActorDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px]"
              />
            </label>
            <label className="mt-3 block text-[12px] font-medium">
              {t("contact.delete_reason_prompt")} <span className="text-destructive">*</span>
              <textarea
                value={deleteReasonDraft}
                onChange={(e) => {
                  setDeleteReasonDraft(e.target.value);
                  setDeleteReasonErr(false);
                }}
                rows={3}
                placeholder={t("contact.delete_reason_ph")}
                className={cn(
                  "mt-1 w-full resize-none rounded-lg border bg-surface-2 px-3 py-2 text-[13px]",
                  deleteReasonErr ? "border-destructive" : "border-border",
                )}
              />
            </label>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold"
                onClick={() => setPendingDelete(null)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="rounded-lg bg-destructive px-3 py-1.5 text-[13px] font-bold text-destructive-foreground"
                onClick={commitDeleteAudit}
              >
                {t("contact.delete_submit")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="text-[12px] text-muted-foreground">
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-[13px]"
      />
    </label>
  );
}

function DiffBox({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-lg border border-border bg-background p-2">
      <div className="mb-1 text-[12px] font-semibold text-muted-foreground">
        {title} · {items.length}
      </div>
      <pre className="max-h-32 overflow-auto font-mono text-[11px] leading-relaxed">
        {items.slice(0, 80).join("\n") || "—"}
        {items.length > 80 ? `\n… +${items.length - 80}` : ""}
      </pre>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="panel p-3 text-center">
      <div className="text-eyebrow">{label}</div>
      <div className={cn("mt-1 text-2xl font-bold tabular-nums", tone)}>{value.toLocaleString()}</div>
    </div>
  );
}

function BreakdownList({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div className="rounded-lg border border-border bg-muted/15 p-2">
      <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{title}</div>
      {rows.length === 0 ? (
        <div className="text-[12px] text-muted-foreground">—</div>
      ) : (
        <ul className="space-y-1 text-[12.5px]">
          {rows.map(([label, n]) => (
            <li key={label} className="flex items-center justify-between gap-2">
              <span className="truncate">{label}</span>
              <span className="tabular-nums font-semibold">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Lightweight phone normalize re-export for external callers. */
export { normalizePhone };
