// 文章畫面。
// - 裝置上有這篇：立刻顯示，同時在背景向伺服器拿最新的換上
// - 推文分段畫（Chunks），幾千則也不卡
// - 左右滑（手機）或 ← →（鍵盤）換上一篇、下一篇；記住每篇讀到哪裡
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Body from "@/components/Body";
import PushText from "@/components/PushText";
import { BackupContext } from "@/components/BackupImage";
import { articleHref, fmtShort, fmtTime, num, pushTimeWithYear, titleOf } from "@/lib/format";
import { MemeLinkContext } from "@/lib/memelinks";
import { BoardContext } from "@/lib/pttref";
import { mergePushes, type MergedPush } from "@/lib/pushes";
import { ShortLinkContext } from "@/lib/shortlinks";
import type { Brief } from "@/lib/types";
import { useMedia, useOnline, useScroller } from "../hooks";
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

const FILTERS: [string, string][] = [["all", "全部"], ["推", "推"], ["噓", "噓"], ["op", "原PO"]];
type PRow = { k: number; x?: MergedPush; r?: { after: number; text: string } };

function NavLinks({ prev, next, board }: { prev?: Brief | null; next?: Brief | null; board: string }) {
  if (!prev && !next) return null;
  return (
    <nav className="art-nav" aria-label={`${board}板上一篇、下一篇`}>
      {prev ? <Link href={articleHref(prev.board, prev.ptt_id)} rel="prev"><span className="muted">‹ 上一篇</span><span className="t">{titleOf(prev.title)}</span></Link> : <span />}
      {next ? <Link href={articleHref(next.board, next.ptt_id)} rel="next" className="r"><span className="muted">下一篇 ›</span><span className="t">{titleOf(next.title)}</span></Link> : <span />}
    </nav>
  );
}

export default function ArticleScreen({ board, pid }: { board: string; pid: string }) {
  const key = keyOf(board, pid);
  const [retry, setRetry] = useState(0);
  const { d, err, busy } = useArticle(key, retry);
  const scroller = useScroller();
  const online = useOnline();
  const narrow = useMedia("(max-width: 720px)");
  const [filter, setFilter] = useState("all");
  const [focusUser, setFocusUser] = useState<string | null>(null);
  const [resumed, setResumed] = useState(false);

  const merged = useMemo(() => (d ? mergePushes(d.pushes).map((x) => ({ ...x, op: !x.masked && !!x.op })) : []), [d]);
  const images = useMemo(() => new Set(d?.images ?? []), [d]);
  const videos = useMemo(() => new Set(d?.videos ?? []), [d]);
  const shorts = useMemo(() => new Map((d?.shortlinks ?? []).map((x) => [x.url, x.final])), [d]);
  const memeLinks = useMemo(() => new Map(Object.entries(d?.memes ?? {})), [d]);
  const rows = useMemo<PRow[]>(() => {
    const list = merged.filter((x) => filter === "all" || (filter === "op" ? x.op : x.tag === filter));
    return [
      ...list.map((x) => ({ k: x.floor, x })),
      ...(filter === "all" || filter === "op" ? (d?.article.replies ?? []).map((r) => ({ k: r.after + 0.5, r })) : []),
    ].sort((a, b) => a.k - b.k);
  }, [merged, filter, d]);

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
    const el = e.target as HTMLElement;
    let p: HTMLElement | null = el;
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

  const a = d.article;
  const cleanTitle = titleOf(a.title);
  const focusOp = focusUser ? merged.some((y) => y.op && (y.uk ?? y.user) === focusUser) : false;
  const mine = focusUser ? merged.filter((y) => !y.masked && (y.uk ?? y.user) === focusUser) : [];
  return (
    <BackupContext.Provider value={null}>
    <BoardContext.Provider value={a.board}>
    <ShortLinkContext.Provider value={shorts}>
    <MemeLinkContext.Provider value={memeLinks}>
      {bar}
      {err && <div className="pv-note" role="status">{online ? `${err.message}，顯示的是裝置上的版本` : "離線中，顯示的是裝置上的版本"}（{fmtShort(new Date(metaOf(key)?.at ?? Date.now()).toISOString())} 存的）。</div>}
      {resumed && (
        <div className="pv-toast" role="status">
          已回到上次讀到的地方
          <button type="button" onClick={() => { scroller.el()?.scrollTo({ top: 0 }); setResumed(false); }}>從頭看</button>
        </div>
      )}
      <div className="pv-art" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <article className="art">
          <div className="art-head">
            <div className="art-badges">
              <Link href={`/b/${a.board}`} className="chip">{a.board_title}</Link>
              {a.hot_at ? <span className="chip" style={{ background: "var(--hot-bg)", color: "var(--hot)" }}>爆 {a.net}</span> : <span className="chip">推文 {a.net}</span>}
              <span className="art-author">{a.author} · {fmtTime(a.posted_ts)}</span>
            </div>
            <h1>{cleanTitle}</h1>
            {(d.topics?.length ?? 0) > 0 && (
              <nav className="chips-row art-topics" aria-label="相關話題">
                {d.topics!.map(({ t }) => <Link key={t} href={`/topic/${encodeURIComponent(t)}`} className="chip small"># {t}</Link>)}
              </nav>
            )}
            <div className="source">
              <span>
                備份自 PTT {a.board_title}板，版權屬原作者。
                {a.last_fetched_at && <>最後更新 {fmtTime(a.last_fetched_at)}。</>}
                {a.deleted_on_ptt && <strong> 原文已在 PTT 刪除。</strong>}
              </span>
              <a href={a.source_url} target="_blank" rel="noopener noreferrer nofollow">前往原文 ptt.cc ↗</a>
            </div>
          </div>
          <div className="art-body">{a.body ? <Body text={a.body} images={images} videos={videos} previews={d.previews} direct={d.image_direct} alt={cleanTitle} /> : "（沒有內容）"}</div>
        </article>

        {d.digest && (
          <section className="digest" aria-label="鄉民怎麼說">
            <div className="digest-head"><h2>鄉民怎麼說</h2><span className="muted">AI 整理自 {num(d.pushes.length)} 則推文，僅供參考</span></div>
            <p className="digest-sum">{d.digest.summary}</p>
            {d.digest.views.length > 0 && (
              <ul className="digest-views">
                {d.digest.views.map((v, i) => <li key={i}><span className="chip small">{v.label}</span><span className="muted digest-share">{v.share}</span><span>{v.text}</span></li>)}
              </ul>
            )}
          </section>
        )}

        {d.thread && (
          <section className="thread-box" aria-label="討論串">
            <div className="digest-head"><h2>討論串</h2><span className="muted">原文與回文共 {num(d.thread.n)} 篇</span></div>
            <ol className="thread-list">
              {d.thread.items.map((t) => (
                <li key={t.ptt_id} className={t.ptt_id === a.ptt_id ? "cur" : ""}>
                  {t.ptt_id === a.ptt_id
                    ? <span className="t">{titleOf(t.title)}<span className="muted">（本篇）</span></span>
                    : <Link href={articleHref(t.board, t.ptt_id)} className="t">{titleOf(t.title)}</Link>}
                  <span className="s">{t.hot ? <span className="g">爆 {t.net}</span> : <span>推文 {t.net}</span>}{t.posted_ts && <span>{fmtShort(t.posted_ts)}</span>}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="pushes-panel" aria-label="推文">
          <div className="titlebar">
            <h2>推文 <span className="muted" style={{ fontWeight: 500, fontSize: 15 }}>{num(d.pushes.length)} 則</span></h2>
            <div className="seg" role="group" aria-label="篩選推文">
              {FILTERS.map(([k, label]) => (
                <a key={k} href="#" role="button" aria-pressed={filter === k} className={filter === k ? "on" : ""} onClick={(e) => { e.preventDefault(); setFilter(k); }}>{label}</a>
              ))}
            </div>
          </div>
          <div className="pv-stat">
            <span className="up">推 {num(a.up)}</span><span className="down">噓 {num(a.down)}</span><span className="muted">→ {num(a.arrow)}</span>
            <span className="pv-stat-bar" aria-hidden="true"><i style={{ flexGrow: a.up }} className="u" /><i style={{ flexGrow: a.arrow }} className="a" /><i style={{ flexGrow: a.down }} className="d" /></span>
          </div>
          {rows.length === 0 ? <p className="muted">沒有符合的推文。</p> : (
            <div className={"plist" + (focusUser ? " focusing" : "")}>
              {/* key 帶篩選條件：換篩選時各段重新量高度 */}
              <Chunks key={filter} rows={rows} rowHeight={narrow ? 58 : 36} render={({ x, r, k }) => r ? (
                <div className={"prow reply" + (/^※ 編輯/.test(r.text) ? " sys-edit" : "") + (focusOp ? " hl" : "")} key={`r${k}`}>
                  <PushText text={r.text} images={images} videos={videos} />
                </div>
              ) : x && (
                <div className={"prow" + (!x.masked && focusUser && (x.uk ?? x.user) === focusUser ? " hl" : "")} key={x.floor}
                     onClick={(e) => {
                       if ((e.target as HTMLElement).closest("a, button, video") || (getSelection()?.toString() ?? "") !== "" || x.masked) return;
                       const who = x.uk ?? x.user;
                       setFocusUser((cur) => (cur === who ? null : who));
                     }}>
                  <span className="fl">{x.floor}F</span>
                  <span className={"ptag " + (x.tag === "推" ? "up" : x.tag === "噓" ? "down" : "arr")}>{x.tag}</span>
                  {x.masked ? <span className="mk">此推文已應要求遮蔽</span> : (
                    <>
                      <span className="pid"><span className="uid">{x.user}</span>{x.op && <span className="op">原PO</span>}</span>
                      <span className="pt"><PushText text={x.content ?? ""} images={images} videos={videos} /></span>
                    </>
                  )}
                  <span className="tm">{pushTimeWithYear(a.posted_ts, x.time)}</span>
                </div>
              )} />
            </div>
          )}
          {focusUser && scroller.visible && (
            <div className="pfocus" role="status">
              <span>凸顯 <b>{mine[0]?.user ?? ""}</b> 的 {num(mine.length)} 則推文</span>
              <button type="button" onClick={() => setFocusUser(null)}>取消</button>
            </div>
          )}
          <p className="sync-note">
            本頁面並非與 PTT 原文即時同步，最新版請 <a href={a.source_url} target="_blank" rel="noopener noreferrer nofollow">前往原文 ptt.cc ↗</a>
          </p>
        </section>

        <NavLinks prev={prev} next={next} board={a.board_title} />

        {(d.related?.length ?? 0) > 0 && (
          <section className="panel pv-related">
            <h2>{a.board_title}板近期熱門</h2>
            {d.related.slice(0, 8).map((r) => (
              <Link key={`${r.board}/${r.ptt_id}`} href={articleHref(r.board, r.ptt_id)}>
                <span className="t">{titleOf(r.title)}</span><span className="s muted">推文 {r.net}</span>
              </Link>
            ))}
          </section>
        )}
        <p className="pv-foot muted">
          你的文章或推文？<Link href={`/request?board=${encodeURIComponent(a.board)}&pid=${encodeURIComponent(a.ptt_id)}`}>申請刪除／遮蔽 ›</Link>
        </p>
      </div>
    </MemeLinkContext.Provider>
    </ShortLinkContext.Provider>
    </BoardContext.Provider>
    </BackupContext.Provider>
  );
}
