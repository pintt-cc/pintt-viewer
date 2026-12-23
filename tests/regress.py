# 網站回歸測試：同一份資料，改動前後的網站送出的網頁應該一樣（拆出共用畫面不能改變網站的輸出）。
# 用法：先 OLD_WEB_IMG=<舊映像檔> sh up.sh，再 python3 -I regress.py
import re, subprocess, sys, urllib.request
ID = "pintt-viewer-test"
def sql(q):
    return subprocess.run(["docker", "exec", "-i", f"{ID}-db", "psql", "-U", "pintt_owner", "-d", "pintt", "-h", "127.0.0.1", "-qtAc", q], capture_output=True, text=True, check=True).stdout.strip()
def get(port, path, cookie=""):
    rq = urllib.request.Request(f"http://127.0.0.1:{port}{path}", headers={"Cookie": cookie} if cookie else {})
    try:
        with urllib.request.urlopen(rq, timeout=20) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
def norm(html):
    # 每次建置都不同的東西：程式檔名的雜湊、建置編號；資料裡的「現在時間」
    html = re.sub(r"/_next/static/[^\"']+", "/_next/static/X", html)
    html = re.sub(r'"buildId":"[^"]+"', '"buildId":"X"', html)
    # 程式被切成幾個檔是建置工具決定的，和內容無關
    html = re.sub(r'<script src="/_next/static/X"[^>]*></script>', "", html)
    html = re.sub(r'<link rel="preload" href="/_next/static/X"[^>]*/?>', "", html)
    html = re.sub(r'"last_fetched_at":"[^"]+"', '"last_fetched_at":"X"', html)
    return html
rows = sql("select b.name || '/' || a.ptt_id from archive.articles a join archive.boards b on b.id=a.board_id order by a.id limit 4").split("\n")
long_one = sql("select b.name || '/' || a.ptt_id from archive.articles a join archive.boards b on b.id=a.board_id where a.index_title like '%台積電%'")
paths = [f"/a/{r}" for r in rows + [long_one]] + ["/a/Gossiping/M.1700000000.A.FFF", "/", "/b/C_Chat", "/b/C_Chat/all", "/boards", "/memes", "/topics", "/d/2020-01-01", "/search?q=" + urllib.request.quote("台積電")]
bad = 0
for path in paths:
    for cookie in ("", "bbs=1"):
        (s1, h1), (s2, h2) = get(56301, path, cookie), get(56302, path, cookie)
        same = s1 == s2 and norm(h1) == norm(h2)
        print(("ok   " if same else "FAIL ") + f"{path} {cookie or '一般'}  [{s1}/{s2}, {len(h1)}/{len(h2)} 字]")
        if not same:
            bad += 1
            a, b = norm(h1), norm(h2)
            i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
            print("   舊：" + a[max(0, i - 80):i + 120].replace("\n", " "))
            print("   新：" + b[max(0, i - 80):i + 120].replace("\n", " "))
print("\n不同的頁面：", bad)
sys.exit(1 if bad else 0)
