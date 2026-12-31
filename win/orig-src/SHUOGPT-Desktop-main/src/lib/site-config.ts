/**
 * Public site hosts — NEVER hardcode only one machine path.
 * Override via Vite env (deploy / CF / VPS) so domains can change without code edits.
 *
 * .env.example / .env.local:
 *   VITE_PUBLIC_WORKBENCH_HOST=ai.shuogpt.com
 *   VITE_PUBLIC_WWW_HOST=www.shuogpt.com
 *   VITE_PUBLIC_API_HOST=api.shuogpt.com
 *   VITE_PUBLIC_STUDIO_HOST=studio.shuogpt.com
 *   VITE_PUBLIC_ADMIN_HOST=admin.shuogpt.com
 */

function envHost(key: string, fallback: string): string {
  try {
    const v =
      typeof import.meta !== "undefined" &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env?.[key];
    if (typeof v === "string" && v.trim()) return v.trim().toLowerCase().replace(/^https?:\/\//, "");
  } catch {
    /* ignore */
  }
  return fallback;
}

/** 产品主站（跨境翻译台） */
export const WORKBENCH_HOST = envHost("VITE_PUBLIC_WORKBENCH_HOST", "ai.shuogpt.com");
/** 品牌 / 落地 www */
export const WWW_HOST = envHost("VITE_PUBLIC_WWW_HOST", "www.shuogpt.com");
/** 自有 API */
export const API_HOST = envHost("VITE_PUBLIC_API_HOST", "api.shuogpt.com");
/** 运营控制台 */
export const STUDIO_HOST = envHost("VITE_PUBLIC_STUDIO_HOST", "studio.shuogpt.com");
/** 备用管理域名 */
export const ADMIN_HOST = envHost("VITE_PUBLIC_ADMIN_HOST", "admin.shuogpt.com");

export const PUBLIC_HTTPS = {
  workbench: `https://${WORKBENCH_HOST}`,
  www: `https://${WWW_HOST}`,
  api: `https://${API_HOST}`,
  studio: `https://${STUDIO_HOST}`,
  admin: `https://${ADMIN_HOST}`,
} as const;

export function workbenchUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${PUBLIC_HTTPS.workbench}${normalized}`;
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
