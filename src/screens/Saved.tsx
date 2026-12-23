// 存在這台裝置上的文章：離線也能看
import { useLayoutEffect, useState } from "react";
import { articleHref, fmtShort, num, titleOf } from "@/lib/format";
import { useMetaVersion, useScroller } from "../hooks";
import { allMeta, clearArticles, KEEP_MAX, KEEP_MS } from "../store";
import Link from "../shims/link";

export default function SavedScreen() {
  useMetaVersion();
  const scroller = useScroller();
  const [asking, setAsking] = useState(false);
  const list = allMeta().sort((a, b) => Math.max(b.seen, b.at) - Math.max(a.seen, a.at));
  const bytes = list.reduce((n, m) => n + m.bytes, 0);
  useLayoutEffect(() => { scroller.restore(); }, [scroller]);
  return (
    <>
      <header className="pv-bar"><h1>已保存</h1></header>
      <div className="pv-pad">
        <p className="muted pv-small">
          看過的文章、以及列表上預先載入的文章會存在這台裝置，離線也能看、能搜尋。目前 {num(list.length)} 篇，約 {(bytes / 1048576).toFixed(1)} MB。
          最多留 {KEEP_MAX} 篇；超過 {Math.round(KEEP_MS / 86400000)} 天沒有連線更新、或原文已從 PinTT 下架的會自動刪除。
        </p>
        {list.length > 0 && (asking ? (
          <p className="pv-small">確定刪除裝置上的全部文章？ <button type="button" className="btn primary" onClick={() => { void clearArticles(); setAsking(false); }}>刪除</button> <button type="button" className="btn" onClick={() => setAsking(false)}>取消</button></p>
        ) : (
          <p><button type="button" className="btn" onClick={() => setAsking(true)}>全部清除</button></p>
        ))}
      </div>
      <div className="pv-list">
        {list.map((m) => {
          const [board, pid] = m.key.split("/");
          return (
            <Link key={m.key} href={articleHref(board, pid)} className={"pv-row" + (m.seen ? " seen" : "")}>
              <span className={"pv-net" + (m.net >= 100 ? " hot" : "")}>{m.net >= 100 ? "爆" : m.net}</span>
              <span className="pv-row-main">
                <span className="pv-row-title">{titleOf(m.title)}</span>
                <span className="pv-row-sub"><span className="chip small">{m.board_title}</span><span>{fmtShort(new Date(m.ts).toISOString())}</span><span>{m.seen ? "看過" : "還沒看"}</span></span>
              </span>
            </Link>
          );
        })}
        {list.length === 0 && <p className="pv-msg muted">還沒有保存的文章。看過的文章會自動出現在這裡。</p>}
      </div>
    </>
  );
}
