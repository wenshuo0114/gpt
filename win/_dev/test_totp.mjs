/**
 * 端到端测试：注册 → 登录 → 2FA 绑定 → 带码登录。
 * 用真实 HTTP 打本机接口，动态码按 RFC 6238 算出来。
 */
const 站点 = "http://127.0.0.1:8081";
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32解码(text) {
  const clean = String(text).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, 值 = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    值 = (值 << 5) | idx;
    bits += 5;
    if (bits >= 8) { out.push((值 >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

function 动态码(secret, 步 = Math.floor(Date.now() / 30000)) {
  const key = base32解码(secret);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(0, 0);
  buf.writeUInt32BE(步, 4);
  const h = require_hmac(key, buf);
  const off = h[h.length - 1] & 0x0f;
  const num = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(num % 1_000_000).padStart(6, "0");
}

import crypto from "node:crypto";
function require_hmac(key, buf) {
  return crypto.createHmac("sha1", key).update(buf).digest();
}

async function 请求(path, { method = "GET", body, token } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(站点 + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain */ }
  return { status: res.status, json, text };
}

const 邮箱 = `totp-${Date.now()}@local.sh`;
const 口令 = "700520";

const 注册 = await 请求("/api/shuogpt/auth/register", { method: "POST", body: { email: 邮箱, password: 口令, name: "TOTP Test" } });
console.log("注册", 注册.status, 注册.json?.email);

const 登录1 = await 请求("/api/shuogpt/auth/login", { method: "POST", body: { email: 邮箱, password: 口令 } });
console.log("首次登录", 登录1.status, Boolean(登录1.json?.access_token));
const token = 登录1.json.access_token;

const 设置 = await 请求("/api/shuogpt/auth/2fa/setup", { method: "POST", body: {}, token });
console.log("2FA setup", 设置.status, "secret=", 设置.json?.secret, "uri前缀=", String(设置.json?.otpauth_url || "").slice(0, 32));

const 码 = 动态码(设置.json.secret);
const 确认 = await 请求("/api/shuogpt/auth/2fa/confirm", { method: "POST", body: { code: 码, totp_code: 码 }, token });
console.log("2FA confirm", 确认.status, JSON.stringify(确认.json), "码=", 码);

const 我 = await 请求("/api/shuogpt/users/me", { token });
console.log("me", 我.status, "totp_enabled=", 我.json?.totp_enabled);

const 错误码登录 = await 请求("/api/shuogpt/auth/login", { method: "POST", body: { email: 邮箱, password: 口令, totp_code: "000000" } });
console.log("错码登录（应 401）", 错误码登录.status, 错误码登录.json?.detail);

const 无码登录 = await 请求("/api/shuogpt/auth/login", { method: "POST", body: { email: 邮箱, password: 口令 } });
console.log("无码登录（应 401 + totp_required）", 无码登录.status, 无码登录.json?.detail, 无码登录.json?.totp_required);

const 好码 = 动态码(设置.json.secret);
const 对码登录 = await 请求("/api/shuogpt/auth/login", { method: "POST", body: { email: 邮箱, password: 口令, totp_code: 好码 } });
console.log("对码登录（应 200）", 对码登录.status, Boolean(对码登录.json?.access_token));
