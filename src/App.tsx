// 外框：決定現在顯示哪個畫面，並把最近幾個畫面留著。
//
// 留著的畫面只是藏起來（不拆掉），所以從文章按「返回」時，列表還是原本那一個：
// 不重新載入、不重畫，捲動位置也在原地。寬螢幕（電腦）左邊列表、右邊文章同時顯示。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import LightboxHost from "@/components/Lightbox";
import { ScrollerContext, useMedia, useOnline, type Scroller } from "./hooks";
import { goBack, navigate, routeOf, useLoc, type Loc } from "./router";
import ArticleScreen from "./screens/Article";
import BoardsScreen from "./screens/Boards";
import ListScreen from "./screens/List";
import SavedScreen from "./screens/Saved";
import SearchScreen from "./screens/Search";
import Link from "./shims/link";

const MAX_ALIVE = 6;
const HOME: Loc = { id: 0, path: "/", search: "" };

function Screen({ loc, visible, children }: { loc: Loc; visible: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef(Number(sessionStorage.getItem(`pv:y:${loc.id}`) ?? "0"));
  // 內容還沒畫出來之前不記位置（這時捲動區很短，位置會被當成 0）
  const waiting = useRef(true);
  const timer = useRef(0);
  useLayoutEffect(() => {
    if (visible && ref.current && !waiting.current) ref.current.scrollTop = saved.current;
  }, [visible]);
  const ctx = useMemo<Scroller>(() => ({
    el: () => ref.current,
    restore: (y) => {
      if (!waiting.current) return;
      waiting.current = false;
      if (ref.current) ref.current.scrollTop = y ?? saved.current;
    },
    visible,
  }), [visible]);
  const onScroll = () => {
    if (waiting.current || !visible || !ref.current) return;
    saved.current = ref.current.scrollTop;
    if (!timer.current) {
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        try { sessionStorage.setItem(`pv:y:${loc.id}`, String(Math.round(saved.current))); } catch { /* 存不進去就算了 */ }
      }, 300);
    }
  };
  const kind = routeOf(loc.path).kind;
  return (
    <div className={`pv-screen pv-${kind === "article" ? "detail" : "master"}`} ref={ref} hidden={!visible} onScroll={onScroll}
         onWheel={() => { waiting.current = false; }} onTouchMove={() => { waiting.current = false; }} data-kind={kind}>
      <ScrollerContext.Provider value={ctx}>{children}</ScrollerContext.Provider>
    </div>
  );
}

function view(loc: Loc) {
  const r = routeOf(loc.path);
  switch (r.kind) {
    case "list": return <ListScreen loc={loc} board={r.board} />;
    case "article": return <ArticleScreen board={r.board} pid={r.pid} />;
    case "boards": return <BoardsScreen />;
    case "search": return <SearchScreen loc={loc} />;
    case "saved": return <SavedScreen />;
    default: return <NotHere path={loc.path} />;
  }
}

function NotHere({ path }: { path: string }) {
  return (
    <div className="pv-msg">
      <p>PinTT Viewer 沒有這個頁面。</p>
      <p><Link href="/" className="btn primary">回熱門文章</Link> <Link href={path} className="btn">在一般網頁版開啟 ↗</Link></p>
    </div>
  );
}

const TABS: [string, string, string][] = [
  ["/", "熱門", "M3 17l6-6 4 4 8-8M15 7h6v6"],
  ["/boards", "看板", "M4 6h16M4 12h16M4 18h16"],
  ["/search", "搜尋", "M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"],
  ["/saved", "已保存", "M6 4h12v16l-6-4-6 4z"],
];

export const isDark = () => {
  const v = localStorage.getItem("pv:theme");
  return v ? v === "bbs" : matchMedia("(prefers-color-scheme: dark)").matches;
};

export default function App() {
  const loc = useLoc();
  const wide = useMedia("(min-width: 1000px)");
  const online = useOnline();
  const [bbs, setBbs] = useState(isDark);
  const route = routeOf(loc.path);

  // 留著的畫面：現在這個排最後；太多就拆掉最久沒用的
  const aliveRef = useRef<Loc[]>([]);
  const alive = useMemo(() => {
    let list = aliveRef.current.filter((l) => l.id !== loc.id);
    list.push(loc);
    if (list.length > MAX_ALIVE) {
      // 最近的列表（寬螢幕左欄、返回時最常回去的地方）不拆
      const base = [...list].reverse().find((l) => routeOf(l.path).kind !== "article");
      const victim = list.find((l) => l.id !== loc.id && l.id !== base?.id);
      list = list.filter((l) => l !== victim);
    }
    aliveRef.current = list;
    return list;
  }, [loc]);

  // 寬螢幕看文章時，左欄顯示最近的列表；直接開文章進來的（前面沒有列表）就顯示熱門
  const baseLoc = route.kind === "article" && wide
    ? [...alive].reverse().find((l) => routeOf(l.path).kind !== "article") ?? HOME
    : null;
  const screens = baseLoc && baseLoc.id === 0 ? [baseLoc, ...alive] : alive;

  const toggleTheme = useCallback(() => {
    setBbs((v) => { localStorage.setItem("pv:theme", v ? "light" : "bbs"); return !v; });
  }, []);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bbs ? "#000000" : "#ffffff");
    document.body.style.background = bbs ? "#000" : "#f5f6f8";
  }, [bbs]);

  // 鍵盤：Esc 返回、/ 搜尋（文章的 ← → 在文章畫面自己處理）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector(".lb, dialog[open], .dd.open")) return;
      if (e.key === "Escape" && routeOf(location.pathname).kind === "article") { e.preventDefault(); goBack(); }
      if (e.key === "/") { e.preventDefault(); navigate("/search"); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const tab = route.kind === "list" ? (route.board ? "/boards" : "/") : route.kind === "article" ? "" : loc.path;
  return (
    <div className={"app pv" + (bbs ? " bbs" : "") + (wide ? " pv-wide" : "") + (route.kind === "article" ? " pv-reading" : "")}>
      {!online && <div className="pv-offline" role="status">離線中：只能看已保存的文章</div>}
      <div className="pv-panes">
        {screens.map((l) => (
          <Screen key={l.id} loc={l} visible={l.id === loc.id || l.id === baseLoc?.id}>{view(l)}</Screen>
        ))}
        {wide && route.kind !== "article" && (
          <div className="pv-screen pv-detail pv-blank">
            <div className="pv-msg"><p className="muted">選一篇文章，內容會顯示在這裡。</p><p className="muted pv-keys">← → 上下篇　Esc 返回　/ 搜尋</p></div>
          </div>
        )}
      </div>
      <nav className="pv-tabs" aria-label="主選單">
        {TABS.map(([href, label, icon]) => (
          <Link key={href} href={href} className={tab === href ? "on" : ""} aria-current={tab === href ? "page" : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
            <span>{label}</span>
          </Link>
        ))}
        <button type="button" onClick={toggleTheme} aria-label={bbs ? "改用淺色" : "改用深色（BBS 風格）"}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={bbs ? "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" : "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"} />
          </svg>
          <span>{bbs ? "淺色" : "深色"}</span>
        </button>
      </nav>
      <LightboxHost />
    </div>
  );
}
