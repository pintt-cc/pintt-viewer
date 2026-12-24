import time, json
from wd import Browser
B="http://127.0.0.1:56322"
res=[]
def check(name, cond, info=""):
    res.append((name,bool(cond))); print(("PASS " if cond else "FAIL ")+name, "" if cond else info)
RECTS="return [...document.querySelectorAll(\".lk-card\")].map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})"
OVER="return [document.documentElement.scrollWidth, innerWidth]"
for name,w,h in [("d",1280,1300),("t",800,1300),("m",400,1500)]:
    b=Browser(4470,w,h)
    try:
        b.go(B+"/links?range=month"); time.sleep(2)
        r=b.js(RECTS); ov=b.js(OVER); print(name, ov, r[:6])
        check(f"links {name}: no horizontal overflow", ov[0]<=ov[1], ov)
        # 橫的先排：依名次，top 不遞減；同一排 left 遞增
        order_ok=all((r[i][1]>r[i-1][1]) or (r[i][1]==r[i-1][1] and r[i][0]>r[i-1][0]) for i in range(1,len(r)))
        check(f"links {name}: row-first order", order_ok and len(r)>=4, r)
        if name=="d": check("links d: rank 2 is beside rank 1", r[1][1]==r[0][1] and r[1][0]>r[0][0], r[:2])
        b.shot(f"out/bc-links-{name}.png")
        if name in ("d","m"):
            url0=b.js("return location.href")
            b.js("document.querySelector(\".lk-main\").click()"); time.sleep(0.8)
            st=b.js("const d=document.querySelector(\"dialog.lk-dlg\");return d?[d.open,!!d.querySelector(\"a.lk-out[target=_blank]\"),d.querySelector(\"a.lk-out\").getAttribute(\"rel\"),d.querySelector(\".meme-go\").getAttribute(\"href\"),location.href,d.querySelectorAll(\".lk-arts li\").length]:null")
            print(st)
            check(f"dialog {name}: opens instead of leaving", st and st[0] and st[4]==url0, st)
            check(f"dialog {name}: has outbound button + link page", st and st[1] and "nofollow" in st[2] and st[3].startswith("/link/"), st)
            ov=b.js("const d=document.querySelector(\"dialog.lk-dlg\").getBoundingClientRect();return [Math.round(d.width), innerWidth, document.documentElement.scrollWidth]")
            check(f"dialog {name}: fits", ov[0]<=ov[1], ov)
            b.shot(f"out/bc-dialog-{name}.png")
            b.keys(""); time.sleep(0.5)
            check(f"dialog {name}: Escape closes", b.js("return !document.querySelector(\"dialog.lk-dlg\")"))
            # 再開一次，點 ✕
            b.js("document.querySelectorAll(\".lk-main\")[1].click()"); time.sleep(0.5)
            b.js("document.querySelector(\"dialog.lk-dlg .meme-close\").click()"); time.sleep(0.4)
            check(f"dialog {name}: ✕ closes", b.js("return !document.querySelector(\"dialog.lk-dlg\")"))
            if name=="d":
                # 視窗開著按上一頁：離開這一頁（和梗圖視窗一樣），回來後沒有殘留的視窗
                b.go(B+"/fastest"); time.sleep(1); b.go(B+"/links?range=month"); time.sleep(1)
                b.js("document.querySelector(\".lk-main\").click()"); time.sleep(0.5)
                b.js("history.back()"); time.sleep(1.5)
                back=b.js("return [location.pathname, !!document.querySelector(\"dialog[open]\")]"); print("back", back)
                check("dialog d: back button leaves to previous page, no stuck dialog", back[0]=="/fastest" and not back[1], back)
                # 視窗裡點「連結頁」
                b.go(B+"/links?range=month"); time.sleep(1)
                b.js("document.querySelector(\".lk-main\").click()"); time.sleep(0.5)
                b.js("document.querySelector(\"dialog.lk-dlg .meme-go\").click()"); time.sleep(1.5)
                lp=b.js("return [location.pathname, !!document.querySelector(\"dialog[open]\"), document.querySelector(\"h1\")?.textContent]"); print(lp)
                check("dialog d: link page opens", lp[0].startswith("/link/") and not lp[1], lp)
        b.go(B+"/link/6stt4js6"); time.sleep(1.5); ov=b.js(OVER)
        check(f"link page {name}: no overflow", ov[0]<=ov[1], ov); b.shot(f"out/bc-linkpage-{name}.png")
        b.go(B+"/fastest?range=month"); time.sleep(2); ov=b.js(OVER)
        check(f"ranking {name}: no overflow", ov[0]<=ov[1], ov)
        g=b.js("return [...document.querySelectorAll(\".hr-row\")].slice(0,4).map(r=>{const s=r.querySelector(\".hr-side\").getBoundingClientRect(),c=r.querySelector(\".card\").getBoundingClientRect();return [Math.round(s.left),Math.round(s.top),Math.round(s.width),Math.round(s.height),Math.round(c.left),Math.round(c.top),Math.round(c.width)]})"); print(name,g)
        check(f"ranking {name}: side label on one line", all(x[3]<=46 for x in g), g)
        if name=="m": check("ranking m: label is a strip above the card", all(x[5]>x[1]+x[3]-2 and x[4]<=x[0]+4 for x in g), g)
        else: check(f"ranking {name}: label left of card, cards aligned", all(x[4]>x[0]+x[2]-1 for x in g) and len({x[4] for x in g})==1, g)
        b.shot(f"out/bc-rank-{name}.png")
        if name=="d":
            b.go(B+"/fastest?range=month&sort=hot"); time.sleep(1.5); b.shot("out/bc-rank-hot-d.png")
            b.js("document.cookie=\"bbs=1; path=/\""); b.go(B+"/links?range=month"); time.sleep(1.5); b.shot("out/bc-links-bbs.png")
            b.go(B+"/fastest?range=month"); time.sleep(1.5); b.shot("out/bc-rank-bbs.png")
    finally: b.quit()
    time.sleep(1)
bad=[n for n,c in res if not c]; print("\nPASS",len(res)-len(bad),"FAIL",len(bad),bad)
