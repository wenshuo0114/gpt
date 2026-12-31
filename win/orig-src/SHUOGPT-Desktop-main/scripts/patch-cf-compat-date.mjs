/**
 * Nitro 常把 compatibility_date 写成「本机当天」；
 * Cloudflare API 按 UTC 判「未来日」会拒收（code 10021）。
 * 部署前压成 UTC 昨天，避免卡部署。
 */
import fs from "node:fs";
import path from "node:path";

const file = path.resolve(".output/server/wrangler.json");
if (!fs.existsSync(file)) {
  console.error(`missing ${file}`);
  process.exit(1);
}
const j = JSON.parse(fs.readFileSync(file, "utf8"));
const d = new Date();
d.setUTCDate(d.getUTCDate() - 1);
const safe = d.toISOString().slice(0, 10);
const prev = j.compatibility_date;
j.compatibility_date = safe;
fs.writeFileSync(file, `${JSON.stringify(j, null, 2)}\n`);
console.log(`compatibility_date: ${prev} → ${safe}`);
