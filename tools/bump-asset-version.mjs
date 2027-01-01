// Update the HTML cache tag and the version metadata consumed by the manifest generator.
//
// 为什么必须做：页面用 ?vNN 当缓存钥匙，而 App 内置站点（LocalSiteHandler）
// 返回的响应没有 Cache-Control，WebView 会按默认启发式缓存。
// 改了 board.js / client.js / app.css 却不提这个号，热更新虽然把文件换了，
// 客户端仍可能继续用缓存里的旧脚本 —— 表现就是"推送了但用户那边没变化"。
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TARGET = process.argv[2];
if (!/^v\d+$/.test(TARGET)) throw new Error("Usage: node tools/bump-asset-version.mjs vNN");

const docs = fileURLToPath(new URL("../docs/", import.meta.url));
const versionFile = join(docs, "version.json");
const versionInfo = JSON.parse(readFileSync(versionFile, "utf8"));
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    if (name.endsWith(".html")) files.push(full);
  }
})(docs);

// 完整版站内切页时沿用首个文档的 CSP。仅允许本站、Turnstile、状态组件以及已知的内联代码。
const fullPages = new Set(["index", "login", "auth", "security", "publish", "timemachine", "holidays"]
  .map(name => join(docs, `${name}.html`)));
const simpleAuth = new Set(["login", "auth", "security"].map(name => join(docs, "simple", `${name}.html`)));
const sources = "'self' https://challenges.cloudflare.com https://statuspage.flashcat.cloud";
const scripts = new Set();
const handlers = new Set();
const hash = text => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
for (const page of fullPages) {
  const html = readFileSync(page, "utf8").replace(/\r\n?/g, "\n");
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) scripts.add(hash(code));
  for (const [, code] of html.matchAll(/\sonclick="([^"]+)"/g)) handlers.add(hash(code));
}

let touched = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  let next = text.replace(/\?v\d+/g, `?${TARGET}`);
  if (fullPages.has(file) || simpleAuth.has(file)) {
    const inline = fullPages.has(file) ? ` ${[...scripts].join(" ")}; script-src-attr 'unsafe-hashes' ${[...handlers].join(" ")}` : "";
    const policy = `script-src ${sources}${inline}; frame-src ${sources}`;
    const meta = `    <meta http-equiv="Content-Security-Policy" content="${policy}" />`;
    next = next.replace(/(<meta charset="UTF-8" \/>\r?\n)(?:    <meta http-equiv="Content-Security-Policy" .*?\/>\r?\n)?/,
      (_, charset) => charset + meta + (charset.endsWith("\r\n") ? "\r\n" : "\n"));
  }
  if (next === text) continue;
  writeFileSync(file, next);
  const before = [...new Set(text.match(/\?v\d+/g) || [])].join(",");
  console.log(`${relative(docs, file)}: ${before} → ?${TARGET}`);
  touched += 1;
}
if (versionInfo.assetVersion !== TARGET) {
  versionInfo.assetVersion = TARGET;
  writeFileSync(versionFile, `${JSON.stringify(versionInfo, null, 2)}\n`);
}
console.log(`共改动 ${touched} 个文件`);
