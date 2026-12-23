// 網站的任何一個頁面（全部文章、所有看板、梗圖牆、梗圖頁、話題、日期頁…）：
// 資料向 /api/viewer/page 拿（就是那一頁在網站上的資料），畫面用網站同一個頁面元件。
// 裝置上有上次的資料就先畫，再換成最新的。
import { useEffect, useLayoutEffect, useState } from "react";
import { matchRoute } from "@/views/routes";
import { useScroller, useTheme } from "../hooks";
import { navigate, type Loc } from "../router";
import { ApiError, cachedPage, fetchPage, pageInMemory, type PageResult } from "../store";
import Link from "../shims/link";

export default function PageScreen({ loc }: { loc: Loc }) {
  const url = loc.path + loc.search;
  const scroller = useScroller();
  const bbs = useTheme();
  const [res, setRes] = useState<PageResult | undefined>(() => pageInMemory(url));
  const [err, setErr] = useState<ApiError | null>(null);
  const [retry, setRetry] = useState(0);
  const m = matchRoute(loc.path);

  useEffect(() => {
    let stop = false;
    setErr(null);
    (async () => {
      const cached = pageInMemory(url) ?? (await cachedPage(url));
      if (stop) return;
      if (cached) setRes(cached);
      try {
        const fresh = await fetchPage(url);
        if (stop) return;
        if (fresh.redirect) navigate(fresh.redirect, { replace: true });
        else setRes(fresh);
      } catch (e) {
        if (!stop) setErr(e instanceof ApiError ? e : new ApiError("error", "載入失敗"));
      }
    })();
    return () => { stop = true; };
  }, [url, retry]);

  const has = !!res?.props;
  useLayoutEffect(() => { if (has || err) scroller.restore(); }, [has, err, scroller]);

  if (!m || res?.notFound) {
    return (
      <div className="pv-msg">
        <p>找不到這個頁面。</p>
        <p><Link href="/" className="btn primary">回熱門文章</Link></p>
      </div>
    );
  }
  if (!res?.props) {
    return err ? (
      <div className="pv-msg">
        <p>{err.kind === "offline" ? "離線中，這一頁沒有存在這台裝置上。" : err.message}</p>
        <p><button type="button" className="btn primary" onClick={() => setRetry((n) => n + 1)}>再試一次</button> <Link href="/" className="btn">回熱門文章</Link></p>
      </div>
    ) : (
      <div className="pv-art pv-skel" aria-hidden="true"><span /><span /><span /><span /><span /></div>
    );
  }
  const Page = m.mod.default;
  return (
    <>
      {err && <div className="pv-note" role="status">{err.kind === "offline" ? "離線中，顯示的是上次的內容。" : `${err.message}，顯示的是上次的內容。`} <button type="button" className="linkish" onClick={() => setRetry((n) => n + 1)}>再試一次</button></div>}
      {/* 主題由 App 決定，不用伺服器依 Cookie 判斷的那個 */}
      <Page {...res.props} bbs={bbs} />
    </>
  );
}
