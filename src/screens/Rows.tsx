// 列表的一列。看過的變淡；寬螢幕上，右邊正在看的那一篇會標出來
import { memo, useState } from "react";
import { articleHref, directImage, fmtShort, imgReferrer, num, thumbImage, titleOf } from "@/lib/format";
import { useMeta } from "../hooks";
import { keyOf, type Row } from "../store";
import Link from "../shims/link";

function thumbOf(it: Row): string | null {
  if (it.thumb) return it.thumb;
  const first = it.images[0];
  return first ? thumbImage(first, "m") ?? directImage(first) : null;
}

export const ArticleRow = memo(function ArticleRow({ it, current, showBoard }: { it: Row; current: boolean; showBoard: boolean }) {
  const meta = useMeta(keyOf(it.board, it.ptt_id));
  const [bad, setBad] = useState(false);
  const src = bad ? null : thumbOf(it);
  const top = it.top.find((p) => p.content);
  return (
    <Link href={articleHref(it.board, it.ptt_id)} className={"pv-row" + (meta?.seen ? " seen" : "") + (current ? " cur" : "")} aria-current={current ? "true" : undefined}>
      <span className={"pv-net" + (it.net >= 100 ? " hot" : it.net < 0 ? " boo" : "")} aria-label={`淨推文 ${it.net}`}>{it.net >= 100 ? "爆" : it.net}</span>
      <span className="pv-row-main">
        <span className="pv-row-title">{titleOf(it.title)}</span>
        <span className="pv-row-sub">
          {showBoard && <span className="chip small">{it.board_title}</span>}
          <span>{fmtShort(it.posted_ts)}</span>
          {it.net >= 100 && <span>推 {num(it.net)}</span>}
          {!!it.gain && it.gain > 0 && <span className="pv-gain">▲ {it.gain}／小時</span>}
          {it.image_count > 0 && <span>圖 {it.image_count}</span>}
          {it.deleted && <span>原文已刪</span>}
          {meta && <span className="pv-saved" title="已存在這台裝置，離線也能看">● 已保存</span>}
        </span>
        {top && <span className="pv-row-push"><b className={top.tag === "噓" ? "boo" : ""}>{top.tag}</b> {top.content}</span>}
      </span>
      {src && <img className="pv-thumb" src={src} alt="" loading="lazy" decoding="async" referrerPolicy={imgReferrer(src)} onError={() => setBad(true)} />}
    </Link>
  );
});
