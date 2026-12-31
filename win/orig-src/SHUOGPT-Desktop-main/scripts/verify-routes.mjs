#!/usr/bin/env node

const base = (process.argv[2] || process.env.SHUOGPT_VERIFY_BASE || "http://localhost:8083")
  .replace(/\/+$/, "");

const paths = [
  { path: "/", kind: "html" },
  { path: "/contact", kind: "html" },
  { path: "/admin", kind: "html" },
  { path: "/admin/login", kind: "html" },
  { path: "/plans", kind: "html" },
  { path: "/download", kind: "html" },
  { path: "/releases/latest.json", kind: "release-manifest" },
  { path: "/api/shuogpt/catalog/products", kind: "catalog" },
];

const timeoutMs = 12_000;

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, redirect: "manual" });
  } finally {
    clearTimeout(timer);
  }
}

let failed = 0;
for (const route of paths) {
  const { path, kind } = route;
  const url = `${base}${path}`;
  try {
    const res = await fetchWithTimeout(url);
    const ct = res.headers.get("content-type") || "";
    let ok = res.status >= 200 && res.status < 500 && res.status !== 404;
    let reason = "";

    if (ok && kind === "html") {
      const text = await res.text();
      ok = ct.includes("text/html") && text.includes("SHUOGPT");
      reason = ok ? "" : "expected SHUOGPT html";
    }

    if (ok && kind === "release-manifest") {
      const json = await res.json();
      ok = json?.product === "SHUOGPT Desktop" && json?.files?.windows?.sha256;
      reason = ok ? "" : "expected SHUOGPT Desktop release manifest";
    }

    if (ok && kind === "catalog") {
      const json = await res.json();
      const products = Array.isArray(json) ? json : json?.products ?? json?.items;
      ok = Array.isArray(products);
      reason = ok ? "" : "expected product catalog array";
    }

    console.log(`${ok ? "OK " : "BAD"} ${res.status} ${path} ${ct}${reason ? ` · ${reason}` : ""}`);
    if (!ok) failed++;
  } catch (error) {
    failed++;
    console.log(`BAD 000 ${path} ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failed > 0) {
  console.error(`Route verification failed: ${failed} path(s) failed for ${base}`);
  process.exit(1);
}

console.log(`Route verification passed for ${base}`);
