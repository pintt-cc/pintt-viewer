# batch A 的檢查：新頁面、RSS、分享圖卡。先起隔離環境（up.sh，含 OLD_WEB_IMG）並灌 seed-links.sql、seed-batch-a.sql。
import re, struct, subprocess, sys, time, urllib.request, urllib.parse, xml.dom.minidom
N = "http://127.0.0.1:56302"
fails = []
def get(path, cookie="", redirect=True):
    rq = urllib.request.Request(N + path, headers={"Cookie": cookie} if cookie else {})
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k): return None
    op = urllib.request.build_opener() if redirect else urllib.request.build_opener(NoRedirect)
    try:
        with op.open(rq, timeout=30) as r: return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e: return e.code, dict(e.headers), e.read()
def check(name, ok, detail=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {detail}" if detail else ""))
    if not ok: fails.append(name)
def sql(q):
    return subprocess.run(["docker", "exec", "-i", "pintt-viewer-test-db", "psql", "-U", "pintt_owner", "-d", "pintt", "-h", "127.0.0.1", "-qtAc", q], capture_output=True, text=True, check=True).stdout.strip()
q = urllib.parse.quote
tsmc = sql("select b.name || '/' || a.ptt_id from archive.articles a join archive.boards b on b.id=a.board_id where a.index_title like '%台積電%'")
plain = sql("select b.name || '/' || a.ptt_id from archive.articles a join archive.boards b on b.id=a.board_id where b.name='C_Chat' order by a.id limit 1")

# ---- 最快爆文
s, h, b = get("/fastest"); t = b.decode()
rows = re.findall(r'class="fast-time"><b>([^<]+)</b>', t)
check("/fastest 200，有排行", s == 200 and len(rows) >= 5, f"{rows[:7]}")
check("/fastest 由快到慢", rows[0] == "6 分鐘" and rows[1].endswith("分鐘") and "小時" in rows[-1], str(rows[:3]))
check("/fastest 可收錄、canonical", 'rel="canonical" href="https://pintt.cc/fastest"' in t and 'content="index, follow' in t)
check("/fastest 有排行切換", 'class="seg rank-tabs"' in t and 'href="/links"' in t)
s, h, b = get("/fastest?range=month&board=C_Chat"); t = b.decode()
check("/fastest 篩選不收錄、沒爆文的看板顯示空白提示", s == 200 and "noindex, follow" in t and "還沒有爆文" in t)
check("/fastest 看板名稱不合法 404", get("/fastest?board=a/b")[0] == 404)
# ---- 看板數據
s, h, b = get("/b/Gossiping/stats"); t = b.decode()
check("/b/Gossiping/stats 200", s == 200 and "八卦板數據" in t and t.count("<svg class=\"bars\"") == 2)
check("看板數據：文章不到門檻不收錄", "noindex, follow" in t)
check("看板數據：有最快爆文、連結、分類、話題", all(k in t for k in ["爆得最快的文章", "討論最熱的連結", "文章分類", "常談的話題", "/topic/" + q("台積電")]))
check("看板數據：沒有這個看板 404", get("/b/Nope/stats")[0] == 404)
s, h, b = get("/b/Gossiping"); t = b.decode()
check("看板頁有數據入口與 RSS", 'href="/b/Gossiping/stats"' in t and 'type="application/rss+xml" title="PinTT 八卦板熱門文章" href="/b/Gossiping/rss.xml"' in t)
s, h, b = get("/"); t = b.decode()
check("首頁有排行榜區塊、全站 RSS、頁尾連結", 'class="panel ranks"' in t and 'href="/rss.xml"' in t and '<a href="/fastest">最快爆文</a>' in t)
# ---- RSS
for path, want in [("/rss.xml", "PinTT：PTT 熱門文章"), ("/b/C_Chat/rss.xml", "PinTT 希洽板熱門文章"), ("/topic/" + q("台積電") + "/rss.xml", "PinTT「台積電」相關文章")]:
    s, h, b = get(path)
    try:
        d = xml.dom.minidom.parseString(b); items = d.getElementsByTagName("item"); title = d.getElementsByTagName("title")[0].firstChild.data
        first = items[0]
        ok = s == 200 and h.get("Content-Type", "").startswith("application/rss+xml") and title == want and 0 < len(items) <= 30 and "max-age=600" in h.get("Cache-Control", "") \
            and first.getElementsByTagName("link")[0].firstChild.data.startswith("https://pintt.cc/a/") and first.getElementsByTagName("pubDate")[0].firstChild.data.endswith("GMT")
        check(f"RSS {urllib.parse.unquote(path)}", ok, f"{len(items)} 篇，{len(b)} bytes")
    except Exception as e:
        check(f"RSS {path}", False, f"{s} {e}")
s, h, b = get("/rss.xml"); t = b.decode()
check("RSS 摘要：有鄉民摘要的用摘要，沒有全文", "鄉民多半認為這次法說會" in t and "這一段是用來把文章撐長的文字，測試捲動與讀到哪裡的記憶功能。\n\n這一段" not in t and max(len(x) for x in re.findall(r"<description>(.*?)</description>", t, re.S)) < 400)
s, h, b = get("/topic/" + q("臺積電") + "/rss.xml", redirect=False)
check("RSS 話題別名轉到正式名稱", s in (301, 308) and h.get("Location", "").endswith("/topic/" + q("台積電") + "/rss.xml"), f"{s} {h.get('Location')}")
check("RSS 沒有的話題／看板 404", get("/topic/zzzz/rss.xml")[0] == 404 and get("/b/Nope/rss.xml")[0] == 404)
s, h, b = get("/sitemap/pages.xml"); t = b.decode()
check("sitemap 有 /fastest、沒有 RSS", "https://pintt.cc/fastest<" in t and "rss.xml" not in t)
s, h, b = get("/robots.txt")
check("robots.txt 允許 /api/og/", b"Allow: /api/og/" in b)
# ---- 分享圖卡
times = []
for a in [tsmc, plain]:
    t0 = time.time(); s, h, b = get(f"/api/og/a/{a}.png"); times.append(round(time.time() - t0, 2))
    w, hh = struct.unpack(">II", b[16:24]) if b[:8] == b"\x89PNG\r\n\x1a\n" else (0, 0)
    check(f"圖卡 {a}", s == 200 and h.get("Content-Type") == "image/png" and (w, hh) == (1200, 630) and "max-age=86400" in h.get("Cache-Control", ""), f"{w}x{hh} {len(b)} bytes {times[-1]}s")
    open("out/og-" + a.split("/")[0] + ".png", "wb").write(b)
check("圖卡：沒有這篇 404", get("/api/og/a/Gossiping/M.1700000000.A.FFF.png")[0] == 404 and get("/api/og/a/Bad%20Board/x.png")[0] == 404)
t0 = time.time()
import concurrent.futures
with concurrent.futures.ThreadPoolExecutor(8) as ex: codes = list(ex.map(lambda i: get(f"/api/og/a/{tsmc}.png")[0], range(16)))
check("圖卡：同時 16 個請求都成功", codes == [200] * 16, f"{round(time.time() - t0, 2)}s 共 16 張")
mem = subprocess.run(["docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", "pintt-viewer-test-newweb"], capture_output=True, text=True).stdout.strip()
print("     記憶體（畫完 18 張後）：", mem, "單張時間：", times)
s, h, b = get(f"/a/{plain}"); t = b.decode()
check("文章頁沒有圖：og:image 用圖卡、大圖卡片", f'property="og:image" content="https://pintt.cc/api/og/a/{plain}.png"' in t and 'name="twitter:card" content="summary_large_image"' in t)
# ---- 轉貼排行
s, h, b = get("/links?range=month"); t = b.decode()
check("轉貼排行：X 用貼文內容當標題、四天的常駐連結不列", "這是貼文的內容，應該變成卡片的標題" in t and "X・某人 (@someone)" in t and "四天都有人貼的行情表" not in t and 'class="seg rank-tabs"' in t)
print("\n失敗：", fails or "無")
sys.exit(1 if fails else 0)
