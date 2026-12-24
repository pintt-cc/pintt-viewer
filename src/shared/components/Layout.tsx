// 網站版面（components/Layout）在 App 裡的替身。
// 網站的頁面元件原封不動拿來用，它們外面包的 <Layout> 在 App 裡換成這個：
// 一樣有看板列與跑馬燈，但不輸出給搜尋引擎的標籤，主題、圖片放大、分頁列由 App 的外框負責。
// 這個檔放在 src/overrides/，scripts/sync-shared.sh 同步後會蓋掉 src/shared 裡網站的那一份。
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import Logo from "./Logo";
import type { Board, Brief, Site } from "@/lib/types";
import { articleHref, titleOf } from "@/lib/format";
import { useScroller } from "../../hooks";

export const FALLBACK_BOARDS: Board[] = [
  { name: "Gossiping", title: "八卦" },
  { name: "Stock", title: "股票" },
  { name: "C_Chat", title: "希洽" },
];

let lastBoards: Board[] = FALLBACK_BOARDS;

export default function Layout({ title, site, boards, activeBoard, ticker, children }: {
  title: string; bbs: boolean; site?: Site; boards?: Board[]; activeBoard?: string | null; ticker?: Brief[];
  children: ReactNode; noindex?: boolean; meta?: unknown; jsonLd?: unknown; rss?: unknown;
}) {
  const scroller = useScroller();
  const { pathname } = useRouter();
  if (boards && boards.length) lastBoards = boards;
  const list = boards && boards.length ? boards : lastBoards;
  useEffect(() => {
    if (scroller.visible) document.title = title.replace(/ · PinTT$/, "") + " · PinTT Viewer";
  }, [title, scroller.visible]);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>("a.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeBoard]);
  const memes = /^\/memes?(\/|$)/.test(pathname);
  const ranks = /^\/(links?|fastest)(\/|$)/.test(pathname);
  return (
    <>
      <header className="pv-bar pv-sitebar">
        <button type="button" className="pv-logo" onClick={() => scroller.el()?.scrollTo({ top: 0, behavior: "smooth" })} aria-label="回到最上面">
          <Logo cell={2} />
        </button>
        <nav className="nav" aria-label="看板" ref={navRef}>
          <Link href="/" className={!activeBoard && !memes && pathname === "/" ? "on" : ""}>熱門</Link>
          {site?.memes !== false && <Link href="/memes" className={memes ? "on" : ""}>梗圖</Link>}
          {/* 排行：爆文排行、轉貼排行（頁面裡互相切換），連結頁也算這一區 */}
          <Link href="/links" className={ranks ? "on" : ""}>排行</Link>
          {list.map((b) => <Link key={b.name} href={`/b/${b.name}`} className={activeBoard === b.name ? "on" : ""}>{b.title}</Link>)}
          <Link href="/boards" className={pathname === "/boards" ? "on" : ""}>所有看板</Link>
          <Link href="/topics" className={pathname === "/topics" ? "on" : ""}>話題</Link>
        </nav>
      </header>
      {ticker && ticker.length > 0 && (
        <div className="ticker" aria-label="動態看板">
          <div className="ticker-track">
            {[...ticker, ...ticker].map((k, i) => (
              <Link key={i} href={articleHref(k.board, k.ptt_id)} tabIndex={i < ticker.length ? 0 : -1} aria-hidden={i >= ticker.length}>
                <span className="star">★</span> [{k.board_title ?? k.board}] {titleOf(k.title)} <span className="net">爆{k.net}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className="pv-content">{children}</div>
      <footer className="footer">
        <div className="wrap">
          <span>PinTT Viewer · 文章內容版權屬原作者</span>
          <span className="sp" />
          <Link href="/about">關於</Link>
          <Link href="/about#terms">服務條款</Link>
          <Link href="/request" rel="nofollow">申請刪除</Link>
          <Link href="/about#privacy">隱私權政策</Link>
        </div>
      </footer>
    </>
  );
}

export function SupportMail() {
  return <a href="mailto:support@pintt.cc">support@pintt.cc</a>;
}
