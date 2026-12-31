import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertCanCreatePersona,
  assertCanCreateSubAccount,
} from "../membership-api-guard";

function authReq(token = "Bearer tkn"): Request {
  return new Request("https://ai.shuogpt.com/api/shuogpt/personas", {
    method: "POST",
    headers: { Authorization: token },
  });
}

function installFetchMock(
  handler: (url: string) => { status: number; body: unknown },
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    const r = handler(url);
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: { "content-type": "application/json" },
    });
  });
}

describe("membership-api-guard", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("persona: 401 when no Authorization", async () => {
    const res = await assertCanCreatePersona(
      new Request("https://ai.shuogpt.com/api/shuogpt/personas", { method: "POST" }),
    );
    expect(res?.status).toBe(401);
    await expect(res?.json()).resolves.toMatchObject({ code: "auth_required" });
  });

  it("persona: free at 1 persona -> 403 persona_quota", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "free" } };
      if (url.endsWith("/personas")) return { status: 200, body: [{ id: 1 }] };
      return { status: 404, body: {} };
    });
    const res = await assertCanCreatePersona(authReq());
    expect(res?.status).toBe(403);
    const j = (await res?.json()) as Record<string, unknown>;
    expect(j.code).toBe("persona_quota");
    expect(j.limit).toBe(1);
    expect(j.used).toBe(1);
  });

  it("persona: starter 2 personas under limit 3 -> allow", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "starter" } };
      if (url.endsWith("/personas")) return { status: 200, body: [{ id: 1 }, { id: 2 }] };
      return { status: 404, body: {} };
    });
    expect(await assertCanCreatePersona(authReq())).toBeNull();
  });

  it("persona: pro at limit 5 -> 403", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { tier: "pro" } };
      if (url.endsWith("/personas")) return { status: 200, body: Array.from({ length: 5 }, (_, i) => ({ id: i })) };
      return { status: 404, body: {} };
    });
    const res = await assertCanCreatePersona(authReq());
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({ code: "persona_quota", limit: 5 });
  });

  it("persona: elite at limit 8 -> 403, under -> allow", async () => {
    let mock = installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "elite" } };
      if (url.endsWith("/personas")) return { status: 200, body: Array.from({ length: 8 }, (_, i) => ({ id: i })) };
      return { status: 404, body: {} };
    });
    expect((await assertCanCreatePersona(authReq()))?.status).toBe(403);
    mock.mockRestore();
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "elite" } };
      if (url.endsWith("/personas")) return { status: 200, body: Array.from({ length: 7 }, (_, i) => ({ id: i })) };
      return { status: 404, body: {} };
    });
    expect(await assertCanCreatePersona(authReq())).toBeNull();
  });

  it("sub-account: free (limit 0) -> 403 sub_account_quota", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "free" } };
      return { status: 200, body: [] };
    });
    const res = await assertCanCreateSubAccount(authReq());
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({ code: "sub_account_quota", limit: 0, used: 0 });
  });

  it("sub-account: starter (limit 0) -> 403 sub_account_quota", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "starter" } };
      return { status: 200, body: [] };
    });
    const res = await assertCanCreateSubAccount(authReq());
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({ code: "sub_account_quota", limit: 0, used: 0 });
  });

  it("sub-account: pro at limit 2 -> 403 sub_account_quota", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "pro" } };
      if (url.endsWith("/sub-accounts")) return { status: 200, body: [{ id: 1 }, { id: 2 }] };
      return { status: 404, body: {} };
    });
    const res = await assertCanCreateSubAccount(authReq());
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({ code: "sub_account_quota", limit: 2 });
  });

  it("sub-account: elite at limit 5 -> 403, under -> allow", async () => {
    let mock = installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "elite" } };
      if (url.endsWith("/sub-accounts")) return { status: 200, body: Array.from({ length: 5 }, (_, i) => ({ id: i })) };
      return { status: 404, body: {} };
    });
    expect((await assertCanCreateSubAccount(authReq()))?.status).toBe(403);
    mock.mockRestore();
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "elite" } };
      if (url.endsWith("/sub-accounts")) return { status: 200, body: Array.from({ length: 4 }, (_, i) => ({ id: i })) };
      return { status: 404, body: {} };
    });
    expect(await assertCanCreateSubAccount(authReq())).toBeNull();
  });

  it("sub-account: fallback count from me.sub_accounts when list fails", async () => {
    installFetchMock((url) => {
      if (url.endsWith("/users/me")) return { status: 200, body: { user_tier: "pro", sub_accounts: [{ id: 1 }, { id: 2 }] } };
      if (url.endsWith("/sub-accounts")) return { status: 500, body: {} };
      return { status: 404, body: {} };
    });
    const res = await assertCanCreateSubAccount(authReq());
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({ code: "sub_account_quota" });
  });
});

describe("membership quotas source of truth", () => {
  it("MEMBERSHIP_QUOTAS matches required seats free 1/0 starter 3/0 pro 5/2 elite 8/5", async () => {
    const { MEMBERSHIP_QUOTAS } = await import("../membership-quotas");
    expect(MEMBERSHIP_QUOTAS.free).toMatchObject({ personas: 1, subAccounts: 0 });
    expect(MEMBERSHIP_QUOTAS.starter).toMatchObject({ personas: 3, subAccounts: 0 });
    expect(MEMBERSHIP_QUOTAS.pro).toMatchObject({ personas: 5, subAccounts: 2 });
    expect(MEMBERSHIP_QUOTAS.elite).toMatchObject({ personas: 8, subAccounts: 5 });
  });
});
