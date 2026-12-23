// 搜尋：先搜裝置上的文章（打字就有結果，離線也能用），再搜 PinTT 全站
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { articleHref, fmtShort, titleOf } from "@/lib/format";
import { useOnline, useScroller } from "../hooks";
import { navigate, type Loc } from "../router";
import { searchLocal, type LocalResult } from "../search";
import { ApiError, fetchList, keyOf, type Row } from "../store";
import Link from "../shims/link";
import { ArticleRow } from "./Rows";

const WHERE = { title: "標題", body: "內文", pushes: "推文" } as const;

export default function SearchScreen({ loc }: { loc: Loc }) {
  const scroller = useScroller();
  const online = useOnline();
  const [q, setQ] = useState(() => new URLSearchParams(loc.search).get("q") ?? "");
  const [local, setLocal] = useState<LocalResult | null>(null);
  const [localErr, setLocalErr] = useState(false);
  const [remote, setRemote] = useState<{ q: string; items: Row[]; total: number | null } | null>(null);
  const [remoteErr, setRemoteErr] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const term = q.trim();

  useEffect(() => { if (scroller.visible && !term) input.current?.focus(); }, [scroller.visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { scroller.restore(); }, [scroller]);

  // 裝置上的：每打一個字就搜
  useEffect(() => {
    if (!term) { setLocal(null); return; }
    let stop = false;
    searchLocal(term).then((r) => { if (!stop) setLocal(r); }).catch(() => { if (!stop) setLocalErr(true); });
    return () => { stop = true; };
  }, [term]);

  // 全站的：停止打字 0.5 秒後才問伺服器；網址帶著關鍵字（重新整理、分享還在）
  useEffect(() => {
    setRemoteErr("");
    if (!term || !online) { setBusy(false); return; }
    let stop = false;
    setBusy(true);
    const t = setTimeout(() => {
      // 這時讀者可能已經點進某篇文章：只有還停在搜尋頁才改網址
      if (location.pathname === "/search") navigate(`/search?q=${encodeURIComponent(term)}`, { replace: true });
      fetchList(`/api/app/search?q=${encodeURIComponent(term)}`, false)
        .then((d) => { if (!stop) setRemote({ q: term, items: d.items, total: d.total ?? null }); })
        .catch((e) => { if (!stop) setRemoteErr(e instanceof ApiError ? e.message : "搜尋失敗"); })
        .finally(() => { if (!stop) setBusy(false); });
    }, 500);
    return () => { stop = true; clearTimeout(t); };
  }, [term, online]);

  return (
    <>
      <header className="pv-bar pv-searchbar">
        <input ref={input} className="pv-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋標題、內文、推文" aria-label="搜尋" enterKeyHint="search" />
      </header>
      {!term && <p className="pv-msg muted">輸入關鍵字。裝置上保存的文章會連內文、推文一起搜，離線也能用。</p>}
      {term && (
        <section aria-label="裝置上的文章">
          <h2 className="pv-h">
            裝置上的文章
            {local && <span className="muted">{local.hits.length} 筆・搜了 {local.docs} 篇・{local.ms < 1 ? "不到 1" : Math.round(local.ms)} 毫秒</span>}
          </h2>
          {localErr && <p className="pv-note">這個瀏覽器無法啟用離線搜尋。</p>}
          <div className="pv-list">
            {local?.hits.map((h) => {
              const [board, pid] = h.key.split("/");
              return (
                <Link key={h.key} href={articleHref(board, pid)} className="pv-row">
                  <span className={"pv-net" + (h.net >= 100 ? " hot" : "")}>{h.net >= 100 ? "爆" : h.net}</span>
                  <span className="pv-row-main">
                    <span className="pv-row-title">{titleOf(h.title)}</span>
                    <span className="pv-row-sub"><span className="chip small">{h.board_title}</span><span>{fmtShort(new Date(h.ts).toISOString())}</span><span>{WHERE[h.field]}</span></span>
                    {h.field !== "title" && <span className="pv-row-push">{h.before}<mark>{h.match}</mark>{h.after}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
          {local && local.hits.length === 0 && <p className="pv-msg muted">裝置上的 {local.docs} 篇裡沒有。</p>}
        </section>
      )}
      {term && (
        <section aria-label="PinTT 全站">
          <h2 className="pv-h">PinTT 全站{remote && remote.q === term && remote.total !== null && <span className="muted">{remote.total} 筆</span>}{busy && <span className="pv-spin" role="status" aria-label="搜尋中" />}</h2>
          {!online && <p className="pv-note">離線中，無法搜尋全站。</p>}
          {remoteErr && <p className="pv-note">{remoteErr}</p>}
          <div className="pv-list">
            {remote?.q === term && remote.items.map((it) => <ArticleRow key={keyOf(it.board, it.ptt_id)} it={it} current={false} showBoard />)}
          </div>
          {remote?.q === term && remote.items.length === 0 && !busy && <p className="pv-msg muted">全站沒有符合的文章。</p>}
        </section>
      )}
    </>
  );
}
