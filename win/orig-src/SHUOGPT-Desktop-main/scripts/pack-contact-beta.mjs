import { packager } from "@electron/packager";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";

const require = createRequire(import.meta.url);
const electronVersion = require("electron/package.json").version;

const ACCEPTANCE_README = `SHUOGPT 联系人 · 内测验收说明（请先读）
========================================

用途：功能测试与验收。非正式上线；不对外卖；本阶段不收费。
禁止：非法用途；仅可整理合规途径获取的联系人。
责任：内测用户对自己行为负责。详见产品内 /terms 第 7 节。

怎么用
------
1) 本机开发服：先在本仓运行 bun run dev，再双击 SHUOGPT-Contact-Beta.exe
   （默认连 http://127.0.0.1:8081/contact）
2) 联网验收：未开 dev 时，exe 会打开 https://ai.shuogpt.com/contact

重要限制
--------
· exe 不能离线独跑整站（架构是 Cloudflare Worker，不是本机常驻服务）
· 联系人名单存在本机浏览器 localStorage，不会上传到 Partner 服务器
· 仅私密交给验收同学，不要挂公网下载页当正式产品

验收可测
--------
· 多格式导入（CSV / Excel / 粘贴 / 拖文件）
· 性别 / 年龄（选填列会自动识别）
· 前缀筛选、分卷导出（100～20000 条/卷）
· 与账号运营共用本地底库逻辑

有问题联系 SHUO / 技术支持渠道。
`;

try {
  const paths = await packager({
    dir: process.cwd(),
    name: "SHUOGPT-Contact-Beta",
    platform: "win32",
    arch: "x64",
    out: "electron-release",
    overwrite: true,
    electronVersion,
    appVersion: "0.1.0-beta",
    // Nitro server must live on a real filesystem path (utilityProcess cannot run from asar).
    asar: {
      unpack: "**/.output/**",
    },
    ignore: [/\/src($|\/)/, /\/electron-release($|\/)/],
  });

  for (const outDir of paths) {
    const readmePath = path.join(outDir, "验收说明-请先读.txt");
    await fs.writeFile(readmePath, ACCEPTANCE_README, "utf8");
    console.log("WROTE", readmePath);
  }

  console.log("OK", paths);
} catch (e) {
  console.error("FAIL", e);
  process.exit(1);
}
