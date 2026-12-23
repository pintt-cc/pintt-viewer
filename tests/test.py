# pintt-viewer 端到端測試（隔離環境，假資料）。用法：python3 -I test.py
import json, os, subprocess, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from wd import Browser

BASE = "http://127.0.0.1:56300"
ID = "pintt-viewer-test"
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
fails = []
def ok(name, cond, extra=""):
    print(("ok   " if cond else "FAIL ") + name + (f"  [{extra}]" if extra != "" else ""), flush=True)
    if not cond: fails.append(name)
def sql(q):
    return subprocess.run(["docker", "exec", "-i", f"{ID}-db", "psql", "-U", "pintt_owner", "-d", "pintt", "-h", "127.0.0.1", "-qtAc", q], capture_output=True, text=True, check=True).stdout.strip()
def http(path):
    rq = urllib.request.Request(BASE + path)
    try:
        with urllib.request.urlopen(rq, timeout=10) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()

VIS = "[...document.querySelectorAll('.pv-screen')].filter(e=>!e.hidden && e.offsetParent!==null && !e.classList.contains('pv-blank'))"
MASTER = f"{VIS}.find(e=>e.classList.contains('pv-master'))"
DETAIL = f"{VIS}.find(e=>e.classList.contains('pv-detail'))"
META = """const done=arguments[arguments.length-1];const r=indexedDB.open('pintt-viewer');r.onsuccess=()=>{const g=r.result.transaction('meta').objectStore('meta').getAll();g.onsuccess=()=>done(g.result.map(m=>({key:m.key,peek:m.peek,seen:m.seen,pos:m.pos})));};r.onerror=()=>done(null);"""

# ---------- 入口與標頭 ----------
st, h, body = http("/")
ok("首頁 200、是 App 外殼", st == 200 and b'id="root"' in body)
ok("不給搜尋引擎收錄", h.get("X-Robots-Tag") == "noindex, follow", h.get("X-Robots-Tag"))
ok("CSP 允許 WebAssembly 與 service worker", "'wasm-unsafe-eval'" in h.get("Content-Security-Policy", "") and "worker-src 'self'" in h.get("Content-Security-Policy", ""))
st, h, body = http("/a/Gossiping/M.1798000101.A.008")
ok("任何 App 網址都回外殼", st == 200 and b'id="root"' in body)
st, h, body = http("/assets/nope.js")
ok("不存在的程式檔回 404", st == 404, st)
st, h, body = http("/api/m/me")
ok("會員 API 一律 401", st == 401 and json.loads(body)["error"] == "unauthorized", st)
st, h, body = http("/sw.js")
ok("service worker 每次確認新版", st == 200 and h.get("Cache-Control") == "no-cache", h.get("Cache-Control"))
st, h, body = http("/api/viewer/boards")
ok("看板清單", st == 200 and len(json.loads(body)["boards"]) == 3, body[:80])
long_pid = sql("select a.ptt_id from archive.articles a where a.index_title like '%台積電%'")
st, h, body = http(f"/api/viewer/a/Gossiping/{long_pid}?peek=1")
d = json.loads(body)
ok("文章 API 有內容、沒有網站版面資料", st == 200 and len(d["pushes"]) == 3000 and "site" not in d and "ticker" not in d, st)
ok("文章 API 不快取", "no-store" in h.get("Cache-Control", ""), h.get("Cache-Control"))
ok("推文 ID 已遮蔽", all("user" not in (p.get("user") or "") or "*" in (p.get("user") or "") for p in d["pushes"][:5]), d["pushes"][0].get("user"))
ok("peek 不算瀏覽", sql("select count(*) from ops.pageviews") == "0")
http(f"/api/viewer/a/Gossiping/{long_pid}")
ok("一般請求算一次瀏覽", sql("select count(*) from ops.pageviews") == "1")
sql("delete from ops.pageviews")

# ---------- 手機寬度 ----------
b = Browser(4461, 500, 900)
try:
    b.go(BASE + "/")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length >= 20", what="列表")
    ok("手機：列表沒有橫向溢出", b.js("return document.documentElement.scrollWidth <= innerWidth && " + VIS + "[0].scrollWidth <= " + VIS + "[0].clientWidth + 1"))
    ok("手機：只有一個畫面", b.js(f"return {VIS}.length") == 1)
    b.wait("return document.querySelectorAll('.pv-saved').length >= 6", 15, "預先載入 6 篇")
    metas = b.ajs(META)
    ok("預先載入的標成「還沒看」", len(metas) >= 6 and all(m["peek"] and not m["seen"] for m in metas), len(metas))
    time.sleep(0.5)
    ok("預先載入不算瀏覽", sql("select count(*) from ops.pageviews") == "0", sql("select count(*) from ops.pageviews"))
    b.shot(OUT + "/m-list.png")

    ms0 = b.ajs("""const done=arguments[arguments.length-1];const a=document.querySelector('.pv-list a.pv-row');const t=performance.now();a.click();
      const f=()=>{const h=document.querySelector('.pv-screen:not([hidden]) .art-head h1');if(h)requestAnimationFrame(()=>done(performance.now()-t));else requestAnimationFrame(f)};f();""")
    ok("已先拿的文章：點下去到畫出來", ms0 < 300, f"{ms0:.0f} ms")
    b.js("history.back()")
    b.wait(f"return {VIS}.length===1 && {VIS}[0].dataset.kind==='list'", what="回列表")
    time.sleep(1)
    sql("delete from ops.pageviews")

    # 捲到底接下一頁
    b.js(f"const s={VIS}[0]; s.scrollTop = s.scrollHeight")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length >= 40", what="第二頁")
    n_rows = b.js("return document.querySelectorAll('.pv-list a.pv-row').length")
    # 捲到第 30 列，點進去
    b.js(f"document.querySelectorAll('.pv-list a.pv-row')[29].scrollIntoView({{block:'center'}})")
    time.sleep(0.5)
    y0 = b.js(f"return {VIS}[0].scrollTop")
    n_rows = b.js("return document.querySelectorAll('.pv-list a.pv-row').length")
    title = b.js("return document.querySelectorAll('.pv-list a.pv-row')[29].querySelector('.pv-row-title').textContent")
    homes0 = b.js("return performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/app/home')).length")
    ms = b.ajs("""const done=arguments[arguments.length-1];const a=document.querySelectorAll('.pv-list a.pv-row')[29];
      a.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      setTimeout(()=>{const t=performance.now();a.click();const f=()=>{const h=document.querySelector('.pv-screen:not([hidden]) .art-head h1');if(h)done(performance.now()-t);else requestAnimationFrame(f)};f();},250);""")
    ok("沒先拿過的文章：手指碰到才拿，點下去到出現", ms < 400, f"{ms:.0f} ms")
    ok("文章標題正確", b.js("return document.querySelector('.pv-screen:not([hidden]) .art-head h1').textContent") == title)
    ok("文章有推文時間分佈", b.js("return !!document.querySelector('.pv-screen:not([hidden]) .hist')"))
    ok("文章有推文彈幕按鈕", b.js("return !!document.querySelector('.pv-screen:not([hidden]) .art-actions button, .pv-screen:not([hidden]) .art-actions a')"))
    ok("手機：側欄內容排在文章下面", b.js("const s=document.querySelector('.pv-screen:not([hidden])'); const m=s.querySelector('main.main'), a=s.querySelector('aside.aside-art'); return !!a && a.getBoundingClientRect().top >= m.getBoundingClientRect().bottom - 1"))
    ok("看文章時分頁列收起", b.js("return getComputedStyle(document.querySelector('.pv-tabs')).display") == "none")
    ok("手機：文章沒有橫向溢出", b.js(f"return {VIS}[0].scrollWidth <= {VIS}[0].clientWidth + 1"))
    time.sleep(1)
    ok("打開後算一次瀏覽", sql("select count(*) from ops.pageviews") == "1", sql("select count(*) from ops.pageviews"))
    b.shot(OUT + "/m-article.png")
    b.js("history.back()")
    b.wait(f"return {VIS}.length===1 && {VIS}[0].dataset.kind==='list'", what="回列表")
    y1 = b.js(f"return {VIS}[0].scrollTop")
    ok("返回：位置不變", abs(y1 - y0) <= 2, f"{y0} → {y1}")
    ok("返回：列表沒有重畫", b.js("return document.querySelectorAll('.pv-list a.pv-row').length") == n_rows)
    ok("返回：沒有重新向伺服器要列表", b.js("return performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/app/home')).length") == homes0)
    ok("看過的列變淡", b.js("return document.querySelectorAll('.pv-list a.pv-row')[29].classList.contains('seen')"))

    # 長推文
    b.go(BASE + f"/a/Gossiping/{long_pid}")
    b.wait("return document.querySelectorAll('.prow').length > 0", what="推文")
    time.sleep(0.5)
    rows0 = b.js("return document.querySelectorAll('.prow').length")
    ok("3000 則推文只畫一部分", 0 < rows0 < 400, rows0)
    h0 = b.js(f"return {VIS}[0].scrollHeight")
    b.js(f"const s={VIS}[0]; s.scrollTop = s.scrollHeight")
    b.wait("return [...document.querySelectorAll('.prow .fl')].some(e=>e.textContent==='3000F')", what="最後一樓")
    rows1 = b.js("return document.querySelectorAll('.prow').length")
    ok("捲到底：畫出最後一樓，總數仍然有限", rows1 < 400, rows1)
    b.js(f"const s={VIS}[0]; s.scrollTop = s.scrollHeight*0.5")
    time.sleep(0.6)
    mid = b.js("return [...document.querySelectorAll('.prow .fl')].map(e=>parseInt(e.textContent))")
    ok("捲到中間：畫的是中間的樓層", len(mid) < 400 and 1000 < sorted(mid)[len(mid)//2] < 2200, sorted(mid)[len(mid)//2] if mid else "")
    h1 = b.js(f"return {VIS}[0].scrollHeight")
    ok("捲軸長度大致穩定", abs(h1 - h0) / h0 < 0.35, f"{h0} → {h1}")
    b.shot(OUT + "/m-pushes.png")
    # 篩選
    b.js("[...document.querySelectorAll('.pushes-panel .seg a')].find(a=>a.textContent==='噓').click()")
    time.sleep(0.4)
    ok("篩選噓文", b.js("return [...document.querySelectorAll('.prow .ptag')].every(e=>e.textContent==='噓') && document.querySelectorAll('.prow').length>0"))
    b.js("[...document.querySelectorAll('.pushes-panel .seg a')].find(a=>a.textContent==='全部').click()")

    # 記住讀到哪
    b.js(f"{VIS}[0].scrollTop = 3000")
    time.sleep(1.0)
    b.go(BASE + "/")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length >= 20", what="列表")
    b.js(f"[...document.querySelectorAll('.pv-list a.pv-row')].find(a=>a.getAttribute('href').endsWith('{long_pid}')).click()")
    b.wait("return !!document.querySelector('.pv-screen:not([hidden]) .art-head h1')", what="文章")
    time.sleep(0.3)
    y = b.js(f"return {VIS}[0].scrollTop")
    ok("回到上次讀到的地方", abs(y - 3000) < 50, y)
    ok("有提示可以從頭看", b.js("return !!document.querySelector('.pv-toast')"))

    # 鍵盤換篇、Esc 返回
    b.js(f"{VIS}[0].scrollTop = 0")
    p0 = b.js("return location.pathname")
    nxt = b.js("const a=document.querySelector('.pv-screen:not([hidden]) .art-nav a[rel=next], .pv-screen:not([hidden]) .art-nav a[rel=prev]'); return a ? [a.getAttribute('href'), a.rel] : null")
    ok("有上一篇或下一篇", bool(nxt), nxt)
    if nxt:
        b.js("document.body.focus()")
        b.keys("" if nxt[1] == "next" else "")
        b.wait(f"return location.pathname === '{nxt[0]}'", what="鍵盤換篇")
        ok("鍵盤 ← → 換篇", True)
        b.keys("")
        b.wait(f"return location.pathname === '{p0}'", what="Esc 返回")
        ok("Esc 返回", True)

    # 搜尋（裝置上的）
    b.go(BASE + "/search")
    b.wait("return !!document.querySelector('.pv-input')")
    b.js("document.querySelector('.pv-input').focus()")
    b.keys("颱風假")
    b.wait("return !!document.querySelector('.pv-row-push mark')", what="離線搜尋結果")
    ok("離線搜尋：找到很後面的推文", b.js("return document.querySelector('.pv-row-push mark').textContent") == "颱風假")
    info = b.js("return document.querySelector('.pv-h .muted').textContent")
    ok("離線搜尋：顯示搜了幾篇與時間", "毫秒" in info, info)
    b.js("const i=document.querySelector('.pv-input'); i.select()")
    b.keys("ｉｐｈｏｎｅ")
    b.wait("return [...document.querySelectorAll('.pv-row-push mark')].some(m=>m.textContent==='ＩＰｈｏｎｅ')", what="全形大小寫")
    ok("離線搜尋：全形、大小寫都找得到，顯示原文", True)
    b.js("const i=document.querySelector('.pv-input'); i.select()")
    b.keys("台積電")
    try:
        b.wait("return document.querySelectorAll('section[aria-label=\"PinTT 全站\"] a.pv-row').length > 0", 8, "全站搜尋")
        ok("全站搜尋有結果", True)
    except AssertionError:
        ok("全站搜尋有結果", False, b.js("return document.querySelector('section[aria-label=\"PinTT 全站\"]')?.textContent.slice(0,80)"))
    ok("網址帶著關鍵字", "q=" in b.js("return location.search"))
    b.shot(OUT + "/m-search.png")

    # 已保存
    b.go(BASE + "/saved")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length > 0", what="已保存")
    saved = b.js("return document.querySelectorAll('.pv-list a.pv-row').length")
    ok("已保存清單", saved >= 7, saved)

    # 下架：伺服器說不存在 → 裝置上那一份也刪掉
    sql(f"update archive.articles set public_hidden = true where ptt_id = '{long_pid}'")
    # 一分鐘內剛拿過的不會再問伺服器：把裝置上的紀錄改成兩分鐘前拿的
    b.ajs("""const done=arguments[arguments.length-1];const r=indexedDB.open('pintt-viewer');r.onsuccess=()=>{const tx=r.result.transaction('meta','readwrite');const s=tx.objectStore('meta');const g=s.getAll();g.onsuccess=()=>{g.result.forEach(m=>{m.at-=120000;s.put(m)})};tx.oncomplete=()=>done(1)};""")
    b.go(BASE + f"/a/Gossiping/{long_pid}")
    b.wait("return !!document.querySelector('.pv-screen:not([hidden]) .pv-msg')", what="下架訊息")
    ok("下架的文章不再顯示", b.js("return !document.querySelector('.pv-screen:not([hidden]) .art-head')"))
    metas = b.ajs(META)
    ok("下架的文章從裝置刪除", all(m["key"] != f"Gossiping/{long_pid}" for m in metas))
    b.go(BASE + "/search?q=" + urllib.request.quote("颱風假"))
    b.wait("return !!document.querySelector('.pv-h .muted')", what="搜尋")
    time.sleep(0.5)
    ok("下架的文章搜不到", b.js("return document.querySelectorAll('section[aria-label=\"裝置上的文章\"] a.pv-row').length") == 0)
    sql(f"update archive.articles set public_hidden = false where ptt_id = '{long_pid}'")

    # 離線：伺服器連不上時，外殼、列表、存過的文章都還能用
    b.go(BASE + "/")
    b.wait("return document.querySelectorAll('.pv-saved').length >= 6", 15)
    b.wait("return navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(()=>true)", 10)
    time.sleep(1.5)
    saved_href = b.js("return document.querySelector('.pv-list a.pv-row .pv-saved').closest('a').getAttribute('href')")
    unsaved_href = b.js("return [...document.querySelectorAll('.pv-list a.pv-row')].find(a=>!a.querySelector('.pv-saved')).getAttribute('href')")
    subprocess.run(["docker", "stop", "-t", "1", f"{ID}-edge"], capture_output=True, check=True)
    try:
        # 列表 API 允許瀏覽器快取 60 秒：等它過期，才會真的去連（然後失敗）
        time.sleep(62)
        b.go(BASE + "/")
        b.wait("return document.querySelectorAll('.pv-list a.pv-row').length >= 20", what="離線列表")
        ok("離線：App 開得起來、列表還在", True)
        b.wait("return !!document.querySelector('.pv-note')", what="離線提示")
        ok("離線：有提示", "上次的列表" in b.js("return document.querySelector('.pv-note').textContent"), b.js("return document.querySelector('.pv-note').textContent"))
        b.go(BASE + saved_href)
        b.wait("return !!document.querySelector('.pv-screen:not([hidden]) .art-head h1')", what="離線文章")
        ok("離線：存過的文章看得到", True)
        ok("離線：說明顯示的是裝置上的版本", "裝置上的版本" in (b.js("return document.querySelector('.pv-screen:not([hidden]) .pv-note')?.textContent") or ""))
        b.go(BASE + unsaved_href)
        b.wait("return !!document.querySelector('.pv-screen:not([hidden]) .pv-msg')", what="沒存過")
        ok("離線：沒存過的文章有說明", "沒有存在這台裝置" in b.js("return document.querySelector('.pv-screen:not([hidden]) .pv-msg').textContent"))
        b.shot(OUT + "/m-offline.png")
    finally:
        subprocess.run(["docker", "start", f"{ID}-edge"], capture_output=True, check=True)
        time.sleep(2)

    # 清除
    b.go(BASE + "/saved")
    b.wait("return [...document.querySelectorAll('button')].some(x=>x.textContent==='全部清除')")
    b.js("[...document.querySelectorAll('button')].find(x=>x.textContent==='全部清除').click()")
    b.js("[...document.querySelectorAll('button')].find(x=>x.textContent==='刪除').click()")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length === 0", what="清空")
    ok("全部清除", len(b.ajs(META)) == 0)

    # App 沒有的頁面
    b.go(BASE + "/login")
    b.wait("return !!document.querySelector('.pv-msg')")
    ok("App 沒有的頁面：連到一般網頁版", b.js("return [...document.querySelectorAll('.pv-msg a')].some(a=>a.href==='https://pintt.cc/login')"))

    # 網站的頁面原樣拿來用：全部文章、所有看板、梗圖牆
    FULL = "document.querySelector('.pv-screen.pv-full:not([hidden])')"
    b.go(BASE + "/b/C_Chat/all")
    b.wait(f"return !!{FULL} && !!{FULL}.querySelector('h1')", what="全部文章")
    ok("全部文章：是網站的頁面", "全部文章" in b.js(f"return {FULL}.querySelector('h1').textContent") or "希洽板" in b.js(f"return {FULL}.querySelector('h1').textContent"), b.js(f"return {FULL}.querySelector('h1').textContent"))
    ok("全部文章：有跑馬燈", b.js(f"return !!{FULL}.querySelector('.ticker a')"))
    ok("全部文章：有看板列", b.js(f"return {FULL}.querySelectorAll('.pv-sitebar .nav a').length") >= 5)
    ok("全部文章：有文章列", b.js(f"return {FULL}.querySelectorAll('a[href^=\"/a/C_Chat/\"]').length") >= 10)
    ok("手機：全部文章沒有橫向溢出", b.js(f"return {FULL}.scrollWidth <= {FULL}.clientWidth + 1"))
    b.shot(OUT + "/m-all.png")
    b.js(f"{FULL}.scrollTop = 600")
    time.sleep(0.5)
    b.js(f"{FULL}.querySelectorAll('a[href^=\"/a/C_Chat/\"]')[5].click()")
    b.wait("return !!document.querySelector('.pv-screen:not([hidden]) .art-head h1')", what="從全部文章開文章")
    b.js("history.back()")
    b.wait(f"return !!{FULL}", what="回全部文章")
    ok("從網站頁面開文章再返回：位置不變", abs(b.js(f"return {FULL}.scrollTop") - 600) <= 2, b.js(f"return {FULL}.scrollTop"))
    b.go(BASE + "/b/C_Chat/all?page=2")
    b.wait(f"return !!{FULL} && !!{FULL}.querySelector('h1')", what="第二頁")
    ok("全部文章第 2 頁", b.js(f"return {FULL}.querySelectorAll('a[href^=\"/a/C_Chat/\"]').length") >= 1)
    b.go(BASE + "/boards")
    b.wait(f"return !!{FULL} && !!{FULL}.querySelector('h1')", what="所有看板")
    ok("所有看板：列出看板", b.js(f"return {FULL}.querySelectorAll('a[href^=\"/b/\"]').length") >= 3)
    b.shot(OUT + "/m-boards.png")
    b.go(BASE + "/memes")
    b.wait(f"return !!{FULL} && !!{FULL}.querySelector('h1')", what="梗圖牆")
    ok("梗圖牆開得起來", "梗圖" in b.js(f"return {FULL}.querySelector('h1').textContent"), b.js(f"return {FULL}.querySelector('h1').textContent"))
    b.go(BASE + "/d/2020-01-01")
    b.wait(f"return !!{FULL} && !!{FULL}.querySelector('.center-box, h1')", what="沒有文章的日期")
    ok("沒有內容的頁面顯示網站的「找不到」畫面", b.js(f"return !!{FULL}.querySelector('.center-box')"))
    ok("分頁列有梗圖", b.js("return [...document.querySelectorAll('.pv-tabs a')].some(a=>a.textContent==='梗圖')"))
    errs = b.js("return window.__errs || []")
finally:
    b.quit()

# ---------- 電腦寬度 ----------
b = Browser(4462, 1280, 900)
try:
    b.go(BASE + "/b/C_Chat")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row').length >= 20", what="看板列表")
    ok("電腦：看板標題", "希洽板" in b.js("return document.querySelector('.pv-bar h1').textContent"), b.js("return document.querySelector('.pv-bar h1').textContent"))
    ok("電腦：右邊是提示", b.js("return getComputedStyle(document.querySelector('.pv-blank')).display") != "none")
    b.js("document.querySelectorAll('.pv-list a.pv-row')[2].click()")
    b.wait(f"return !!({DETAIL}) && !!({DETAIL}).querySelector('.art-head h1')", what="右欄文章")
    ok("電腦：列表與文章並排", b.js(f"return !!({MASTER}) && ({MASTER}).getBoundingClientRect().right <= ({DETAIL}).getBoundingClientRect().left + 1"))
    ok("電腦：正在看的那一列有標示", b.js("return document.querySelectorAll('.pv-list a.pv-row')[2].classList.contains('cur')"))
    b.js("document.querySelectorAll('.pv-list a.pv-row')[4].click()")
    b.wait("return document.querySelectorAll('.pv-list a.pv-row')[4].classList.contains('cur')", what="換一篇")
    b.wait(f"return !!({DETAIL}) && !!({DETAIL}).querySelector('.art-head h1')", what="右欄換文章")
    ok("電腦：列表留在原地，換右邊文章", b.js(f"return ({DETAIL}).querySelector('.art-head h1').textContent") == b.js("return document.querySelectorAll('.pv-list a.pv-row')[4].querySelector('.pv-row-title').textContent"))
    ok("電腦：左欄和手機版一樣寬", b.js(f"return Math.round(({MASTER}).getBoundingClientRect().width)") == 420, b.js(f"return Math.round(({MASTER}).getBoundingClientRect().width)"))
    b.shot(OUT + "/d-two-pane.png")
    # 夠寬時三欄：列表、文章、側邊區域
    b.size(1600, 900)
    time.sleep(0.5)
    ok("寬螢幕：側邊區域在文章右邊", b.js(f"const d={DETAIL}; const m=d.querySelector('main.main'), a=d.querySelector('aside.aside-art'); return a.getBoundingClientRect().left >= m.getBoundingClientRect().right - 1 && Math.abs(a.getBoundingClientRect().top - m.getBoundingClientRect().top) < 5"))
    ok("寬螢幕：側邊區域有推噓統計與相關文章", b.js(f"const a=({DETAIL}).querySelector('aside.aside-art'); return !!a.querySelector('.stats') && !!a.querySelector('.rising')"))
    b.shot(OUT + "/d-three-pane.png")
    b.size(1280, 900)
    time.sleep(0.3)
    ok("中等寬度：側邊區域排到文章下面", b.js(f"const d={DETAIL}; const m=d.querySelector('main.main'), a=d.querySelector('aside.aside-art'); return a.getBoundingClientRect().top >= m.getBoundingClientRect().bottom - 1"))
    # 下拉選單換排序
    b.js("document.querySelectorAll('.pv-bar .dd-btn')[0].click()")
    b.js("[...document.querySelectorAll('.pv-bar .dd-menu a')].find(a=>a.textContent.includes('最新')).click()")
    b.wait("return location.search.includes('sort=new')", what="排序")
    b.wait("return document.querySelectorAll('.pv-screen:not([hidden]) .pv-list a.pv-row').length >= 20", what="新排序列表")
    ok("電腦：下拉選單換排序", True)
    # 直接開文章網址：左欄補上熱門列表
    b.go(BASE + "/a/Baseball/" + sql("select a.ptt_id from archive.articles a join archive.boards b on b.id=a.board_id where b.name='Baseball' order by a.id limit 1"))
    b.wait(f"return !!({DETAIL}) && !!({DETAIL}).querySelector('.art-head h1')", what="直接開文章")
    b.wait(f"return !!({MASTER}) && ({MASTER}).querySelectorAll('a.pv-row').length >= 20", what="左欄熱門")
    ok("電腦：直接開文章，左欄有熱門列表", True)
    # 網站的頁面在電腦上佔滿兩欄，樣子和網站一樣（主欄＋側欄）
    b.go(BASE + "/b/C_Chat/all")
    b.wait("return !!document.querySelector('.pv-screen.pv-full:not([hidden]) h1')", what="電腦全部文章")
    ok("電腦：網站頁面佔滿、沒有左欄", b.js(f"return !({MASTER}) && document.querySelector('.pv-screen.pv-full:not([hidden])').getBoundingClientRect().width > 1000"))
    ok("電腦：網站頁面有側欄", b.js("const f=document.querySelector('.pv-screen.pv-full:not([hidden])'); const m=f.querySelector('main.main'), a=f.querySelector('aside.aside'); return !!a && a.getBoundingClientRect().left >= m.getBoundingClientRect().right - 1"))
    b.shot(OUT + "/d-all.png")
    b.js("document.querySelector('.pv-screen.pv-full:not([hidden]) a[href^=\"/a/C_Chat/\"]').click()")
    b.wait(f"return !!({DETAIL}) && !!({DETAIL}).querySelector('.art-head h1') && !!({MASTER})", what="從網站頁面開文章")
    ok("電腦：從網站頁面點文章，回到三欄", True)
    # 深色
    b.js("document.querySelector('.pv-tabs button').click()")
    ok("切換風格（一般／BBS）", b.js("return document.querySelector('.app').classList.contains('bbs')") != b.js("return matchMedia('(prefers-color-scheme: dark)').matches"))
    b.shot(OUT + "/d-dark.png")
finally:
    b.quit()

print("\n失敗：" + ("、".join(fails) if fails else "無"))
sys.exit(1 if fails else 0)
