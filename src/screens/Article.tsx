// 文章畫面。內容本身用網站的共用畫面（shared/views/ArticleView）：主欄在中間，側欄在右邊（不夠寬時排到下面）。
// 這個檔只管 App 才有的事：
// - 裝置上有這篇：立刻顯示，同時在背景向伺服器拿最新的換上
// - 推文分段畫（Chunks），幾千則也不卡
// - 左右滑（手機）或 ← →（鍵盤）換上一篇、下一篇；記住每篇讀到哪裡
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { articleHref, fmtShort, titleOf } from "@/lib/format";
import type { ArticleData } from "@/lib/types";
import { ArticleAside, ArticleMain, ArticleProviders, type PushListRenderer } from "@/views/ArticleView";
import { useMedia, useOnline, useScroller, useTheme } from "../hooks";
import { goBack, navigate, SITE } from "../router";
import { ApiError, cachedArticle, fetchArticle, inMemory, isFresh, keyOf, markSeen, metaOf, prefetch, savePos, type Art } from "../store";
import Link from "../shims/link";
import Chunks from "./Chunks";

type State = { d?: Art; err?: ApiError; busy: boolean };

function useArticle(key: string, retry: number): State {
  const [st, setSt] = useState<State>(() => ({ d: inMemory(key), busy: true }));
  useEffect(() => {
    let stop = false;
    (async () => {
      const d = inMemory(key) ?? (await cachedArticle(key));
      if (stop) return;
      if (d) {
        setSt({ d, busy: !isFresh(key) });
        if (isFresh(key)) { markSeen(key); return; }
      }
      try {
        const fresh = await fetchArticle(key, false);
        if (stop) return;
        setSt({ d: fresh, busy: false });
        markSeen(key);
      } catch (e) {
        if (stop) return;
        const err = e instanceof ApiError ? e : new ApiError("error", "載入失敗");
        // 伺服器說不存在：裝置上那一份已經刪掉，不再顯示。其他失敗（離線、暫時錯誤）就繼續看裝置上的
        if (d && err.kind !== "notfound") { setSt({ d, err, busy: false }); markSeen(key); }
        else setSt({ err, busy: false });
      }
    })();
    return () => { stop = true; };
  }, [key, retry]);
  return st;
}

export default function ArticleScreen({ board, pid }: { board: string; pid: string }) {
  const key = keyOf(board, pid);
  const [retry, setRetry] = useState(0);
  const { d, err, busy } = useArticle(key, retry);
  const scroller = useScroller();
  const online = useOnline();
  const bbs = useTheme();
  const narrow = useMedia("(max-width: 720px)");
  const [resumed, setResumed] = useState(false);

  // 內容出來了：回到這個畫面上次的位置；第一次開的話，回到上次讀到的地方
  const has = !!d;
  useLayoutEffect(() => {
    if (!has) return;
    const pos = metaOf(key)?.pos ?? 0;
    const y = Number(sessionStorage.getItem("pv:y:" + (history.state?.id ?? "")) ?? "0");
    if (!y && pos > 600) { scroller.restore(pos); setResumed(true); }
    else scroller.restore();
  }, [has, key, scroller]);
  useEffect(() => {
    if (!resumed) return;
    const t = setTimeout(() => setResumed(false), 5000);
    return () => clearTimeout(t);
  }, [resumed]);

  // 記住讀到哪裡（停下來才記）
  useEffect(() => {
    const el = scroller.el();
    if (!el || !has) return;
    let t = 0;
    const f = () => { clearTimeout(t); t = window.setTimeout(() => savePos(key, Math.round(el.scrollTop)), 500); };
    el.addEventListener("scroll", f, { passive: true });
    return () => { el.removeEventListener("scroll", f); clearTimeout(t); };
  }, [scroller, key, has]);

  // 上一篇、下一篇先拿回來，滑過去不用等
  const prev = d?.prev, next = d?.next;
  useEffect(() => {
    if (!scroller.visible) return;
    if (next) prefetch(keyOf(next.board, next.ptt_id));
    if (prev) prefetch(keyOf(prev.board, prev.ptt_id));
  }, [prev, next, scroller.visible]);

  // 鍵盤 ← →
  useEffect(() => {
    if (!scroller.visible) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || t?.closest("input, textarea, select, video, [contenteditable]")) return;
      if (document.querySelector(".lb, dialog[open], .dd.open")) return;
      const to = e.key === "ArrowLeft" ? prev : e.key === "ArrowRight" ? next : null;
      if (to) { e.preventDefault(); navigate(articleHref(to.board, to.ptt_id)); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [prev, next, scroller.visible]);

  // 左右滑換篇：橫向移動夠長、夠快，而且不是在可以橫向捲動的東西（表格、圖片列）上
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    let p: HTMLElement | null = e.target as HTMLElement;
    while (p && p !== e.currentTarget) {
      if (p.scrollWidth > p.clientWidth + 4 && getComputedStyle(p).overflowX !== "visible") { touch.current = null; return; }
      p = p.parentElement;
    }
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s || document.querySelector(".lb, dialog[open]") || (getSelection()?.toString() ?? "") !== "") return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) < 90 || Math.abs(dy) > 60 || Date.now() - s.t > 700) return;
    const to = dx < 0 ? next : prev;
    if (to) navigate(articleHref(to.board, to.ptt_id));
  };

  const bar = (
    <header className="pv-bar pv-artbar">
      <button type="button" className="pv-back" onClick={() => goBack(`/b/${board}`)} aria-label="返回">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
      </button>
      <Link href={`/b/${board}`} className="chip">{d?.article.board_title ?? board}</Link>
      <span className="pv-bar-title">{d ? titleOf(d.article.title) : ""}</span>
      <span className="pv-bar-right">
        {busy && d && <span className="pv-spin" role="status" aria-label="更新中" />}
        <a className="pv-ext" href={`${SITE}${articleHref(board, pid)}`} target="_blank" rel="noopener" title="在一般網頁版開啟">網頁版 ↗</a>
      </span>
    </header>
  );

  if (!d) {
    return (
      <>
        {bar}
        {err ? (
          <div className="pv-msg">
            <p>{err.kind === "offline" ? "離線中，這篇沒有存在這台裝置上。" : err.message}</p>
            <p>
              {err.kind !== "notfound" && <button type="button" className="btn primary" onClick={() => setRetry((n) => n + 1)}>再試一次</button>}
              {" "}<button type="button" className="btn" onClick={() => goBack("/")}>返回</button>
            </p>
          </div>
        ) : (
          <div className="pv-art pv-skel" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        )}
      </>
    );
  }

  // 共用畫面的型別是網站的完整資料；App 的資料少了網站版面用的三個欄位（看板列、跑馬燈、網站資訊），畫面用不到
  const full = d as ArticleData;
  // 推文只畫螢幕附近的幾段；key 帶篩選條件，換篩選時各段重新量高度
  const pushList: PushListRenderer = (rows, renderRow, filter) => <Chunks key={filter} rows={rows} rowHeight={narrow ? 58 : 36} render={renderRow} />;
  return (
    <ArticleProviders d={full} backups={null}>
      {bar}
      {err && <div className="pv-note" role="status">{online ? `${err.message}，顯示的是裝置上的版本` : "離線中，顯示的是裝置上的版本"}（{fmtShort(new Date(metaOf(key)?.at ?? Date.now()).toISOString())} 存的）。</div>}
      {resumed && (
        <div className="pv-toast" role="status">
          已回到上次讀到的地方
          <button type="button" onClick={() => { scroller.el()?.scrollTo({ top: 0 }); setResumed(false); }}>從頭看</button>
        </div>
      )}
      <div className="wrap layout pv-art" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <ArticleMain d={full} bbs={bbs} pushList={pushList} />
        <ArticleAside d={full} />
      </div>
    </ArticleProviders>
  );
}
