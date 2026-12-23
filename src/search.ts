// 搜尋存在裝置上的文章：用 Rust 編成的 WebAssembly（core/）比對，不經過伺服器，離線也能搜。
// 第一次用到才載入（約一百多 KB），並把裝置上的文章讀進去；之後新存的文章會自動加入。
import type { Art } from "./store";
import { cachedArticle, eachArticle, metaOf, onRemoved, onSaved, ready } from "./store";
import init, { Corpus } from "./wasm/pintt_viewer_core.js";
import wasmUrl from "./wasm/pintt_viewer_core_bg.wasm?url";

export type LocalHit = { key: string; title: string; board: string; board_title: string; ts: number; net: number; field: "title" | "body" | "pushes"; before: string; match: string; after: string };

/** 給搜尋的三段文字；取前後文時要用同一份，位置才對得上 */
function fields(d: Art) {
  return {
    title: d.article.title ?? "",
    body: d.article.body ?? "",
    pushes: d.pushes.map((p) => (p.masked ? "" : p.content ?? "")).join("\n"),
  };
}

let corpus: Corpus | null = null;
let loading: Promise<Corpus> | null = null;
const add = (c: Corpus, key: string, d: Art) => {
  const f = fields(d);
  c.add(key, f.title, f.body, f.pushes, (Date.parse(d.article.posted_ts) || 0) / 1000);
};

export function loadCorpus(): Promise<Corpus> {
  return (loading ??= (async () => {
    await init({ module_or_path: wasmUrl });
    const c = new Corpus();
    await ready;
    await eachArticle((key, d) => add(c, key, d));
    corpus = c;
    return c;
  })());
}
onSaved((key, d) => { if (corpus) add(corpus, key, d); });
onRemoved((key) => corpus?.remove(key));

/** 搜尋花了多久（毫秒）、裝置上有幾篇：畫面上顯示 */
export type LocalResult = { hits: LocalHit[]; ms: number; docs: number };

export async function searchLocal(q: string, limit = 30): Promise<LocalResult> {
  const c = await loadCorpus();
  const t0 = performance.now();
  const raw = JSON.parse(c.search(q, limit)) as { key: string; field: LocalHit["field"]; at: number; len: number }[];
  const ms = performance.now() - t0;
  const hits: LocalHit[] = [];
  for (const h of raw) {
    const m = metaOf(h.key);
    const d = await cachedArticle(h.key);
    if (!m || !d) continue;
    // 位置是「第幾個字」：用字的陣列取，表情符號才不會算錯
    const chars = Array.from(fields(d)[h.field]);
    const from = Math.max(0, h.at - 24);
    hits.push({
      key: h.key, title: m.title, board: m.board, board_title: m.board_title, ts: m.ts, net: m.net, field: h.field,
      before: (from > 0 ? "…" : "") + chars.slice(from, h.at).join("").replace(/\s+/g, " "),
      match: chars.slice(h.at, h.at + h.len).join(""),
      after: chars.slice(h.at + h.len, h.at + h.len + 60).join("").replace(/\s+/g, " "),
    });
  }
  return { hits, ms, docs: c.len };
}
