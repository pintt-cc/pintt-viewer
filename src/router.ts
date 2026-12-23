// 換頁：用瀏覽器的 History API，自己記每一頁的編號。
// 每個歷史項目有一個編號（存在 history.state），App 用它記住哪些畫面還留著、各自捲到哪裡，
// 所以按「返回」時畫面是原本那一個，不用重新載入、也不會跳回最上面。
import { useSyncExternalStore } from "react";
import { matchRoute } from "@/views/routes";

export type Loc = { id: number; path: string; search: string };

/** 一般網頁版的網址（這裡沒有的頁面連過去） */
export const SITE = (import.meta.env.VITE_SITE as string | undefined) ?? "https://pintt.cc";

const subs = new Set<() => void>();
let seq = Number(sessionStorage.getItem("pv:seq") ?? "0");
const nextId = () => { seq += 1; sessionStorage.setItem("pv:seq", String(seq)); return seq; };

function read(): Loc {
  let id = (history.state as { id?: number } | null)?.id;
  if (typeof id !== "number") {
    id = nextId();
    history.replaceState({ id }, "");
  }
  return { id, path: decodeURI(location.pathname), search: location.search };
}
let cur = read();
/** 這次開啟時的第一頁：比它新的才能用「返回」回到 App 裡的上一頁 */
const firstId = cur.id;

window.addEventListener("popstate", () => { cur = read(); subs.forEach((f) => f()); });

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const url = new URL(to, location.origin);
  if (url.pathname === location.pathname && url.search === location.search) return;
  if (opts.replace) history.replaceState({ id: cur.id }, "", url.pathname + url.search);
  else history.pushState({ id: nextId() }, "", url.pathname + url.search);
  cur = read();
  subs.forEach((f) => f());
}

/** 回上一頁；直接開進來的（前面沒有 App 的頁面）就去 fallback */
export function goBack(fallback = "/") {
  if (cur.id > firstId) history.back();
  else navigate(fallback, { replace: true });
}

export const currentLoc = () => cur;
export function useLoc(): Loc {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur);
}

export type Route =
  | { kind: "list"; board: string | null }
  | { kind: "article"; board: string; pid: string }
  | { kind: "search" }
  | { kind: "saved" }
  /** 網站的頁面（全部文章、所有看板、梗圖、話題…），原樣拿來用 */
  | { kind: "page" }
  | { kind: "other" };

export function routeOf(path: string): Route {
  let m: RegExpExecArray | null;
  if (path === "/" || path === "") return { kind: "list", board: null };
  if ((m = /^\/a\/([A-Za-z0-9_-]{1,12})\/(M\.[A-Za-z0-9.]{1,38})\/?$/.exec(path))) return { kind: "article", board: m[1], pid: m[2] };
  // 熱門列表（全站、單一看板）用 App 自己的精簡列表；其餘網站有的頁面都原樣拿來用
  if ((m = /^\/b\/([A-Za-z0-9_-]{1,12})\/?$/.exec(path))) return { kind: "list", board: m[1] };
  if (path === "/search") return { kind: "search" };
  if (path === "/saved") return { kind: "saved" };
  if (matchRoute(path)) return { kind: "page" };
  return { kind: "other" };
}

/** 這個網址 App 自己有畫面嗎？沒有的（話題、梗圖頁、申請刪除…）開一般網頁版 */
export const isInternal = (href: string) => href.startsWith("/") && routeOf(href.split(/[?#]/)[0]).kind !== "other";
