# batch D 的瀏覽器檢查：瀑布牆、看更多、視窗→全螢幕→回視窗、併連結、不登入收藏、登入匯入、動圖、viewer。
# 先 sh up_d.sh；python3 -I batch_d.py
import json, subprocess, sys, time, urllib.request
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wd import Browser
B = "http://127.0.0.1:56422"; V = "http://127.0.0.1:56420"; OUT = "out"
res = []
def check(name, cond, info=""):
    res.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, "" if cond else info, flush=True)
def sql(q):
    return subprocess.run(["docker", "exec", "pintt-d-test-db", "psql", "-U", "pintt_owner", "-d", "pintt", "-h", "127.0.0.1", "-Atc", q], capture_output=True, text=True).stdout.strip()
def get(url):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k): return None
    try:
        r = urllib.request.build_opener(NoRedirect).open(url, timeout=20); return r.status, dict(r.headers), r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode()
# lib/slug.ts 的 Python 版（連結）
ALPHA = "abcdefghijkmnpqrstuvwxyz23456789"; KEYS = [0x6c696e6b, 0x165667b1, 0xd3a2646c, 0xfd7046c5]
def imul(a, b): return (a * b) & 0xffffffff
def f(x, k):
    v = imul((x + k) & 0xffffffff, 0x9e3779b1); v ^= v >> 15; v = imul(v, 0x85ebca77); v ^= v >> 13; return v & 0xfffff
def slug(i):
    l, r = i >> 20, i & 0xfffff
    for k in KEYS: l, r = r, l ^ f(r, k)
    return "".join(ALPHA[(h >> s) & 31] for h in (l, r) for s in (15, 10, 5, 0))
RECTS = "return [...document.querySelectorAll('.lk-card')].map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top+scrollY),Math.round(r.width),Math.round(r.height)]})"
KEY = "pintt.bookmarks.v1"
LOCAL = f"return JSON.parse(localStorage.getItem('{KEY}')||'null')"

def masonry(b, name, cols_min):
    b.go(B + "/links?range=month"); b.wait("return document.querySelector('.lk-wall.masonry')", 10, "masonry class")
    time.sleep(1.5)
    r = b.js(RECTS); n = len(r)
    lefts = sorted(set(x[0] for x in r)); cols = len(lefts)
    check(f"wall {name}: 30 cards, {cols} columns", n == 30 and cols >= cols_min, (n, cols))
    check(f"wall {name}: ranks 1..{cols} across the top row", all(r[i][1] == r[0][1] and r[i][0] == lefts[i] for i in range(cols)), r[:cols])
    check(f"wall {name}: heights differ (not equal rows)", len(set(x[3] for x in r)) > 3 or cols == 1, sorted(set(x[3] for x in r)))
    # 每一欄由上往下沒有重疊、空隙不超過間距＋一列
    ok = True; worst = 0
    for L in lefts:
        col = sorted((x for x in r if x[0] == L), key=lambda x: x[1])
        for a, c in zip(col, col[1:]):
            gap = c[1] - (a[1] + a[3]); worst = max(worst, gap); ok = ok and 8 <= gap <= 20
    check(f"wall {name}: no overlap, no holes (gaps 8–20px)", ok, worst)
    # 往最短的一欄放：每張卡片放下去時，它那一欄的底不比別欄高出超過一張卡的誤差
    bottoms = {L: 0 for L in lefts}; shortest = True
    for x in r:
        if bottoms[x[0]] > min(bottoms.values()) + 6: shortest = False
        bottoms[x[0]] = x[1] + x[3]
    check(f"wall {name}: each card goes to the shortest column", shortest)
    ov = b.js("return [document.documentElement.scrollWidth, innerWidth]")
    check(f"wall {name}: no horizontal overflow", ov[0] <= ov[1], ov)
    b.shot(f"{OUT}/bd-links-{name}.png")
    return r

# ---------- 電腦 ----------
b = Browser(4480, 1280, 1400)
try:
    masonry(b, "d", 3)
    # 併連結：四個長得一樣的，同一篇文章的三個併成一張，另一篇文章的那個不併
    api = json.loads(get(B + "/api/app/links?range=month&page=1")[2]); api2 = json.loads(get(B + "/api/app/links?range=month&page=2")[2])
    same = [x for x in api["items"] + api2["items"] if x["title"].startswith("卡片一覽")]
    check("merge: 4 identical previews → 2 cards (3 in one article merged, the other kept)", len(same) == 2 and sorted(x["n"] for x in same) == [1, 1], [(x["id"], x["n"]) for x in same])
    ids = [int(x) for x in sql("SELECT id FROM archive.link_previews WHERE url LIKE 'https://cards.example.com/%' ORDER BY id").split()]
    check("merge: representative is the lowest id", sorted(x["id"] for x in same) == [ids[0], ids[3]], (ids, [x["id"] for x in same]))
    st, h, _ = get(B + "/link/" + slug(ids[1]))
    check("merge: merged-away link page → 308 to the representative", st == 308 and h.get("Location", h.get("location", "")).endswith("/link/" + slug(ids[0])), (st, h.get("Location")))
    st, _, body = get(B + "/link/" + slug(ids[0]))
    check("merge: representative page works", st == 200 and "卡片一覽" in body, st)
    sm = get(B + "/sitemap/links.xml")[2] if get(B + "/sitemap/links.xml")[0] == 200 else ""
    # 看更多
    href = b.js("return document.querySelector('.meme-more a').getAttribute('href')")
    check("load more: button with ?page=2 fallback, no prev/next pager", "page=2" in href and b.js("return !document.querySelector('nav.pager')"), href)
    total = api["total"]
    b.js("document.querySelector('.meme-more a').click()")
    b.wait("return document.querySelectorAll('.lk-card').length > 30", 10, "more cards")
    time.sleep(1.2)
    st = b.js("const c=[...document.querySelectorAll('.lk-card')];return [c.length, c.map(x=>x.querySelector('.lk-rank').textContent), new Set(c.map(x=>x.querySelector('.lk-main').getAttribute('href'))).size, !!document.querySelector('.meme-more'), location.search]")
    check("load more: all links shown, ranks continue 1..N, no duplicates", st[0] == total and st[1] == [str(i + 1) for i in range(total)] and st[2] == total, (st[0], total, st[1][28:33]))
    check("load more: button gone at the end, URL unchanged", not st[3] and st[4] == "?range=month", st[3:])
    r = b.js(RECTS)
    ok = all(c[1] - (a[1] + a[3]) >= 8 for L in set(x[0] for x in r) for a, c in zip(*(lambda col: (col, col[1:]))(sorted((x for x in r if x[0] == L), key=lambda x: x[1]))))
    check("load more: new cards join the masonry without overlap", ok and b.js("return [...document.querySelectorAll('.lk-card')].every(c=>/span \\d+/.test(c.style.gridRowEnd))"))
    # 視窗：按鈕列、全螢幕
    b.go(B + "/links?range=month"); b.wait("return document.querySelector('.lk-wall.masonry')")
    b.js("[...document.querySelectorAll('.lk-card')].find(c=>c.querySelector('img.lk-img')).querySelector('.lk-main').click()")
    b.wait("return document.querySelector('dialog.lk-dlg')?.open", 5, "dialog")
    time.sleep(0.5)
    st = b.js("const d=document.querySelector('dialog.lk-dlg');const a=d.querySelector('.lk-acts');const k=[...a.children].map(x=>x.className);const o=a.querySelector('.lk-out').getBoundingClientRect(),g=a.querySelector('.meme-go').getBoundingClientRect();return [k, !!d.querySelector('.meme-foot'), Math.round(g.left-o.right), Math.abs((g.top+g.bottom)/2-(o.top+o.bottom)/2)<4, a.querySelector('.meme-go').getAttribute('href'), !!a.querySelector('button.bm')]")
    check("dialog: 前往原始連結 | 連結頁 | 收藏 on one row, old foot row gone", st[0][0].find("lk-out") >= 0 and st[0][1] == "meme-go" and "bm" in st[0][2] and not st[1] and st[2] > 0 and st[3] and st[4].startswith("/link/") and st[5], st)
    b.shot(f"{OUT}/bd-dialog-d.png")
    b.js("document.querySelector('dialog.lk-dlg .lk-zoom').click()"); time.sleep(0.6)
    st = b.js("const d=document.querySelector('dialog.lk-dlg');const l=document.querySelector('.lb');return [!!l, d?d.open:null, l?getComputedStyle(l).position:null, l?!!l.querySelector('img'):null]")
    check("zoom: full-screen viewer shown, dialog put away (still mounted)", st == [True, False, "fixed", True], st)
    top = b.js("const l=document.querySelector('.lb').getBoundingClientRect();const e=document.elementFromPoint(l.width/2,l.height/2);return !!e.closest('.lb')")
    check("zoom: viewer is on top (centre of the screen belongs to it)", top)
    b.shot(f"{OUT}/bd-zoom-d.png")
    b.keys("\ue00c"); time.sleep(0.6)
    st = b.js("const d=document.querySelector('dialog.lk-dlg');return [!!document.querySelector('.lb'), d?d.open:null]")
    check("zoom: Esc closes the viewer and returns to the dialog", st == [False, True], st)
    b.js("document.querySelector('dialog.lk-dlg .lk-zoom').click()"); time.sleep(0.5)
    b.js("document.querySelector('.lb-bar button[aria-label=\"關閉\"]').click()"); time.sleep(0.5)
    st = b.js("const d=document.querySelector('dialog.lk-dlg');return [!!document.querySelector('.lb'), d?d.open:null]")
    check("zoom: ✕ on the viewer returns to the dialog too", st == [False, True], st)
    b.keys("\ue00c"); time.sleep(0.5)
    check("dialog: Esc then closes the dialog", b.js("return !document.querySelector('dialog.lk-dlg') && !document.querySelector('.lb')"))
    # 連結頁
    hid = int(sql("SELECT id FROM archive.link_previews WHERE image IS NOT NULL ORDER BY id LIMIT 1"))
    b.go(B + "/link/" + slug(hid)); time.sleep(1.2)
    st = b.js("return [!!document.querySelector('.lp-top .lk-zoom img.lp-img'), !!document.querySelector('.lp-top .lk-acts .lk-out'), !!document.querySelector('.lp-top .lk-acts button.bm')]")
    check("link page: zoomable image, bookmark beside the outbound button", all(st), st)
    b.js("document.querySelector('.lp-top .lk-zoom').click()"); time.sleep(0.5)
    check("link page: full-screen viewer opens", b.js("return !!document.querySelector('.lb img')"))
    b.shot(f"{OUT}/bd-linkpage-zoom-d.png")
    b.keys("\ue00c"); time.sleep(0.4)
    check("link page: Esc closes it", b.js("return !document.querySelector('.lb')"))
    b.shot(f"{OUT}/bd-linkpage-d.png")
    # 沒有圖的連結頁：單欄、沒有空按鈕佔位
    nid = int(sql("SELECT id FROM archive.link_previews WHERE url = 'https://video.example.com/v2'"))
    b.go(B + "/link/" + slug(nid)); time.sleep(1)
    check("link page without image: no empty zoom box", b.js("const z=document.querySelector('.lp-top .lk-zoom');return !z || getComputedStyle(z).display==='none'"))

    # ---------- 不登入收藏 ----------
    b.go(B + "/"); b.js("localStorage.clear()"); b.go(B + "/")
    b.wait("return document.querySelector('.card-bookmark')", 10, "bookmark buttons for visitors")
    check("anon: header has 收藏 link", b.js("return document.querySelector('.header-right a.hdr-bm')?.getAttribute('href')") == "/bookmarks")
    title = b.js("const c=document.querySelector('.card');c.querySelector('.card-bookmark').click();return c.querySelector('.card-title a:last-child').textContent"); time.sleep(0.5)
    st = b.js("return [document.querySelector('.card-bookmark').getAttribute('aria-pressed'), JSON.parse(localStorage.getItem('pintt.bookmarks.v1')).articles.length]")
    check("anon: article bookmarked into localStorage", st == ["true", 1], st)
    b.go(B + "/"); b.wait("return document.querySelector('.card-bookmark')")
    check("anon: still marked after reload", b.js("return document.querySelector('.card-bookmark.on') !== null"))
    b.go(B + "/memes?range=all"); time.sleep(1.5)
    b.js("[...document.querySelectorAll('.meme')].find(x=>!x.querySelector('.meme-gif')).click()"); b.wait("return document.querySelector('dialog.meme-dlg .bm')", 8, "meme dialog bookmark")
    b.js("document.querySelector('dialog.meme-dlg .bm').click()"); time.sleep(0.5)
    b.go(B + "/links?range=month"); b.wait("return document.querySelector('.lk-wall.masonry')")
    ltitle = b.js("const c=document.querySelector('.lk-card');c.querySelector('.lk-main').click();return c.querySelector('.lk-title').textContent")
    b.wait("return document.querySelector('dialog.lk-dlg .bm')", 5, "link bookmark")
    b.js("document.querySelector('dialog.lk-dlg .bm').click()"); time.sleep(0.5)
    loc = b.js(LOCAL)
    check("anon: meme and link bookmarked too (one key, three kinds)", [len(loc[k]) for k in ("articles", "memes", "links")] == [1, 1, 1], loc)
    b.go(B + "/bookmarks"); b.wait("return document.querySelector('.bm-list li, .form-box .muted')", 10); time.sleep(1)
    st = b.js("return [location.pathname, !!document.querySelector('.bm-note'), [...document.querySelectorAll('.bm-list .t')].map(x=>x.textContent), document.querySelectorAll('.bm-tabs a').length]")
    check("anon: /bookmarks works without login, shows the article and the login note", st[0] == "/bookmarks" and st[1] and st[2] == [title] and st[3] == 3, st)
    b.shot(f"{OUT}/bd-bookmarks-anon-d.png")
    b.go(B + "/bookmarks?tab=memes"); b.wait("return document.querySelector('.bm-memes li')", 10)
    check("anon: meme tab lists the meme", b.js("return [...document.querySelectorAll('.bm-memes .t')].map(x=>x.textContent)") == ["測試梗圖"])
    b.go(B + "/bookmarks?tab=links"); b.wait("return document.querySelector('.bm-links li')", 10)
    st = b.js("return [[...document.querySelectorAll('.bm-links .t')].map(x=>x.textContent), document.querySelector('.bm-links a').getAttribute('href')]")
    check("anon: link tab lists the link", st[0] == [ltitle] and st[1].startswith("/link/"), st)
    b.shot(f"{OUT}/bd-bookmarks-links-d.png")
    b.js("document.querySelector('.bm-links .linkish').click()"); time.sleep(0.6)
    check("anon: remove works", b.js("return document.querySelectorAll('.bm-links li').length") == 0 and len(b.js(LOCAL)["links"]) == 0)
    # 已經不公開的：只剩「已移除」，不帶標題
    aid = b.js(LOCAL)["articles"][0][0]
    sql(f"UPDATE archive.articles SET public_hidden = true WHERE id = {aid}")
    b.go(B + "/bookmarks"); b.wait("return document.querySelector('.bm-list li')", 10)
    st = b.js("return document.querySelector('.bm-list li').textContent")
    check("anon: hidden article shows as removed, no title", "已移除" in st and title not in st, st)
    sql(f"UPDATE archive.articles SET public_hidden = false WHERE id = {aid}")
    # 再收藏一個連結，等一下匯入用
    b.go(B + "/links?range=month"); b.wait("return document.querySelector('.lk-wall.masonry')")
    b.js("document.querySelector('.lk-card .lk-main').click()"); b.wait("return document.querySelector('dialog.lk-dlg .bm')")
    b.js("document.querySelector('dialog.lk-dlg .bm').click()"); time.sleep(0.5)

    # ---------- 登入：匯入 ----------
    check("login: nothing in the account before", sql("SELECT (SELECT count(*) FROM members.bookmarks) + (SELECT count(*) FROM members.meme_bookmarks) + (SELECT count(*) FROM members.link_bookmarks)") == "0")
    b.js("document.cookie='pintt_m=batch-d-test-token; path=/'")
    b.go(B + "/bookmarks"); b.wait("return document.querySelector('.bm-list li')", 10); time.sleep(0.8)
    st = b.js(f"return [localStorage.getItem('{KEY}'), !!document.querySelector('.bm-note'), [...document.querySelectorAll('.bm-list .t')].map(x=>x.textContent), document.querySelector('.form-box a').getAttribute('href'), document.querySelector('.hdr-acct')?.textContent]")
    check("login: local bookmarks imported, local copy cleared, list comes from the account", st[0] is None and not st[1] and st[2] == [title] and st[3] == "/account" and st[4] == "dtester", st)
    cnt = sql("SELECT (SELECT count(*) FROM members.bookmarks b JOIN members.accounts a ON a.id=b.member_id WHERE a.username='dtester') || ',' || (SELECT count(*) FROM members.meme_bookmarks) || ',' || (SELECT count(*) FROM members.link_bookmarks)")
    check("login: account now holds 1 article, 1 meme, 1 link", cnt == "1,1,1", cnt)
    b.go(B + "/bookmarks?tab=links"); b.wait("return document.querySelector('.bm-links li')", 10)
    check("login: link tab (ids from the account, details from the public API)", b.js("return [...document.querySelectorAll('.bm-links .t')].map(x=>x.textContent)") == [ltitle])
    b.shot(f"{OUT}/bd-bookmarks-member-d.png")
    b.js("document.querySelector('.bm-links .linkish').click()"); time.sleep(0.6)
    check("login: remove deletes it from the account", sql("SELECT count(*) FROM members.link_bookmarks") == "0")
    b.go(B + "/links?range=month"); b.wait("return document.querySelector('.lk-wall.masonry')")
    b.js("document.querySelectorAll('.lk-card .lk-main')[1].click()"); b.wait("return document.querySelector('dialog.lk-dlg .bm')")
    b.js("document.querySelector('dialog.lk-dlg .bm').click()"); time.sleep(0.6)
    check("login: bookmarking a link goes to the account, not localStorage", sql("SELECT count(*) FROM members.link_bookmarks") == "1" and b.js(f"return localStorage.getItem('{KEY}')") is None)
    b.go(B + "/bookmarks?tab=memes"); b.wait("return document.querySelector('.bm-memes li')", 10)
    check("login: meme tab", b.js("return [...document.querySelectorAll('.bm-memes .t')].map(x=>x.textContent)") == ["測試梗圖"])
    # 登出（cookie 沒了）：回到瀏覽器裡的（空的）
    b.js("document.cookie='pintt_m=; path=/; max-age=0'")
    b.go(B + "/bookmarks"); b.wait("return document.querySelector('.bm-note')", 10); time.sleep(0.5)
    check("logout: back to this browser's (empty) list", b.js("return document.querySelectorAll('.bm-list li').length") == 0)

    # ---------- 動圖 ----------
    import re
    html = get(B + "/memes?range=all")[2]
    tile = next((t for t in re.findall(r'<a class="meme".*?</a>', html, re.S) if "meme-gif" in t), "")
    check("gif: server sends the static site thumb, with the GIF badge", 'src="/api/th/' in tile and "wikimedia" not in tile, tile[:300])
    b.go(B + "/memes?range=all")
    try:
        b.wait("return document.querySelector('.meme img[data-live]')", 25, "live gif")
        st = b.js("const t=document.querySelector('.meme img[data-live]');return [t.src, t.naturalWidth>1, !!t.closest('.meme').querySelector('.meme-gif')]")
        check("gif: switches to the original (animated) near the viewport, badge kept", "upload.wikimedia.org" in st[0] and st[1] and st[2], st)
    except AssertionError as e:
        check("gif: switches to the original (animated) near the viewport, badge kept", False, str(e))
    b.shot(f"{OUT}/bd-memes-d.png")
    gid = sql("SELECT id FROM archive.meme_groups WHERE title = '測試梗圖'")
    st, _, body = get(B + "/api/app/memes/" + gid)
    sim = json.loads(body).get("similar", []) if st == 200 else []
    print("similar on the still meme page:", [x.get("title") for x in sim])
    # 靜態的不換
    time.sleep(1)
    check("gif: still images are left alone", b.js("return [...document.querySelectorAll('.meme')].filter(x=>!x.querySelector('.meme-gif')).every(x=>!x.querySelector('img[data-live]'))"))
finally:
    b.quit()

# ---------- 減少動態效果：不換 ----------
class Calm(Browser):
    def __init__(self, port, w, h):
        import subprocess as sp
        self.proc = sp.Popen(["geckodriver", "--port", str(port)], stdout=sp.DEVNULL, stderr=sp.DEVNULL)
        self.base = f"http://127.0.0.1:{port}"
        for _ in range(50):
            try: urllib.request.urlopen(self.base + "/status", timeout=1); break
            except Exception: time.sleep(0.2)
        r = self.req("POST", "/session", {"capabilities": {"alwaysMatch": {"browserName": "firefox", "moz:firefoxOptions": {"args": ["-headless"], "prefs": {"ui.prefersReducedMotion": 1, "intl.accept_languages": "zh-TW"}}}}})
        self.sid = r["sessionId"]; self.size(w, h)
        self.req("POST", f"/session/{self.sid}/timeouts", {"script": 20000, "pageLoad": 20000})
b = Calm(4481, 1280, 1000)
try:
    b.go(B + "/memes?range=all"); time.sleep(6)
    st = b.js("return [matchMedia('(prefers-reduced-motion: reduce)').matches, !!document.querySelector('.meme img[data-live]'), !!document.querySelector('.meme-gif')]")
    check("gif: prefers-reduced-motion keeps the static thumb", st == [True, False, True], st)
finally:
    b.quit()

# ---------- 手機、BBS ----------
b = Browser(4482, 400, 1500)
try:
    masonry(b, "m", 1)
    hdr = b.js("const h=document.querySelector('.header .wrap').getBoundingClientRect();const r=document.querySelector('.header-right').getBoundingClientRect();return [Math.round(r.right), Math.round(h.right), innerWidth, document.documentElement.scrollWidth, !!document.querySelector('.hdr-bm')]")
    check("mobile: header (with 收藏) still fits in 400px", hdr[0] <= hdr[2] and hdr[3] <= hdr[2] and hdr[4], hdr)
    b.js("document.querySelector('.lk-main').click()"); b.wait("return document.querySelector('dialog.lk-dlg')?.open")
    time.sleep(0.5)
    ov = b.js("const d=document.querySelector('dialog.lk-dlg').getBoundingClientRect();const a=document.querySelector('.lk-acts').getBoundingClientRect();return [Math.round(d.width), innerWidth, Math.round(a.right), Math.round(d.right)]")
    check("mobile: dialog and its button row fit", ov[0] <= ov[1] and ov[2] <= ov[3], ov)
    b.shot(f"{OUT}/bd-dialog-m.png")
    b.go(B + "/bookmarks"); time.sleep(1.5); b.shot(f"{OUT}/bd-bookmarks-m.png")
    check("mobile: bookmarks page fits", b.js("return document.documentElement.scrollWidth <= innerWidth"))
    b.go(B + "/"); b.js("document.cookie='bbs=1; path=/'"); 
    masonry(b, "bbs-m", 1)
finally:
    b.quit()
b = Browser(4483, 1280, 1300)
try:
    b.go(B + "/"); b.js("document.cookie='bbs=1; path=/'")
    masonry(b, "bbs-d", 3)
    b.go(B + "/"); time.sleep(1.5); b.shot(f"{OUT}/bd-home-bbs-d.png")
    # ---------- viewer：不顯示收藏按鈕，牆照樣是瀑布牆 ----------
    b.js("document.cookie='bbs=; path=/; max-age=0'")
    b.go(V + "/"); time.sleep(4)
    st = b.js("return [document.querySelectorAll('a[href*=\\'/a/\\']').length, document.querySelectorAll('.bm').length]")
    check("viewer: home renders, no bookmark buttons", st[0] > 0 and st[1] == 0, st)
    b.go(V + "/links?range=month"); time.sleep(4)
    st = b.js("return [document.querySelectorAll('.lk-card').length, !!document.querySelector('.lk-wall.masonry'), !!document.querySelector('.meme-more a')]")
    check("viewer: /links is a masonry wall with load more", st[0] == 30 and st[1] and st[2], st)
    b.js("document.querySelector('.meme-more a').click()"); time.sleep(2.5)
    check("viewer: load more works there", b.js("return document.querySelectorAll('.lk-card').length") > 30)
    b.js("document.querySelector('.lk-main').click()"); time.sleep(1)
    st = b.js("const d=document.querySelector('dialog.lk-dlg');return d?[d.open, d.querySelectorAll('.bm').length, !!d.querySelector('.lk-acts .meme-go')]:null")
    check("viewer: link dialog opens, no bookmark button", st == [True, 0, True], st)
    b.shot(f"{OUT}/bd-viewer-links-d.png")
finally:
    b.quit()
bad = [n for n, ok in res if not ok]
print(f"\n{len(res) - len(bad)}/{len(res)} passed"); print("FAILED:", bad) if bad else None
sys.exit(1 if bad else 0)
