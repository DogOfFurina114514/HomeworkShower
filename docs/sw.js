/* Static files only. Live homework, account data and third-party requests stay on the network. */
const scope = new URL(self.registration.scope);
const store = caches.open(`hs-static-v1:${scope.pathname}`);
const catalogKey = new URL("__hs_release__", scope);
const excluded = new Set([".nojekyll", "CNAME", "manifest.json", "version.json", "sw.js"]);
const inflight = new Map();
const warmJobs = new Map();
const included = (path) => !excluded.has(path);
const manifestUrl = new URL("manifest.json", scope);
let catalog;
let update;
let lastCheck = 0;

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function snapshot(manifest) {
  if (!Number.isSafeInteger(manifest.versionCode) || manifest.versionCode < 1 ||
      !/^v\d+$/.test(manifest.assetVersion) || !Array.isArray(manifest.files)) {
    throw new Error("Invalid web manifest");
  }
  const paths = new Map();
  for (const file of manifest.files) {
    if (typeof file.path !== "string" ||
        !/^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[a-zA-Z0-9._/-]+$/.test(file.path) ||
        file.path.includes("//") || file.path.endsWith("/") ||
        !/^[a-f0-9]{64}$/.test(file.hash) || !Number.isSafeInteger(file.bytes) || file.bytes < 0 ||
        paths.has(file.path)) throw new Error("Invalid web asset");
    paths.set(file.path, file);
  }
  if (!paths.has("index.html")) throw new Error("No entry page");
  return { manifest, paths, tag: manifest.assetVersion };
}

function readCatalog() {
  if (!catalog) catalog = store.then(async (cache) => {
    const saved = await cache.match(catalogKey);
    if (!saved) return [];
    try { return (await saved.json()).map(snapshot); } catch (error) { return []; }
  });
  return catalog;
}

function entryKey(file) {
  const url = new URL(file.path, scope);
  url.searchParams.set("hs-sha256", file.hash);
  return url.href;
}

function downloadTimeout(file) {
  const bytes = Number(file && file.bytes) || 0;
  return Math.max(60000, Math.min(240000, Math.ceil(bytes / 20)));
}

async function timedRead(url, options, ms, consume) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, redirect: "error" });
    if (!response.ok || response.status !== 200) throw new Error(`HTTP ${response.status}`);
    return await consume(response);
  } finally {
    clearTimeout(timer);
  }
}

function saveAsset(file, release, refresh = false) {
  const key = entryKey(file);
  if (!inflight.has(key)) {
    const operation = store.then(async (cache) => {
      const saved = await cache.match(key, { ignoreVary: true });
      if (saved) return saved;
      const url = new URL(file.path, scope);
      url.search = release.tag;
      return timedRead(url, { cache: refresh ? "reload" : "default" }, downloadTimeout(file), async (response) => {
        const bytes = await response.clone().arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
        if (bytes.byteLength !== file.bytes || hash !== file.hash) throw new Error(`Wrong file hash: ${file.path}`);
        await cache.put(key, response.clone());
        return response;
      });
    }).finally(() => inflight.delete(key));
    inflight.set(key, operation);
  }
  return inflight.get(key).then((response) => response.clone());
}

async function pool(files, run) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, files.length) }, async () => {
    while (next < files.length) await run(files[next++]);
  }));
}

function warmRelease(release) {
  if (!release) return Promise.resolve();
  if (warmJobs.has(release.tag)) return warmJobs.get(release.tag);
  const files = [...release.paths.values()].filter((file) => included(file.path));
  // 页面刚加载过的文件优先复用 HTTP 缓存；确实没有或校验失败时再强制重下。
  const job = pool(files, (file) =>
    saveAsset(file, release).catch(() => saveAsset(file, release, true)).catch(() => {}))
    .finally(() => warmJobs.delete(release.tag));
  warmJobs.set(release.tag, job);
  return job;
}

function checkForUpdate() {
  if (update) return update;
  if (Date.now() - lastCheck < 30000) return readCatalog();
  lastCheck = Date.now();
  update = readCatalog().then(async ([active, prior]) => {
    const latest = snapshot(await timedRead(manifestUrl, { cache: "no-store" }, 8000, (response) => response.json()));
    if (active && latest.manifest.versionCode <= active.manifest.versionCode) return [active, prior].filter(Boolean);

    // Stage only changed paths. The old catalog stays usable if any download fails.
    if (active) {
      const changed = [...latest.paths.values()].filter((file) =>
        included(file.path) && active.paths.get(file.path)?.hash !== file.hash);
      await pool(changed, (file) => saveAsset(file, latest, true));
    }
    const next = active ? [latest, active] : [latest];
    const cache = await store;
    await cache.put(catalogKey, new Response(JSON.stringify(next.map((item) => item.manifest))));
    catalog = Promise.resolve(next);

    if (prior) {
      for (const [path, file] of prior.paths) {
        if (included(path) && !next.some((item) => item.paths.get(path)?.hash === file.hash)) {
          await cache.delete(entryKey(file), { ignoreVary: true });
        }
      }
    }
    return next;
  }).catch(() => readCatalog()).finally(() => { update = null; });
  return update;
}

async function releases() {
  const saved = await readCatalog();
  return saved.length ? saved : checkForUpdate();
}

function fileFor(path, release) {
  const raw = path.slice(scope.pathname.length);
  if (raw === "simple") return null; // Preserve the server's trailing-slash redirect.
  const file = raw.endsWith("/") || !raw ? `${raw}index.html` : raw;
  return release.paths.get(file) || release.paths.get(`${file}.html`);
}

async function serve(request, url) {
  // 只读已落盘清单，首访/未缓存时直接走网络，不等待整文件下载校验再回给页面。
  const saved = await readCatalog();
  const tag = request.mode !== "navigate" && /^\?v\d+$/.test(url.search) ? url.search.slice(1) : "";
  const release = tag ? saved.find((item) => item.tag === tag) : saved[0];
  if (!release) return fetch(request);
  const file = fileFor(url.pathname, release);
  if (!file || !included(file.path)) return fetch(request);
  try {
    const cache = await store;
    const hit = await cache.match(entryKey(file), { ignoreVary: true });
    if (hit) return hit;
  } catch (error) {
    /* 缓存不可用时退回网络 */
  }
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname) ||
      excluded.has(url.pathname.slice(scope.pathname.length)) || request.headers.has("range") ||
      (request.mode !== "navigate" && url.search && !/^\?v\d+$/.test(url.search))) return;
  if (request.mode === "navigate") event.waitUntil(checkForUpdate());
  event.respondWith(serve(request, url));
});

self.addEventListener("message", (event) => {
  const { data } = event;
  if (data?.type === "hs-check") {
    // 首访接管页面时只检查清单，不并发预热全部文件，避免和首屏抢带宽。
    event.waitUntil(checkForUpdate());
    return;
  }
  if (data?.type !== "hs-warm") return;
  event.waitUntil(releases().then(async (saved) => {
    const release = saved[0];
    if (!release) return;
    const priority = Array.isArray(data.paths)
      ? [...new Set(data.paths)].slice(0, 100)
          .filter((path) => typeof path === "string" && path.startsWith(scope.pathname))
          .map((path) => fileFor(path, release))
          .filter((file) => file && included(file.path))
      : [];
    if (priority.length) {
      await pool(priority, (file) => saveAsset(file, release).catch(() => {}));
    }
    await warmRelease(release);
  }));
});
