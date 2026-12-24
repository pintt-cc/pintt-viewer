# batch A 的回歸檢查：把這一批「有意加上去」的東西拿掉之後，既有頁面的 HTML 應該和改動前一樣。
import re, sys, urllib.request
sys.argv = [sys.argv[0]]
src = open("regress.py").read()
# 沿用 regress.py 的取頁與正規化，再多拿掉這一批加的東西
add = '''
_norm0 = norm
def norm(html):
    html = _norm0(html)
    html = re.sub(r'<link rel="alternate" type="application/rss\\+xml"[^>]*/>', "", html)
    html = re.sub(r'<a href="/fastest">最快爆文</a>', "", html)
    html = re.sub(r'<a href="[^"]*rss\\.xml">RSS</a>', "", html)
    html = re.sub(r'<section class="panel ranks">.*?</section>', "", html, flags=re.S)
    html = re.sub(r'<a href="/b/[A-Za-z0-9_-]+/stats">數據</a>', "", html)
    html = re.sub(r'<meta property="og:image" content="[^"]*"[^>]*/>', "", html)
    html = re.sub(r'<meta name="twitter:card" content="[^"]*"[^>]*/>', "", html)
    return html
'''
src = src.replace("rows = sql(", add + "rows = sql(", 1)
exec(compile(src, "regress.py", "exec"))
