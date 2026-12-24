# batch C 的回歸檢查：把這一批「有意改掉」的東西拿掉之後，既有頁面的 HTML 應該和改動前一樣。
import re, sys
sys.argv = [sys.argv[0]]
src = open("regress.py").read()
add = """
_norm0 = norm
def norm(html):
    html = _norm0(html)
    # 頂端欄：轉貼 → 排行
    html = re.sub(r\x27<a (class="(?:on)?" )?href="/(links|fastest)">(轉貼|排行)</a>\x27, "", html)
    html = re.sub(r\x27<a (class="chip" )?href="/fastest">(最快爆文|爆文排行)</a>\x27, "", html)
    # 梗圖頁網址：流水號 → 代號
    html = re.sub(r\x27/meme/[a-z0-9]+\x27, "/meme/X", html)
    # 卡片上的推文預覽是隨機挑的
    html = re.sub(r\x27<div class="top">.*?</div></div>\x27, "", html, flags=re.S)
    return html
"""
src = src.replace("rows = sql(", add + "rows = sql(", 1).replace("ID = \"pintt-viewer-test\"", "ID = \"pintt-c-test\"").replace("56301", "56321").replace("56302", "56322")
exec(compile(src, "regress.py", "exec"))
