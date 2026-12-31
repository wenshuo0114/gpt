import { PUBLIC_HTTPS } from "@/lib/site-config";
import { WORKBENCH_AUTH_HEADER } from "@/lib/lab-headers";
import type { Tier } from "@/lib/account-contract";

export type VerifiedWorkbenchUser = {
  userId: string;
  email?: string;
  tier: Tier;
};

function parseTier(raw: unknown): Tier {
  const t = String(raw ?? "free").trim().toLowerCase();
  if (!t || t === "free" || t === "trial") return "free";
  if (t === "starter" || t === "basic" || t === "入门" || t === "初级") return "starter";
  if (t === "pro" || t === "intermediate" || t === "mid" || t === "plus" || t === "中级") return "pro";
  if (
    t === "elite" ||
    t === "premium" ||
    t === "vip" ||
    t === "team" ||
    t === "member" ||
    t === "advanced" ||
    t === "高级" ||
    t === "企业"
  ) {
    return "elite";
  }
  return "free";
}

function bearerFrom(value: string): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(value.trim());
  return match?.[1] || null;
}

function bearerToken(request: Request): string | null {
  return (
    bearerFrom(request.headers.get(WORKBENCH_AUTH_HEADER) || "") ||
    bearerFrom(request.headers.get("authorization") || "")
  );
}

function stableUserId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const raw = row.id ?? row.user_id ?? row.userId;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return null;
}

/** Verify the browser bearer against the fixed SHUOGPT identity endpoint. */
export async function verifyWorkbenchRequest(
  request: Request,
): Promise<VerifiedWorkbenchUser | null> {
  const token = bearerToken(request);
  if (!token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    // 本机集成：没配 API 主机时，用本机账号接口校验（http://127.0.0.1:8081/api/shuogpt）
    const 本机接口 = "http://127.0.0.1:8081/api/shuogpt";
    const 校验源 = PUBLIC_HTTPS.api || 本机接口;
    const response = await fetch(`${校验源}/users/me`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 SHUOGPT-Web/1.0",
        "X-Client-Version": request.headers.get("x-client-version") || "",
        "Accept-Language": request.headers.get("accept-language") || "",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`API HTTP ${response.status}: ${text.slice(0, 150)}`);
    }
    const data = (await response.json()) as unknown;
    const userId = stableUserId(data);
    if (!userId) {
      throw new Error(`Missing userId in response: ${JSON.stringify(data).slice(0, 150)}`);
    }
    const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const email = typeof row.email === "string" ? row.email : undefined;
    const tier = parseTier(row.user_tier || row.plan);
    return { userId, email, tier };
  } finally {
    clearTimeout(timer);
  }
}
