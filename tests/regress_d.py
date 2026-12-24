# batch D 的回歸檢查：把這一批「有意改掉」的東西拿掉之後，既有頁面的 HTML 應該和改動前一樣。
# 先 SEEDS="seed.sql seed-links.sql seed-batch-a.sql seed-c.sql" OLD_WEB_IMG=<改動前的映像檔> sh up_d.sh
import re, sys
import os
T = os.path.dirname(os.path.abspath(__file__)) + "/"
src = open(T + "regress.py").read()
add = """
_norm0 = norm
def norm(html):
    html = _norm0(html)
    # 頁首多了「收藏」（不登入也能用）
    html = re.sub(r\x27<a rel="nofollow" class="btn icon-btn hdr-bm".*?</a>\x27, "", html, flags=re.S)
    # 卡片上的推文預覽是隨機挑的
    html = re.sub(r\x27<div class="top">.*?</div></div>\x27, "", html, flags=re.S)
    return html
"""
src = src.replace("rows = sql(", add + "rows = sql(", 1).replace("ID = \"pintt-viewer-test\"", "ID = \"pintt-d-test\"").replace("56301", "56425").replace("56302", "56426")
exec(compile(src, "regress.py", "exec"))
