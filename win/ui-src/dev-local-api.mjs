/**
 * 本机账号接口（真实实现，不是模拟）。
 *
 * 前端调的是同源 /api/shuogpt/auth/login 等；这里在 dev 服务器上先接住，
 * 用本机 data/accounts.json 存账号（scrypt 散列）和会话 token。
 * 没有绕过登录，也没有伪造成功：口令错就是 401，没 token 就是 401。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function 数据文件(rootDir) {
  return path.join(rootDir, "data", "accounts.json");
}

function 读库(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { users: [], sessions: {} };
  }
}

function 写库(file, db) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 临时 = file + ".tmp";
  fs.writeFileSync(临时, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(临时, file);
}

function 口令散列(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("hex");
}

function 公开用户(user) {
  return {
    id: user.id,
    parent_id: null,
    email: user.email,
    plan: user.plan || "free",
    user_tier: user.user_tier || "free",
    is_active: true,
    character_quota: 0,
    contact_quota: 0,
    created_at: user.created_at,
    email_verified: true,
    totp_enabled: Boolean(user.totp_enabled),
    is_admin: false,
  };
}

// ---------- TOTP（RFC 6238，SHA1 / 30 秒 / 6 位）----------
const B32字母 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32编码(buf) {
  let bits = 0;
  let 值 = 0;
  let out = "";
  for (const b of buf) {
    值 = (值 << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32字母[(值 >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32字母[(值 << (5 - bits)) & 31];
  return out;
}

function base32解码(text) {
  const clean = String(text).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let 值 = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32字母.indexOf(ch);
    if (idx < 0) continue;
    值 = (值 << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((值 >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function 动态码(secret, 步 = Math.floor(Date.now() / 30000)) {
  const key = base32解码(secret);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(0, 0);
  buf.writeUInt32BE(步, 4);
  const h = crypto.createHmac("sha1", key).update(buf).digest();
  const off = h[h.length - 1] & 0x0f;
  const num =
    ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(num % 1_000_000).padStart(6, "0");
}

function 校验动态码(secret, code) {
  const 输入 = String(code || "").trim();
  if (!/^\d{6}$/.test(输入) || !secret) return false;
  const now = Math.floor(Date.now() / 30000);
  for (const d of [-1, 0, 1]) {
    if (动态码(secret, now + d) === 输入) return true;
  }
  return false;
}

function 当前用户(req, db) {
  const auth = String(req.headers.authorization || "");
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const 会话 = token ? db.sessions[token] : null;
  return 会话 ? db.users.find((u) => u.id === 会话.user_id) || null : null;
}

function 发(res, code, body) {
  res.statusCode = code;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function 读体(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 1_000_000) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve(null);
      }
    });
  });
}

export function 本机账号插件(项目目录) {
  const file = 数据文件(项目目录);

  return {
    name: "shuogpt:local-account-api",
    configureServer(server) {
      server.middlewares.use("/api/shuogpt", async (req, res, next) => {
        const url = (req.url || "").split("?")[0].replace(/\/+$/, "") || "/";
        const method = (req.method || "GET").toUpperCase();
        const db = 读库(file);

        // 健康检查
        if (method === "GET" && (url === "/health" || url === "/")) {
          return 发(res, 200, { status: "ok", mode: "local", users: db.users.length });
        }

        // 注册
        if (method === "POST" && url === "/auth/register") {
          const body = await 读体(req);
          if (!body || !body.email || !body.password) {
            return 发(res, 422, { detail: "邮箱和口令都要填" });
          }
          const email = String(body.email).trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            return 发(res, 422, { detail: "邮箱格式不对" });
          }
          if (String(body.password).length < 6) {
            return 发(res, 422, { detail: "口令至少 6 位" });
          }
          if (db.users.some((u) => u.email === email)) {
            return 发(res, 409, { detail: "这个邮箱已注册" });
          }
          const salt = crypto.randomBytes(16).toString("hex");
          const user = {
            id: db.users.length + 1,
            email,
            name: typeof body.name === "string" ? body.name.slice(0, 80) : "",
            salt,
            hash: 口令散列(body.password, salt),
            plan: "free",
            user_tier: "free",
            created_at: new Date().toISOString(),
          };
          db.users.push(user);
          写库(file, db);
          return 发(res, 200, 公开用户(user));
        }

        // 登录
        if (method === "POST" && url === "/auth/login") {
          const body = await 读体(req);
          if (!body || !body.email || !body.password) {
            return 发(res, 422, { detail: "邮箱和口令都要填" });
          }
          const email = String(body.email).trim().toLowerCase();
          const user = db.users.find((u) => u.email === email);
          if (!user) {
            return 发(res, 401, { detail: "邮箱或口令不对" });
          }
          const 尝试 = 口令散列(body.password, user.salt);
          const 一致 =
            尝试.length === user.hash.length &&
            crypto.timingSafeEqual(Buffer.from(尝试, "hex"), Buffer.from(user.hash, "hex"));
          if (!一致) {
            return 发(res, 401, { detail: "邮箱或口令不对" });
          }
          // 已绑定 2FA 的账号，登录必须带 6 位动态码
          if (user.totp_enabled) {
            const 码 = String(body.totp_code || body.totpCode || "").trim();
            if (!码) {
              return 发(res, 401, {
                detail: "需要 2FA 动态码",
                detail_code: "totp_required",
                totp_required: true,
              });
            }
            if (!校验动态码(user.totp_secret, 码)) {
              return 发(res, 401, { detail: "2FA 动态码不对", totp_required: true });
            }
          }
          const token = crypto.randomBytes(32).toString("hex");
          db.sessions[token] = { user_id: user.id, at: new Date().toISOString() };
          // 只保留最近 200 个会话
          const keys = Object.keys(db.sessions);
          if (keys.length > 200) {
            for (const k of keys.slice(0, keys.length - 200)) delete db.sessions[k];
          }
          写库(file, db);
          return 发(res, 200, { access_token: token, token_type: "bearer" });
        }

        // 当前账号
        if (method === "GET" && url === "/users/me") {
          const auth = String(req.headers.authorization || "");
          const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
          const 会话 = token ? db.sessions[token] : null;
          const user = 会话 ? db.users.find((u) => u.id === 会话.user_id) : null;
          if (!user) return 发(res, 401, { detail: "未登录或登录已失效" });
          return 发(res, 200, 公开用户(user));
        }

        // 退出
        if (method === "POST" && url === "/auth/logout") {
          const auth = String(req.headers.authorization || "");
          const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
          if (token && db.sessions[token]) {
            delete db.sessions[token];
            写库(file, db);
          }
          return 发(res, 200, { ok: true });
        }

        // 双重验证：真实 TOTP（RFC 6238），secret 存本机账号库
        if (method === "POST" && url === "/auth/2fa/setup") {
          const user = 当前用户(req, db);
          if (!user) return 发(res, 401, { detail: "未登录" });
          if (!user.totp_secret) {
            user.totp_secret = base32编码(crypto.randomBytes(20));
            写库(file, db);
          }
          const 标签 = encodeURIComponent(`SHUOGPT:${user.email}`);
          const uri = `otpauth://totp/${标签}?secret=${user.totp_secret}&issuer=SHUOGPT&algorithm=SHA1&digits=6&period=30`;
          return 发(res, 200, {
            secret: user.totp_secret,
            otpauth_url: uri,
            otpauth_uri: uri,
            qr_uri: uri,
          });
        }

        if (method === "POST" && url === "/auth/2fa/confirm") {
          const user = 当前用户(req, db);
          if (!user) return 发(res, 401, { detail: "未登录" });
          const body = (await 读体(req)) || {};
          const 码 = String(body.totp_code || body.code || "").trim();
          if (!user.totp_secret) {
            return 发(res, 400, { detail: "还没生成二维码，请刷新后再绑" });
          }
          if (!校验动态码(user.totp_secret, 码)) {
            return 发(res, 400, { detail: "动态码不对，用手机验证器再看一次" });
          }
          user.totp_enabled = true;
          写库(file, db);
          return 发(res, 200, { ok: true, totp_enabled: true });
        }

        if (url.startsWith("/auth/2fa/")) {
          return 发(res, 404, { detail: "本机接口没有这个 2FA 动作" });
        }

        return next();
      });
    },
  };
}
