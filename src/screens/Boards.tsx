// 所有看板
import { useEffect, useLayoutEffect, useState } from "react";
import { useScroller } from "../hooks";
import { ApiError, loadBoards, type BoardInfo } from "../store";
import Link from "../shims/link";

export default function BoardsScreen() {
  const scroller = useScroller();
  const [boards, setBoards] = useState<BoardInfo[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    loadBoards().then(setBoards).catch((e) => setErr(e instanceof ApiError && e.kind === "offline" ? "離線中，看板清單還沒存過。" : "看板清單載入失敗。"));
  }, []);
  useLayoutEffect(() => { if (boards) scroller.restore(); }, [boards, scroller]);
  const k = q.trim().toLowerCase();
  const list = (boards ?? []).filter((b) => !k || b.name.toLowerCase().includes(k) || b.title.toLowerCase().includes(k));
  return (
    <>
      <header className="pv-bar"><h1>看板</h1></header>
      <div className="pv-pad">
        <input className="pv-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="找看板（中文或英文板名）" aria-label="找看板" />
        {err && <p className="pv-note">{err}</p>}
        <div className="pv-boards">
          {list.map((b) => <Link key={b.name} href={`/b/${b.name}`}><b>{b.title}</b><span className="muted">{b.name}</span></Link>)}
        </div>
        {boards && list.length === 0 && <p className="muted">沒有符合的看板。</p>}
      </div>
    </>
  );
}
