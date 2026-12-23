// 熱門文章列表（全站或單一看板）。
// 先畫裝置上次存的第一頁（立刻有畫面），再換成伺服器最新的；捲到底自動接下一頁。
// 列表出現後，趁空檔把前幾篇文章先拿回來，點進去時就不用等。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Dropdown from "@/components/Dropdown";
import Logo from "@/components/Logo";
import { useScroller } from "../hooks";
import { routeOf, useLoc, type Loc } from "../router";
import { ApiError, cachedList, fetchList, keyOf, listInMemory, loadBoards, prefetch, type Row } from "../store";
import Link from "../shims/link";
import { ArticleRow } from "./Rows";

// 和網站相同：預設「即時」（最近一小時推文增加最多的在前，還沒爆的也列，固定看最近一天）
const RANGES: [string, string][] = [["today", "一天內"], ["week", "一週內"], ["month", "一個月內"]];
const SORTS: [string, string][] = [["trend", "即時"], ["hot", "最爆"], ["new", "最新爆文"]];
const PREFETCH_FIRST = 6;

const sameKey = (a: Row, b: Row) => a.board === b.board && a.ptt_id === b.ptt_id;

export default function ListScreen({ loc, board }: { loc: Loc; board: string | null }) {
  const sp = new URLSearchParams(loc.search);
  const sort = SORTS.some(([k]) => k === sp.get("sort")) ? sp.get("sort")! : "trend";
  const trend = sort === "trend";
  const range = trend ? "today" : RANGES.some(([k]) => k === sp.get("range")) ? sp.get("range")! : "week";
  const base = `/api/app/home?range=${range}&sort=${sort}${board ? `&board=${encodeURIComponent(board)}` : ""}`;
  const first = `${base}&page=1`;
  const scroller = useScroller();
  const now = useLoc();
  const nowRoute = routeOf(now.path);
  const curKey = nowRoute.kind === "article" ? keyOf(nowRoute.board, nowRoute.pid) : "";

  const [items, setItems] = useState<Row[]>(() => listInMemory(first)?.data.items ?? []);
  const [more, setMore] = useState(() => listInMemory(first)?.data.has_more ?? false);
  const [at, setAt] = useState(() => listInMemory(first)?.at ?? 0);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<ApiError | null>(null);
  const [boardTitle, setBoardTitle] = useState("");
  const page = useRef(1);
  const loadingMore = useRef(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let stop = false;
    page.current = 1;
    setBusy(true);
    setErr(null);
    (async () => {
      const cached = await cachedList(first);
      if (stop) return;
      if (cached) { setItems(cached.data.items); setMore(cached.data.has_more); setAt(cached.at); }
      try {
        const d = await fetchList(first, true);
        if (stop) return;
        setItems(d.items); setMore(d.has_more); setAt(Date.now());
      } catch (e) {
        if (!stop) setErr(e instanceof ApiError ? e : new ApiError("error", "載入失敗"));
      } finally {
        if (!stop) setBusy(false);
      }
    })();
    return () => { stop = true; };
  }, [first, reload]);

  useEffect(() => {
    if (!board) return;
    let stop = false;
    loadBoards().then((bs) => { if (!stop) setBoardTitle(bs.find((b) => b.name === board)?.title ?? ""); }).catch(() => {});
    return () => { stop = true; };
  }, [board]);

  // 有內容了：捲回上次的位置
  const has = items.length > 0;
  useLayoutEffect(() => { if (has || !busy) scroller.restore(); }, [has, busy, scroller]);

  // 趁空檔先拿前幾篇
  useEffect(() => {
    if (!has || !scroller.visible) return;
    const keys = items.slice(0, PREFETCH_FIRST).map((it) => keyOf(it.board, it.ptt_id));
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 300));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const h = idle(() => keys.forEach((k) => prefetch(k)));
    return () => cancel(h as number);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [has, first, at]);

  const loadMore = useCallback(async () => {
    if (loadingMore.current || !more) return;
    loadingMore.current = true;
    try {
      const d = await fetchList(`${base}&page=${page.current + 1}`, false);
      page.current += 1;
      setItems((cur) => [...cur, ...d.items.filter((x) => !cur.some((y) => sameKey(x, y)))]);
      setMore(d.has_more);
    } catch {
      /* 下次捲到底再試 */
    } finally {
      loadingMore.current = false;
    }
  }, [base, more]);

  // 快捲到底時接下一頁
  const tail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tail.current;
    if (!el || !more) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void loadMore(); }, { root: scroller.el(), rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, loadMore, scroller, items.length]);

  const here = board ? `/b/${board}` : "/";
  const href = (r: string, s: string) => `${here}${s === "trend" ? "" : `?range=${r}&sort=${s}`}`;
  const title = board ? `${boardTitle || board}板` : trend ? "即時熱門" : "熱門文章";
  return (
    <>
      <header className="pv-bar">
        <button type="button" className="pv-logo" onClick={() => scroller.el()?.scrollTo({ top: 0, behavior: "smooth" })} aria-label="回到最上面">
          <Logo cell={2} />
        </button>
        <h1>{title}</h1>
        <span className="pv-bar-right">
          <Dropdown label="排序" value={sort} options={SORTS.map(([key, label]) => ({ key, label, href: href(trend ? "week" : range, key) }))} />
          {/* 即時固定看最近一天：選更長的時間就換成那段時間的「最爆」 */}
          <Dropdown label="時間範圍" value={range} options={RANGES.map(([key, label]) => ({ key, label, href: href(key, trend && key !== range ? "hot" : sort) }))} />
        </span>
      </header>
      {board ? (
        <div className="pv-crumb"><Link href="/">‹ 全站熱門</Link><Link href={`/b/${board}/all`}>{boardTitle || board}板全部文章 ›</Link><Link href="/boards">所有看板</Link></div>
      ) : (
        <div className="pv-crumb"><Link href="/boards">所有看板</Link><Link href="/memes">梗圖牆</Link><Link href="/topics">熱門話題</Link></div>
      )}
      {err && (
        <div className="pv-note" role="status">
          {err.kind === "offline" ? (has ? "離線中，顯示的是上次的列表。" : "離線中，而且這個列表沒有存過。") : err.message}
          {" "}<button type="button" className="linkish" onClick={() => setReload((n) => n + 1)}>再試一次</button>
        </div>
      )}
      <div className="pv-list" aria-busy={busy}>
        {items.map((it) => <ArticleRow key={keyOf(it.board, it.ptt_id)} it={it} current={keyOf(it.board, it.ptt_id) === curKey} showBoard={!board} />)}
        {!has && busy && Array.from({ length: 8 }, (_, i) => <div key={i} className="pv-row pv-skel" aria-hidden="true"><span className="pv-net" /><span className="pv-row-main"><span /><span /></span></div>)}
        {!has && !busy && !err && <p className="pv-msg muted">這段時間沒有熱門文章，換個時間範圍試試。</p>}
      </div>
      <div ref={tail} className="pv-tail">{more ? "載入更多…" : has ? "沒有更多了" : ""}</div>
    </>
  );
}
