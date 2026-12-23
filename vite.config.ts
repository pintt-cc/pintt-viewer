// 建置設定。
// - src/shared 是從 PinTT 網站原樣複製來的元件（文章內文、推文、圖片放大）；它們用的 next/link、next/router 換成這裡的小替身
// - 建置完產生 sw.js（service worker）：把程式檔存在裝置上，下次開啟不用等網路，離線也開得起來
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

function serviceWorker(): Plugin {
  return {
    name: "pintt-viewer-sw",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith(".map") && f !== "index.html").map((f) => "/" + f).sort();
      const shell = ["/", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png", ...files];
      const version = createHash("sha256").update(shell.join("\n")).digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "sw.js", source: SW.replace("__SHELL__", JSON.stringify(shell)).replace("__VERSION__", version) });
    },
  };
}

// 這段原樣寫進 sw.js
const SW = `// pintt-viewer 的 service worker（建置時產生，請勿手改）
const VERSION = "__VERSION__";
const SHELL = __SHELL__;
const SHELL_CACHE = "shell-" + VERSION;
const IMG_CACHE = "img-1";
const IMG_MAX = 400;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL_CACHE && k !== IMG_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - IMG_MAX))) await cache.delete(k);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // 開啟任何網址都先給存在裝置上的首頁（畫面由程式自己依網址決定），背景再更新
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match("/");
      const fresh = fetch("/", { cache: "no-cache" }).then((r) => { if (r.ok) cache.put("/", r.clone()); return r; });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fresh;
    })());
    return;
  }
  if (SHELL.includes(url.pathname)) {
    e.respondWith(caches.open(SHELL_CACHE).then((c) => c.match(url.pathname)).then((hit) => hit || fetch(req)));
    return;
  }
  // 本站做的縮圖：看過的留在裝置上（離線時列表還有圖），最多 IMG_MAX 張
  if (url.pathname.startsWith("/api/th/") || url.pathname.startsWith("/api/lp/")) {
    e.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) { cache.put(req, r.clone()); e.waitUntil(trim(cache)); }
      return r;
    })());
  }
});
`;

export default defineConfig({
  plugins: [react(), serviceWorker()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: here("./src/shared/") },
      { find: "next/link", replacement: here("./src/shims/link.tsx") },
      { find: "next/router", replacement: here("./src/shims/router.ts") },
    ],
  },
  build: { target: "es2022", sourcemap: false, assetsInlineLimit: 0 },
  // 開發時把 /api 轉給正式站或本機的 PinTT（VIEWER_API 指定）
  server: { proxy: { "/api": { target: process.env.VIEWER_API ?? "http://localhost:3000", changeOrigin: true } } },
});
