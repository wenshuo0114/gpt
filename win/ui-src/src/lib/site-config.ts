/**
 * 主机只从环境变量读取。没有填写时留空，页面用相对路径，不写死任何域名。
 */

function envHost(key: string): string {
  try {
    const v =
      typeof import.meta !== "undefined" &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env?.[key];
    if (typeof v === "string" && v.trim()) return v.trim().toLowerCase().replace(/^https?:\/\//, "");
  } catch {
    /* ignore */
  }
  return "";
}

function origin(host: string): string {
  return host ? `https://${host}` : "";
}

export const WORKBENCH_HOST = envHost("VITE_PUBLIC_WORKBENCH_HOST");
export const WWW_HOST = envHost("VITE_PUBLIC_WWW_HOST");
export const API_HOST = envHost("VITE_PUBLIC_API_HOST");
export const STUDIO_HOST = envHost("VITE_PUBLIC_STUDIO_HOST");
export const ADMIN_HOST = envHost("VITE_PUBLIC_ADMIN_HOST");

export const PUBLIC_HTTPS = {
  workbench: origin(WORKBENCH_HOST),
  www: origin(WWW_HOST),
  api: origin(API_HOST),
  studio: origin(STUDIO_HOST),
  admin: origin(ADMIN_HOST),
} as const;

export function workbenchUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return PUBLIC_HTTPS.workbench ? `${PUBLIC_HTTPS.workbench}${normalized}` : normalized;
}

/** Hosts that should open the admin console shell. */
export const ADMIN_PUBLIC_HOSTS: readonly string[] = [
  STUDIO_HOST,
  ADMIN_HOST,
  "studio.localhost",
  "admin.localhost",
];

export function listKnownDomains(): { role: string; host: string; url: string }[] {
  return [
    { role: "跨境翻译台", host: WORKBENCH_HOST, url: PUBLIC_HTTPS.workbench },
    { role: "官网/www", host: WWW_HOST, url: PUBLIC_HTTPS.www },
    { role: "API", host: API_HOST, url: PUBLIC_HTTPS.api },
    { role: "运营台 studio", host: STUDIO_HOST, url: PUBLIC_HTTPS.studio },
    { role: "运营台 admin", host: ADMIN_HOST, url: PUBLIC_HTTPS.admin },
  ];
}
