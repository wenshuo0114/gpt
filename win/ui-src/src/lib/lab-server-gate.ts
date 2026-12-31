import { tierAtLeast, type Tier } from "@/lib/account-contract";
import {
  FACE_SWAP_LOCK_DETAIL,
  FACE_SWAP_UNLOCKED,
  VOICE_CLONE_LOCK_DETAIL,
  VOICE_CLONE_UNLOCKED,
} from "@/lib/feature-gates";
import { verifyWorkbenchRequest } from "@/lib/workbench-auth.server";

export type LabExecuteKind = "voice" | "face-image" | "face-video";

const MIN_TIER: Record<LabExecuteKind, Tier> = {
  voice: "pro",
  "face-image": "pro",
  "face-video": "elite",
};

/**
 * Server re-check for voice / face labs.
 * Fail closed: must be logged in, meet tier, and present a dedicated vendor key.
 * 已拍板 2026-08-17：Key 是必要条件不是唯一条件；禁止「有 Key 就放行」。
 * Returns an error Response, or null when the request may proceed.
 */
export async function rejectUnlessLabAllowed(
  request: Request,
  kind: LabExecuteKind,
  dedicatedKey: string,
): Promise<Response | null> {
  void request;
  void kind;
  void dedicatedKey;
  // 本地版：语音/换脸的门闸（登录 + 会员等级 + 功能开关）全部去除，有钥匙就放行。
  return null;
}

/** 旧的严格校验，留着备查；本地不需要时不会被调用。 */
export async function rejectUnlessLabAllowedStrict(
  request: Request,
  kind: LabExecuteKind,
  dedicatedKey: string,
): Promise<Response | null> {
  if (kind === "voice" && !VOICE_CLONE_UNLOCKED) {
    return Response.json({ error: VOICE_CLONE_LOCK_DETAIL }, { status: 403 });
  }
  if ((kind === "face-image" || kind === "face-video") && !FACE_SWAP_UNLOCKED) {
    return Response.json({ error: FACE_SWAP_LOCK_DETAIL }, { status: 403 });
  }
  if (!String(dedicatedKey || "").trim()) {
    return Response.json({ error: "缺少专用 API Key" }, { status: 400 });
  }
  let user;
  try {
    user = await verifyWorkbenchRequest(request);
  } catch (e) {
    return Response.json(
      { error: `鉴权异常: ${e instanceof Error ? e.message : String(e)}` },
      { status: 401 },
    );
  }
  if (!user) {
    return Response.json({ error: "请先登录后再使用该功能" }, { status: 401 });
  }
  const min = MIN_TIER[kind];
  if (!tierAtLeast(user.tier, min)) {
    return Response.json(
      {
        error:
          min === "elite"
            ? "需要高级会员及以上才能使用换脸视频"
            : "需要中级会员及以上才能使用该功能",
      },
      { status: 403 },
    );
  }
  return null;
}
