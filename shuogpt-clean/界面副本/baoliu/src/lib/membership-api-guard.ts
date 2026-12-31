/**
 * Edge guard for official API creates (personas / sub-accounts).
 * Counts against MEMBERSHIP_QUOTAS; VPS must still enforce the same numbers.
 */
import { PUBLIC_HTTPS } from "@/lib/site-config";
import { quotasForMembershipTier, normalizeMembershipTier } from "@/lib/membership-quotas";

function authHeader(request: Request): string | null {
  const auth = request.headers.get("authorization")?.trim();
  if (!auth) return null;
  for (let i = 0; i < auth.length; i++) {
    if (auth.charCodeAt(i) > 255) return null;
  }
  return auth;
}

async function fetchJson(path: string, auth: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`${PUBLIC_HTTPS.api}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: auth,
      },
      signal: ctrl.signal,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function countList(data: unknown): number {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    if (Array.isArray(o.items)) return o.items.length;
    if (Array.isArray(o.results)) return o.results.length;
    if (Array.isArray(o.personas)) return o.personas.length;
    if (Array.isArray(o.sub_accounts)) return o.sub_accounts.length;
    if (Array.isArray(o.members)) return o.members.length;
    if (Array.isArray(o.children)) return o.children.length;
    if (typeof o.total === "number" && Number.isFinite(o.total)) return o.total;
  }
  return 0;
}

function tierFromMe(data: unknown): string {
  if (!data || typeof data !== "object") return "free";
  const o = data as Record<string, unknown>;
  return String(o.user_tier ?? o.tier ?? o.plan ?? "free");
}

/** POST create persona — return Response to block, or null to continue proxy. */
export async function assertCanCreatePersona(request: Request): Promise<Response | null> {
  const auth = authHeader(request);
  if (!auth) {
    return Response.json({ detail: "需要登录后才能创建人设", code: "auth_required" }, { status: 401 });
  }

  const me = await fetchJson("/users/me", auth);
  if (!me.ok) {
    return Response.json(
      { detail: "无法校验会员档位，请重新登录后再试", code: "me_unavailable" },
      { status: me.status === 401 ? 401 : 503 },
    );
  }

  const tier = normalizeMembershipTier(tierFromMe(me.data));
  const limit = quotasForMembershipTier(tier).personas;

  const list = await fetchJson("/personas", auth);
  if (!list.ok) {
    return Response.json(
      {
        detail: "无法校验人设额度，创建已拦截。请稍后重试或联系官方。",
        code: "persona_quota_check_failed",
      },
      { status: 503 },
    );
  }

  const count = countList(list.data);
  if (count >= limit) {
    return Response.json(
      {
        detail: `当前套餐最多 ${limit} 个人设（免费 1 · 初级 3 · 中级 5 · 高级 8），已用 ${count}。请升级会员或删除不用的人设。`,
        code: "persona_quota",
        limit,
        used: count,
        tier,
      },
      { status: 403 },
    );
  }

  return null;
}

/** POST create sub-account — return Response to block, or null to continue proxy. */
export async function assertCanCreateSubAccount(request: Request): Promise<Response | null> {
  const auth = authHeader(request);
  if (!auth) {
    return Response.json({ detail: "需要登录后才能创建子账号", code: "auth_required" }, { status: 401 });
  }

  const me = await fetchJson("/users/me", auth);
  if (!me.ok) {
    return Response.json(
      { detail: "无法校验会员档位，请重新登录后再试", code: "me_unavailable" },
      { status: me.status === 401 ? 401 : 503 },
    );
  }

  const tier = normalizeMembershipTier(tierFromMe(me.data));
  const limit = quotasForMembershipTier(tier).subAccounts;
  if (limit <= 0) {
    return Response.json(
      {
        detail: "当前套餐子账号席位为 0（免费/初级无子账号；中级 2 · 高级 5）。请升级会员。",
        code: "sub_account_quota",
        limit: 0,
        used: 0,
        tier,
      },
      { status: 403 },
    );
  }

  // Prefer existing-network path `/team/members`; fall back to legacy list / me.
  let count = 0;
  const team = await fetchJson("/team/members", auth);
  if (team.ok) {
    count = countList(team.data);
  } else {
    const legacy = await fetchJson("/sub-accounts", auth);
    if (legacy.ok) {
      count = countList(legacy.data);
    } else if (me.data && typeof me.data === "object") {
      const o = me.data as Record<string, unknown>;
      count = countList(o.sub_accounts ?? o.children ?? o.child_users ?? o.members);
    } else {
      return Response.json(
        {
          detail: "无法校验子账号额度，创建已拦截。请稍后重试或联系官方。",
          code: "sub_account_quota_check_failed",
        },
        { status: 503 },
      );
    }
  }

  if (count >= limit) {
    return Response.json(
      {
        detail: `当前套餐最多 ${limit} 个子账号（中级 2 · 高级 5），已用 ${count}。请升级或删除不用的席位。`,
        code: "sub_account_quota",
        limit,
        used: count,
        tier,
      },
      { status: 403 },
    );
  }

  return null;
}
