/**
 * Phone / contact import — CRM subset only (normalize / columns / extract).
 *
 * Allowed: clean, import, dedupe, filter for customer-owned lists.
 * Not in this module: carding, lottery, scraping grayware, hardcoded disk paths.
 *
 * See docs/contact-archive-integration.md
 */

const JUNK_PHONE = /^(0+|1{5,}|12345|null|none|n\/a|test|xxx|-+|\.+)$/i;

/** Column aliases (subset of Contact Archive field map) for phone detection. */
const PHONE_KEYS = new Set(
  [
    "mobile",
    "cell",
    "cellphone",
    "msisdn",
    "mobile_phone",
    "phone",
    "tel",
    "telephone",
    "whatsapp",
    "wa",
    "手机",
    "手机号",
    "手机号码",
    "移动电话",
    "电话",
    "电话号码",
    "固话",
    "联系电话",
    "号码",
    "portable",
    "gsm",
    "handy",
    "telefono",
    "telefon",
    "mobilephone",
    "subscribernumber",
    "handynummer",
    "numero",
    "numéro",
    "telefono_movil",
    "cel",
    "fone",
  ].map((s) => s.toLowerCase()),
);

export type ExtractedPhone = {
  phoneNumber: string;
  raw: string;
  name?: string;
  region?: string;
  email?: string;
  gender?: "男" | "女" | "未知";
  /** YYYY or YYYY-MM-DD (from birth column or age→year). */
  birthDate?: string;
};

/** Rich row for CRM import (phone + optional profile fields). */
export type ExtractedContact = {
  phoneNumber: string;
  raw: string;
  name?: string;
  region?: string;
  email?: string;
  gender?: "男" | "女" | "未知";
  birthDate?: string;
};

const NAME_KEYS = new Set(
  [
    "name",
    "fullname",
    "full_name",
    "contact",
    "contact_name",
    "customer",
    "customer_name",
    "姓名",
    "名字",
    "联系人",
    "客户",
    "客户名",
    "名称",
  ].map((s) => s.toLowerCase()),
);

const REGION_KEYS = new Set(
  [
    "region",
    "area",
    "city",
    "province",
    "state",
    "country",
    "location",
    "geo",
    "地区",
    "区域",
    "城市",
    "省份",
    "省市",
    "所在地",
    "地址",
    "国家",
  ].map((s) => s.toLowerCase()),
);

const EMAIL_KEYS = new Set(
  [
    "email",
    "e-mail",
    "mail",
    "邮箱",
    "邮件",
    "电子邮箱",
    "电邮",
  ].map((s) => s.toLowerCase()),
);

const GENDER_KEYS = new Set(
  [
    "gender",
    "sex",
    "性别",
    "男女",
  ].map((s) => s.toLowerCase()),
);

const BIRTH_KEYS = new Set(
  [
    "birth",
    "birthday",
    "birthdate",
    "birth_date",
    "dob",
    "born",
    "出生",
    "出生年",
    "出生日期",
    "生日",
    "诞辰",
  ].map((s) => s.toLowerCase()),
);

const AGE_KEYS = new Set(
  [
    "age",
    "ages",
    "年龄",
    "歲",
    "岁",
  ].map((s) => s.toLowerCase()),
);

function headerKeyNorm(h: string): string {
  return h.trim().toLowerCase().replace(/[\s_\-./]/g, "");
}

function isNameHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  return NAME_KEYS.has(raw) || NAME_KEYS.has(k) || /姓名|名字|联系人|客户名|fullname|contactname/.test(raw + k);
}

function isRegionHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  return REGION_KEYS.has(raw) || REGION_KEYS.has(k) || /地区|城市|省份|区域|region|city|province/.test(raw + k);
}

function isEmailHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  return EMAIL_KEYS.has(raw) || EMAIL_KEYS.has(k) || /邮箱|邮件|email|mail/.test(raw + k);
}

function isGenderHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  return GENDER_KEYS.has(raw) || GENDER_KEYS.has(k) || /性别|gender|sex/.test(raw + k);
}

function isBirthHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  if (isAgeHeader(h)) return false;
  return (
    BIRTH_KEYS.has(raw) ||
    BIRTH_KEYS.has(k) ||
    /出生|生日|birth|dob|born/.test(raw + k)
  );
}

function isAgeHeader(h: string): boolean {
  const raw = h.trim().toLowerCase();
  const k = headerKeyNorm(h);
  return AGE_KEYS.has(raw) || AGE_KEYS.has(k) || /(^|[^a-z])age([^a-z]|$)|年龄|歳|歲|岁/.test(raw + k);
}

/** Normalize 男/女/未知 and common EN/CN variants. */
export function parseGenderValue(raw: string | undefined | null): "男" | "女" | "未知" | undefined {
  if (raw == null) return undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  const n = s.toLowerCase().replace(/\s+/g, "");
  if (/^(男|男性|公|male|m|man|boy|先生)$/i.test(n) || n === "男") return "男";
  if (/^(女|女性|母|female|f|woman|girl|女士|小姐)$/i.test(n) || n === "女") return "女";
  if (/^(未知|不详|保密|unknown|u|other|其它|其他)$/i.test(n)) return "未知";
  if (s === "男") return "男";
  if (s === "女") return "女";
  return undefined;
}

/**
 * Birth column → YYYY / YYYY-MM-DD; or age (0–120) → approximate birth year.
 */
export function parseBirthOrAgeValue(
  birthRaw?: string | null,
  ageRaw?: string | null,
): string | undefined {
  const birth = birthRaw?.trim();
  if (birth) {
    if (/^\d{4}$/.test(birth)) return birth;
    if (/^\d{4}-\d{2}-\d{2}$/.test(birth)) return birth;
    // 1990/05/01 or 1990.5.1
    const m = /^(\d{4})[./](\d{1,2})[./](\d{1,2})$/.exec(birth);
    if (m) {
      const mm = m[2].padStart(2, "0");
      const dd = m[3].padStart(2, "0");
      return `${m[1]}-${mm}-${dd}`;
    }
  }
  const age = ageRaw?.trim();
  if (age) {
    const ageN = Number(age);
    if (Number.isFinite(ageN) && ageN >= 0 && ageN <= 120) {
      return String(new Date().getFullYear() - Math.floor(ageN));
    }
  }
  return undefined;
}

function pickField(headers: string[], cells: string[], pred: (h: string) => boolean): string | undefined {
  for (let i = 0; i < headers.length; i++) {
    if (pred(headers[i] || "") && cells[i]?.trim()) return cells[i].trim();
  }
  return undefined;
}

function rowExtraFromHeaders(
  headers: string[],
  cells: string[],
): {
  name?: string;
  region?: string;
  email?: string;
  gender?: string;
  birthDate?: string;
} {
  return {
    name: pickField(headers, cells, isNameHeader),
    region: pickField(headers, cells, isRegionHeader),
    email: pickField(headers, cells, isEmailHeader),
    gender: pickField(headers, cells, isGenderHeader),
    birthDate: parseBirthOrAgeValue(
      pickField(headers, cells, isBirthHeader),
      pickField(headers, cells, isAgeHeader),
    ),
  };
}

/** Human-readable format groups for UI badges / help. */
export const PHONE_IMPORT_FORMAT_GROUPS: { label: string; exts: string[] }[] = [
  { label: "表格", exts: [".csv", ".tsv", ".ssv", ".xlsx", ".xlsm", ".xls", ".ods"] },
  { label: "办公文档", exts: [".docx", ".doc", ".odt", ".rtf", ".md"] },
  { label: "结构化", exts: [".json", ".jsonl", ".ndjson", ".xml", ".sql"] },
  { label: "通讯录/网页", exts: [".vcf", ".vcard", ".html", ".htm"] },
  { label: "纯文本", exts: [".txt", ".log", ".text"] },
];

/**
 * Supported import extensions for `<input accept>` (browser + desktop file picker).
 * Binary DuckDB/Parquet not parsed in browser — user exports CSV/XLSX first.
 */
export const PHONE_IMPORT_ACCEPT = [
  ".txt",
  ".text",
  ".log",
  ".csv",
  ".tsv",
  ".ssv",
  ".json",
  ".jsonl",
  ".ndjson",
  ".md",
  ".markdown",
  ".docx",
  ".doc",
  ".odt",
  ".rtf",
  ".xlsx",
  ".xlsm",
  ".xls",
  ".ods",
  ".html",
  ".htm",
  ".xml",
  ".vcf",
  ".vcard",
  ".sql",
].join(",");

/** Normalize a raw phone string → digits-only E.164-ish (no +). */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s || JUNK_PHONE.test(s)) return null;
  const digits = s.replace(/\D/g, "");
  if (digits.length < 7) return null;
  // CN mobile 11 digits starting with 1
  if (digits.length === 11 && digits.startsWith("1")) return digits;
  // international — keep up to 15 digits
  if (digits.length > 15) return digits.slice(-15);
  return digits;
}

function isPhoneHeader(h: string): boolean {
  const k = h.trim().toLowerCase().replace(/[\s_\-./]/g, "");
  if (!k) return false;
  if (PHONE_KEYS.has(h.trim().toLowerCase())) return true;
  if (PHONE_KEYS.has(k)) return true;
  return /phone|mobile|tel|whatsapp|手机|电话|号码|portable|gsm|handy|numero|fone|cel/.test(
    h.toLowerCase(),
  );
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQ = !inQ;
      continue;
    }
    if (!inQ && c === sep) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectSep(headerLine: string): string {
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestN = 0;
  for (const s of candidates) {
    const n = splitCsvLine(headerLine, s).length;
    if (n > bestN) {
      bestN = n;
      best = s;
    }
  }
  return best;
}

const PHONE_RE =
  /(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{2,4}\)?[\s\-.]?)?\d{3,4}[\s\-.]?\d{3,4}(?:[\s\-.]?\d{2,4})?/g;

/**
 * Extract phones from free text / CSV / TSV / JSON lines.
 * Returns unique normalized numbers in first-seen order.
 */
export function extractPhonesFromText(text: string): ExtractedPhone[] {
  const rawText = text.replace(/^\uFEFF/, "");
  if (/BEGIN:VCARD/i.test(rawText)) {
    return extractFromVcard(rawText);
  }
  if (rawText.trimStart().startsWith("{\\rtf")) {
    return extractPhonesFromText(stripRtf(rawText));
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const seen = new Set<string>();
  const out: ExtractedPhone[] = [];
  const push = (
    raw: string,
    extra?: {
      name?: string;
      region?: string;
      email?: string;
      gender?: string;
      birthDate?: string;
    },
  ) => {
    const n = normalizePhone(raw);
    if (!n || seen.has(n)) return;
    seen.add(n);
    const gender = parseGenderValue(extra?.gender);
    out.push({
      phoneNumber: n,
      raw: String(raw).trim(),
      name: extra?.name,
      region: extra?.region,
      email: extra?.email,
      gender,
      birthDate: extra?.birthDate,
    });
  };

  // JSON array / object?
  if (lines[0].startsWith("[") || lines[0].startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      for (const row of arr) {
        if (typeof row === "string" || typeof row === "number") {
          push(String(row));
          continue;
        }
        if (row && typeof row === "object") {
          const rec = row as Record<string, unknown>;
          let phoneRaw = "";
          let name: string | undefined;
          let region: string | undefined;
          let email: string | undefined;
          let genderRaw: string | undefined;
          let birthRaw: string | undefined;
          let ageRaw: string | undefined;
          for (const [k, v] of Object.entries(rec)) {
            if (v == null) continue;
            const sv = String(v);
            if (isPhoneHeader(k) && !phoneRaw) phoneRaw = sv;
            if (isNameHeader(k) && !name) name = sv;
            if (isRegionHeader(k) && !region) region = sv;
            if (isEmailHeader(k) && !email) email = sv;
            if (isGenderHeader(k) && !genderRaw) genderRaw = sv;
            if (isBirthHeader(k) && !birthRaw) birthRaw = sv;
            if (isAgeHeader(k) && !ageRaw) ageRaw = sv;
          }
          const birthDate = parseBirthOrAgeValue(birthRaw, ageRaw);
          if (phoneRaw) {
            push(phoneRaw, { name, region, email, gender: genderRaw, birthDate });
          } else {
            for (const v of Object.values(rec)) {
              if (typeof v === "string" || typeof v === "number") {
                const n = normalizePhone(String(v));
                if (n && n.length >= 10) {
                  push(String(v), { name, region, email, gender: genderRaw, birthDate });
                }
              }
            }
          }
        }
      }
      if (out.length) return out;
    } catch {
      /* fall through */
    }
  }

  // Markdown pipe table?
  if (lines[0].includes("|") && lines.some((l) => /^\|?\s*[-:]+/.test(l))) {
    const mdLines = lines.filter((l) => l.includes("|") && !/^\|?\s*[-:| ]+\|?$/.test(l));
    if (mdLines.length >= 1) {
      const headerCells = mdLines[0]
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      const phoneCols = headerCells
        .map((h, i) => (isPhoneHeader(h) ? i : -1))
        .filter((i) => i >= 0);
      for (let li = 1; li < mdLines.length; li++) {
        const cells = mdLines[li]
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
        const extra = rowExtraFromHeaders(headerCells, cells);
        if (phoneCols.length) {
          for (const i of phoneCols) if (cells[i]) push(cells[i], extra);
        } else {
          for (const c of cells) {
            const n = normalizePhone(c);
            if (n && n.length >= 10) push(c, extra);
          }
        }
      }
      if (out.length) return out;
    }
  }

  // CSV / TSV with header?
  const sep = detectSep(lines[0]);
  const header = splitCsvLine(lines[0], sep);
  const phoneCols = header
    .map((h, i) => (isPhoneHeader(h) ? i : -1))
    .filter((i) => i >= 0);

  if (phoneCols.length && lines.length > 1) {
    for (let li = 1; li < lines.length; li++) {
      const cells = splitCsvLine(lines[li], sep);
      const extra = rowExtraFromHeaders(header, cells);
      for (const i of phoneCols) {
        if (cells[i]) push(cells[i], extra);
      }
    }
    if (out.length) return out;
  }

  // free text / one number per line / mixed
  for (const line of lines) {
    if (line.startsWith("{")) {
      try {
        const row = JSON.parse(line) as Record<string, unknown>;
        for (const [k, v] of Object.entries(row)) {
          if (isPhoneHeader(k) && v != null) push(String(v));
        }
        continue;
      } catch {
        /* ignore */
      }
    }
    const direct = normalizePhone(line);
    if (direct) {
      push(line);
      continue;
    }
    const matches = line.match(PHONE_RE) || [];
    for (const m of matches) push(m);
  }

  return out;
}

/** vCard TEL fields. */
function extractFromVcard(text: string): ExtractedPhone[] {
  const seen = new Set<string>();
  const out: ExtractedPhone[] = [];
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  // unfold folded lines (RFC 6350)
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  for (const line of unfolded) {
    if (!/^TEL/i.test(line)) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const raw = line.slice(idx + 1).trim();
    const n = normalizePhone(raw);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push({ phoneNumber: n, raw });
  }
  // fallback full text if no TEL
  if (!out.length) return extractPhonesFromText(text);
  return out;
}

/** Strip RTF control words → plain-ish text. */
function stripRtf(rtf: string): string {
  let s = rtf
    .replace(/\\par[d]?/gi, "\n")
    .replace(/\\tab/gi, "\t")
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => {
      const code = Number(n);
      return code < 0 ? String.fromCharCode(65536 + code) : String.fromCharCode(code);
    })
    .replace(/\\[a-zA-Z]+-?\d*[ ]?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ");
  return s;
}

/** SQL dumps: VALUES (...), phone-looking strings / bare numbers. */
function extractFromSql(text: string): ExtractedPhone[] {
  const seen = new Set<string>();
  const out: ExtractedPhone[] = [];
  const push = (raw: string) => {
    const n = normalizePhone(raw);
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push({ phoneNumber: n, raw });
  };
  // quoted strings in INSERT
  const quoted = text.matchAll(/'([^']{7,40})'/g);
  for (const m of quoted) {
    const n = normalizePhone(m[1]);
    if (n && n.length >= 10) push(m[1]);
  }
  // bare long digit sequences
  const bare = text.matchAll(/\b(\+?\d[\d\s\-()]{8,20}\d)\b/g);
  for (const m of bare) push(m[1]);
  if (out.length) return out;
  return extractPhonesFromText(text);
}

async function extractFromExcel(file: File): Promise<ExtractedPhone[]> {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const lines: string[] = [];
  wb.eachSheet((sheet) => {
    const header: string[] = [];
    sheet.eachRow((row, rowNumber) => {
      const vals: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value;
        let s = "";
        if (v == null) s = "";
        else if (typeof v === "object" && v && "text" in (v as object)) {
          s = String((v as { text?: string }).text ?? "");
        } else if (typeof v === "object" && v && "result" in (v as object)) {
          s = String((v as { result?: unknown }).result ?? "");
        } else if (typeof v === "object" && v && "richText" in (v as object)) {
          const rt = (v as { richText?: { text?: string }[] }).richText || [];
          s = rt.map((t) => t.text || "").join("");
        } else s = String(v);
        vals[col - 1] = s.trim();
      });
      if (rowNumber === 1) {
        header.push(...vals);
        // Keep full header row so name/region/email columns survive extractPhonesFromText.
        lines.push(vals.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","));
        return;
      }
      // Emit full row as CSV so multi-field CRM extract works for any column order.
      lines.push(vals.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","));
    });
  });
  return extractPhonesFromText(lines.join("\n"));
}

async function extractFromDocx(file: File): Promise<ExtractedPhone[]> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return extractPhonesFromText(result.value || "");
}

/** OpenDocument Spreadsheet (.ods) via ZIP + content.xml. */
async function extractFromOds(file: File): Promise<ExtractedPhone[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const content = zip.file("content.xml");
  if (!content) throw new Error("无效的 ODS 文件（缺少 content.xml）");
  const xml = await content.async("string");
  const lines: string[] = [];
  // strip tags, keep rows from table:table-row
  const rows = xml.split(/<\/table:table-row>/i);
  for (const row of rows) {
    const texts = [...row.matchAll(/<text:p[^>]*>([\s\S]*?)<\/text:p>/gi)].map((m) =>
      m[1].replace(/<[^>]+>/g, "").trim(),
    );
    if (texts.some(Boolean)) lines.push(texts.join(","));
  }
  if (!lines.length) {
    const plain = xml.replace(/<[^>]+>/g, " ");
    return extractPhonesFromText(plain);
  }
  return extractPhonesFromText(lines.join("\n"));
}

/** OpenDocument Text (.odt). */
async function extractFromOdt(file: File): Promise<ExtractedPhone[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const content = zip.file("content.xml");
  if (!content) throw new Error("无效的 ODT 文件（缺少 content.xml）");
  const xml = await content.async("string");
  const plain = xml
    .replace(/<\/text:p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"');
  return extractPhonesFromText(plain);
}

async function decodeTextBuffer(buf: ArrayBuffer): Promise<string> {
  let text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (text.includes("\uFFFD")) {
    try {
      text = new TextDecoder("gbk" as string, { fatal: false }).decode(buf);
    } catch {
      /* keep utf-8 */
    }
  }
  return text.replace(/^\uFEFF/, "");
}

/**
 * Export CRM numbers as CSV (extended columns).
 */
export function exportNumbersAsCsv(
  rows: {
    phoneNumber: string;
    status?: string;
    platform?: string;
    importDate?: string;
    name?: string;
    region?: string;
    email?: string;
    salesperson?: string;
    group?: string;
    progress?: string;
    friendAddDate?: string;
    nextFollowUp?: string;
    note?: string;
    intention?: string;
    friendPlatforms?: string[];
    gender?: string;
    birthDate?: string;
  }[],
): string {
  const header =
    "phone,name,region,email,gender,birth_date,status,platform,friend_platforms,import_date,friend_add_date,next_follow_up,salesperson,group,progress,intention,note";
  const esc = (c: unknown) => {
    const s = String(c ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = rows.map((r) =>
    [
      r.phoneNumber,
      r.name ?? "",
      r.region ?? "",
      r.email ?? "",
      r.gender ?? "",
      r.birthDate ?? "",
      r.status ?? "",
      r.platform ?? "",
      (r.friendPlatforms || []).join("|"),
      r.importDate ?? "",
      r.friendAddDate ?? "",
      r.nextFollowUp ?? "",
      r.salesperson ?? "",
      r.group ?? "",
      r.progress ?? "",
      r.intention ?? "",
      r.note ?? "",
    ]
      .map(esc)
      .join(","),
  );
  return [header, ...body].join("\n");
}

export function exportNumbersAsTxt(phones: string[]): string {
  return phones.join("\n");
}

/** Free-tier export volume sizes (rows per file). Presets + any custom ≤ max. */
export const EXPORT_CHUNK_OPTIONS = [100, 500, 1000, 5000, 10000, 20000] as const;
export type ExportChunkSize = number;
export const EXPORT_CHUNK_MAX = 20000;
export const EXPORT_CHUNK_MIN = 1;

export function clampExportChunkSize(n: number): number {
  if (!Number.isFinite(n)) return 1000;
  return Math.min(EXPORT_CHUNK_MAX, Math.max(EXPORT_CHUNK_MIN, Math.floor(n)));
}

export function chunkRows<T>(rows: T[], size: number): T[][] {
  const step = clampExportChunkSize(size);
  if (!rows.length) return [];
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += step) out.push(rows.slice(i, i + step));
  return out;
}

export function downloadTextFile(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  if (typeof document === "undefined") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Sequential downloads so the browser does not block multi-volume export. */
export async function downloadTextFilesSequential(
  files: { filename: string; content: string; mime?: string }[],
  gapMs = 450,
) {
  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    downloadTextFile(f.filename, f.content, f.mime);
    if (i < files.length - 1 && gapMs > 0) {
      await new Promise((r) => setTimeout(r, gapMs));
    }
  }
}

/** Query helpers for embedded Contact search UI. */
export type ContactQuery = {
  q?: string;
  prefix?: string;
  minLen?: number;
  maxLen?: number;
  /** e.g. "86" country calling code digits */
  countryCode?: string;
};

export function filterPhonesByQuery(
  phones: string[],
  query: ContactQuery,
): string[] {
  const q = (query.q || "").replace(/\D/g, "");
  const prefix = (query.prefix || "").replace(/\D/g, "");
  const cc = (query.countryCode || "").replace(/\D/g, "");
  const minLen = query.minLen ?? 0;
  const maxLen = query.maxLen ?? 99;
  return phones.filter((p) => {
    const d = p.replace(/\D/g, "");
    if (d.length < minLen || d.length > maxLen) return false;
    if (q && !d.includes(q)) return false;
    if (prefix && !d.startsWith(prefix)) return false;
    if (cc) {
      // match as leading code or after optional 00
      if (!(d.startsWith(cc) || d.startsWith(`00${cc}`))) return false;
    }
    return true;
  });
}

/** Diff two phone lists: only in A, only in B, both. */
export function diffPhoneLists(a: string[], b: string[]) {
  const sa = new Set(a.map((x) => normalizePhone(x) || x).filter(Boolean));
  const sb = new Set(b.map((x) => normalizePhone(x) || x).filter(Boolean));
  const onlyA: string[] = [];
  const onlyB: string[] = [];
  const both: string[] = [];
  for (const x of sa) {
    if (sb.has(x)) both.push(x);
    else onlyA.push(x);
  }
  for (const x of sb) {
    if (!sa.has(x)) onlyB.push(x);
  }
  return { onlyA, onlyB, both };
}

/** Read File → phones (browser File API). Office + tables + vCard + SQL supported. */
export async function extractPhonesFromFile(file: File): Promise<ExtractedPhone[]> {
  const name = file.name.toLowerCase();

  if (/\.(xlsx|xlsm)$/i.test(name)) {
    return extractFromExcel(file);
  }
  if (/\.xls$/i.test(name)) {
    throw new Error("旧版 .xls 请用 Excel / WPS 另存为 .xlsx 或 .csv 后再导入。");
  }
  if (/\.ods$/i.test(name)) {
    return extractFromOds(file);
  }
  if (/\.docx$/i.test(name)) {
    return extractFromDocx(file);
  }
  if (/\.doc$/i.test(name)) {
    throw new Error("旧版 .doc 请另存为 .docx / .odt / .txt 后再导入。");
  }
  if (/\.odt$/i.test(name)) {
    return extractFromOdt(file);
  }
  if (/\.(parquet|duckdb|db)$/i.test(name)) {
    throw new Error(
      "DuckDB/Parquet 请在 Contact Archive 导出为 CSV/XLSX 后导入，或使用桌面端「选择文件」（不写死路径）。",
    );
  }

  const buf = await file.arrayBuffer();
  let text = await decodeTextBuffer(buf);

  if (/\.(vcf|vcard)$/i.test(name) || text.includes("BEGIN:VCARD")) {
    return extractFromVcard(text);
  }
  if (/\.rtf$/i.test(name) || text.trimStart().startsWith("{\\rtf")) {
    return extractPhonesFromText(stripRtf(text));
  }
  if (/\.sql$/i.test(name)) {
    return extractFromSql(text);
  }
  if (/\.(html?|htm)$/i.test(name)) {
    // prefer table cells
    const tableText = text
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/(tr|p|div|li|br|h[1-6])>/gi, "\n")
      .replace(/<\/td>/gi, ",")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/g, "&");
    return extractPhonesFromText(tableText);
  }
  if (/\.xml$/i.test(name)) {
    const plain = text
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
    return extractPhonesFromText(plain);
  }

  return extractPhonesFromText(text);
}

/** Batch import multiple files; aggregates unique phones. */
export async function extractPhonesFromFiles(
  files: FileList | File[],
): Promise<{ phones: ExtractedPhone[]; errors: { name: string; message: string }[] }> {
  const list = Array.from(files);
  const seen = new Set<string>();
  const phones: ExtractedPhone[] = [];
  const errors: { name: string; message: string }[] = [];
  for (const f of list) {
    try {
      const part = await extractPhonesFromFile(f);
      for (const p of part) {
        if (seen.has(p.phoneNumber)) continue;
        seen.add(p.phoneNumber);
        phones.push(p);
      }
    } catch (e) {
      errors.push({
        name: f.name,
        message: e instanceof Error ? e.message : "解析失败",
      });
    }
  }
  return { phones, errors };
}
