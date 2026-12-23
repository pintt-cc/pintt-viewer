// 資料：向 PinTT 拿文章與列表，並存在這台裝置上（IndexedDB）。
//
// 順暢的關鍵都在這裡：
// - 開文章時先顯示裝置上的那一份（立刻有畫面），同時在背景向伺服器拿最新的換上
// - 列表出現後，先把前幾篇拿回來放著（prefetch）；手指一碰到某一篇也馬上去拿
// - 看過的留在裝置上，離線也能讀、能搜尋
//
// 裝置上的文章是暫存，不是永久備份：超過 KEEP_MS 沒向伺服器確認過就刪掉，
// 伺服器說已下架（404／410）也立刻刪掉。這樣原作者申請刪除後，舊內容不會一直留在讀者裝置上。
import type { ArticleData } from "@/lib/types";
import { routeOf } from "./router";

/** 文章 API 回的內容（網站版面用的看板列、跑馬燈不在裡面） */
export type Art = Omit<ArticleData, "site" | "boards" | "ticker">;
/** 列表的一列（/api/app/home、/api/app/search） */
export type Row = {
  board: string; board_title: string; ptt_id: string; title: string; posted_ts: string;
  net: number; up: number; down: number; arrow: number; deleted: boolean; image_count: number;
  thumb: string | null; images: string[]; heat: number[]; top: { tag: string; content: string | null }[];
  /** 即時熱門：最近一小時推文增加多少 */
  gain?: number | null;
};
export type ListData = { items: Row[]; page: number; has_more: boolean; total?: number | null };
/** 裝置上每篇文章的小紀錄（列表畫「已讀」、已保存頁、清理用），整份放在記憶體 */
export type Meta = {
  key: string; title: string; board: string; board_title: string; ts: number; net: number;
  /** 最後一次向伺服器拿到的時間 */
  at: number;
  /** 只是預先拿的、讀者還沒打開過 */
  peek: boolean;
  /** 讀者最後一次打開的時間（0 = 沒打開過） */
  seen: number;
  /** 上次讀到的位置（像素） */
  pos: number;
  bytes: number;
};

export const KEEP_MS = 3 * 24 * 3600_000;
export const KEEP_MAX = 300;
const FRESH_MS = 60_000;
const PREFETCH_FRESH_MS = 10 * 60_000;

export const keyOf = (board: string, pid: string) => `${board}/${pid}`;

export class ApiError extends Error {
  constructor(public kind: "notfound" | "maintenance" | "rate" | "offline" | "error", message: string) {
    super(message);
  }
}

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: "omit" });
  } catch {
    throw new ApiError("offline", "連不上網路");
  }
  if (res.ok) return (await res.json()) as T;
  const body = await res.json().catch(() => null);
  if (res.status === 404 || res.status === 410) throw new ApiError("notfound", "這篇文章不在 PinTT 上（可能還沒公開，或已下架）");
  if (res.status === 503 && body?.error === "maintenance") throw new ApiError("maintenance", body.message || "網站維護中，請稍後再來");
  if (res.status === 429) throw new ApiError("rate", "請求太頻繁，請稍等一下");
  throw new ApiError("error", `伺服器暫時沒有回應（${res.status}）`);
}

// ---------- IndexedDB ----------
let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return (dbp ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open("pintt-viewer", 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore("art");
        d.createObjectStore("meta", { keyPath: "key" });
        d.createObjectStore("kv");
      };
      req.onsuccess = () => resolve(req.result);
      // 無痕模式或被封鎖：照常運作，只是不會存在裝置上
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
}
function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then((d) => {
    if (!d) return undefined;
    return new Promise<T | undefined>((resolve) => {
      try {
        const tx = d.transaction(store, mode);
        const req = f(tx.objectStore(store));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  });
}

// ---------- 小紀錄（全部在記憶體） ----------
const metas = new Map<string, Meta>();
const metaSubs = new Set<() => void>();
let metaVersion = 0;
const touch = () => { metaVersion += 1; metaSubs.forEach((f) => f()); };
export const subscribeMeta = (f: () => void) => { metaSubs.add(f); return () => { metaSubs.delete(f); }; };
export const metaSnapshot = () => metaVersion;
export const metaOf = (key: string) => metas.get(key);
export const allMeta = () => [...metas.values()];

const savedSubs = new Set<(key: string, d: Art) => void>();
const removedSubs = new Set<(key: string) => void>();
/** 搜尋用：文章存進來、被刪掉時通知 */
export const onSaved = (f: (key: string, d: Art) => void) => { savedSubs.add(f); };
export const onRemoved = (f: (key: string) => void) => { removedSubs.add(f); };

/** 開啟 App 時：讀出小紀錄，刪掉太舊與超過數量的文章 */
export const ready: Promise<void> = (async () => {
  const list = (await run<Meta[]>("meta", "readonly", (s) => s.getAll())) ?? [];
  const now = Date.now();
  list.sort((a, b) => Math.max(b.seen, b.at) - Math.max(a.seen, a.at));
  const drop: string[] = [];
  list.forEach((m, i) => {
    if (now - m.at > KEEP_MS || i >= KEEP_MAX) drop.push(m.key);
    else metas.set(m.key, m);
  });
  if (drop.length) await removeMany(drop);
  touch();
})();

async function removeMany(keys: string[]) {
  const d = await db();
  keys.forEach((k) => { metas.delete(k); mem.delete(k); removedSubs.forEach((f) => f(k)); });
  if (d) {
    await new Promise<void>((resolve) => {
      const tx = d.transaction(["art", "meta"], "readwrite");
      keys.forEach((k) => { tx.objectStore("art").delete(k); tx.objectStore("meta").delete(k); });
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  }
  touch();
}
export const removeArticle = (key: string) => removeMany([key]);
export const clearArticles = () => removeMany([...metas.keys()]);

// ---------- 文章 ----------
/** 最近用到的文章放在記憶體：同一篇再開不用等 IndexedDB */
const mem = new Map<string, Art>();
function remember(key: string, d: Art) {
  mem.delete(key);
  mem.set(key, d);
  if (mem.size > 40) mem.delete(mem.keys().next().value!);
}
export const inMemory = (key: string) => mem.get(key);

export async function cachedArticle(key: string): Promise<Art | undefined> {
  const hit = mem.get(key);
  if (hit) return hit;
  await ready;
  if (!metas.has(key)) return undefined;
  const d = await run<Art>("art", "readonly", (s) => s.get(key));
  if (d) remember(key, d);
  return d;
}

const inflight = new Map<string, Promise<Art>>();
/**
 * 向伺服器拿一篇。peek = 預先拿的（伺服器不算一次瀏覽）。
 * 伺服器說不存在：把裝置上那一份也刪掉。
 */
export function fetchArticle(key: string, peek: boolean): Promise<Art> {
  const id = `${key}${peek ? "?peek" : ""}`;
  const running = inflight.get(id);
  if (running) return running;
  const [board, pid] = key.split("/");
  const p = getJson<Art>(`/api/viewer/a/${encodeURIComponent(board)}/${encodeURIComponent(pid)}${peek ? "?peek=1" : ""}`)
    .then(async (d) => {
      await save(key, d, peek);
      return d;
    })
    .catch(async (e) => {
      if (e instanceof ApiError && e.kind === "notfound" && metas.has(key)) await removeMany([key]);
      throw e;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

async function save(key: string, d: Art, peek: boolean) {
  remember(key, d);
  const old = metas.get(key);
  const a = d.article;
  const m: Meta = {
    key, title: a.title, board: a.board, board_title: a.board_title, ts: Date.parse(a.posted_ts) || 0, net: a.net,
    at: Date.now(), peek: peek && (old?.peek ?? true), seen: old?.seen ?? 0, pos: old?.pos ?? 0,
    bytes: (a.body?.length ?? 0) * 3 + d.pushes.length * 120,
  };
  metas.set(key, m);
  const dbh = await db();
  if (dbh) {
    await new Promise<void>((resolve) => {
      const tx = dbh.transaction(["art", "meta"], "readwrite");
      tx.objectStore("art").put(d, key);
      tx.objectStore("meta").put(m);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  }
  savedSubs.forEach((f) => f(key, d));
  touch();
}

function patchMeta(key: string, patch: Partial<Meta>, notify: boolean) {
  const m = metas.get(key);
  if (!m) return;
  const next = { ...m, ...patch };
  metas.set(key, next);
  void run("meta", "readwrite", (s) => s.put(next));
  if (notify) touch();
}
/** 讀者打開了這篇 */
export const markSeen = (key: string) => patchMeta(key, { seen: Date.now(), peek: false }, true);
/** 記住讀到哪裡（不用重畫列表） */
export const savePos = (key: string, pos: number) => patchMeta(key, { pos }, false);

/** 這一份夠新嗎？夠新就不用再問伺服器 */
export function isFresh(key: string): boolean {
  const m = metas.get(key);
  return !!m && !m.peek && Date.now() - m.at < FRESH_MS;
}

// ---------- 預先拿 ----------
const queue: string[] = [];
let active = 0;
/** 省流量模式、或連線很慢時不預先拿 */
function thrifty() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (c.saveData === true || c.effectiveType === "slow-2g" || c.effectiveType === "2g");
}
function pump() {
  while (active < 2 && queue.length) {
    const key = queue.shift()!;
    active += 1;
    fetchArticle(key, true).catch(() => {}).finally(() => { active -= 1; pump(); });
  }
}
/** urgent = 讀者正要點這一篇：排到最前面，省流量模式也拿（反正馬上要看） */
export function prefetch(key: string, urgent = false) {
  if (!navigator.onLine || (!urgent && thrifty())) return;
  const m = metas.get(key);
  if (m && Date.now() - m.at < PREFETCH_FRESH_MS) return;
  const at = queue.indexOf(key);
  if (at >= 0) queue.splice(at, 1);
  if (urgent) queue.unshift(key); else queue.push(key);
  if (queue.length > 12) queue.length = 12;
  pump();
}
export function prefetchHref(href: string) {
  const url = href.split("#")[0];
  const r = routeOf(url.split("?")[0]);
  if (r.kind === "article") prefetch(keyOf(r.board, r.pid), true);
  // 網站的頁面：手指碰到就先拿，放開時多半已經到了
  else if (r.kind === "page" && navigator.onLine && !pageMem.has(url)) void fetchPage(url).catch(() => {});
}

// ---------- 列表 ----------
const listMem = new Map<string, { at: number; data: ListData }>();
/** 裝置上的第一頁（上次看到的樣子），先畫出來 */
export async function cachedList(url: string): Promise<{ at: number; data: ListData } | undefined> {
  const hit = listMem.get(url);
  if (hit) return hit;
  const v = await run<{ at: number; data: ListData }>("kv", "readonly", (s) => s.get(`list:${url}`));
  if (v) listMem.set(url, v);
  return v;
}
export const listInMemory = (url: string) => listMem.get(url);
export async function fetchList(url: string, keep: boolean): Promise<ListData> {
  const data = await getJson<ListData>(url);
  if (keep) {
    const v = { at: Date.now(), data };
    listMem.set(url, v);
    void run("kv", "readwrite", (s) => s.put(v, `list:${url}`));
  }
  return data;
}

// ---------- 網站的頁面 ----------
/** /api/viewer/page 的回應：那一頁的資料（props），或要改去的網址，或沒有這一頁 */
export type PageResult = { props?: Record<string, unknown>; redirect?: string; notFound?: boolean };
const pageMem = new Map<string, PageResult>();
export const pageInMemory = (url: string) => pageMem.get(url);
function rememberPage(url: string, r: PageResult) {
  pageMem.delete(url);
  pageMem.set(url, r);
  if (pageMem.size > 30) pageMem.delete(pageMem.keys().next().value!);
}
export async function cachedPage(url: string): Promise<PageResult | undefined> {
  const hit = pageMem.get(url);
  if (hit) return hit;
  const v = await run<{ at: number; r: PageResult }>("kv", "readonly", (s) => s.get(`page:${url}`));
  if (!v || Date.now() - v.at > KEEP_MS) return undefined;
  rememberPage(url, v.r);
  return v.r;
}
const pageFlights = new Map<string, Promise<PageResult>>();
export function fetchPage(url: string): Promise<PageResult> {
  const running = pageFlights.get(url);
  if (running) return running;
  const p = (async () => {
    let res: Response;
    try {
      res = await fetch(`/api/viewer/page?path=${encodeURIComponent(url)}`, { credentials: "omit" });
    } catch {
      throw new ApiError("offline", "連不上網路");
    }
    const body = (await res.json().catch(() => null)) as PageResult | null;
    if (res.status === 429) throw new ApiError("rate", "請求太頻繁，請稍等一下");
    // 404、410、503 也帶著那一頁要顯示的內容（找不到、已下架、維護中的畫面）
    if (!body || (!body.props && !body.redirect && !body.notFound)) throw new ApiError("error", `伺服器暫時沒有回應（${res.status}）`);
    rememberPage(url, body);
    // 只有正常的頁面存到裝置上（錯誤畫面不存；下架的頁面把舊的刪掉）
    if (res.ok && body.props) void run("kv", "readwrite", (s) => s.put({ at: Date.now(), r: body }, `page:${url}`));
    else if (!res.ok) void run("kv", "readwrite", (s) => s.delete(`page:${url}`));
    return body;
  })().finally(() => pageFlights.delete(url));
  pageFlights.set(url, p);
  return p;
}

export type BoardInfo = { name: string; title: string };
export async function loadBoards(): Promise<BoardInfo[]> {
  const cached = await run<{ at: number; boards: BoardInfo[] }>("kv", "readonly", (s) => s.get("boards"));
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.boards;
  try {
    const r = await getJson<{ boards: BoardInfo[] }>("/api/viewer/boards");
    void run("kv", "readwrite", (s) => s.put({ at: Date.now(), boards: r.boards }, "boards"));
    return r.boards;
  } catch (e) {
    if (cached) return cached.boards;
    throw e;
  }
}

/** 逐篇讀出裝置上的文章（搜尋用） */
export async function eachArticle(f: (key: string, d: Art) => void): Promise<void> {
  const d = await db();
  if (!d) return;
  await new Promise<void>((resolve) => {
    const tx = d.transaction("art", "readonly");
    const req = tx.objectStore("art").openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      if (metas.has(String(c.key))) f(String(c.key), c.value as Art);
      c.continue();
    };
    tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
  });
}
