import time
from wd import Browser
V="http://127.0.0.1:56320"
for name,w,h in [("d",1280,1000),("m",400,900)]:
    b=Browser(4471,w,h)
    try:
        for path in ["/fastest","/links?range=month","/link/6stt4js6","/meme/1"]:
            b.go(V+path); time.sleep(4)
            r=b.js("return [location.pathname, document.querySelectorAll(\".hr-row\").length, document.querySelectorAll(\".lk-card\").length, document.querySelector(\"h1\")?.textContent, [...document.querySelectorAll(\".nav a.on\")].map(a=>a.textContent).join(), [...document.querySelectorAll(\".pv-tabs a, .pv-tabs button\")].map(a=>a.textContent+(a.className.includes(\"on\")?\"*\":\"\")).join(\"|\"), document.documentElement.scrollWidth<=innerWidth]")
            print(name,path,r)
            if path.startswith("/links"):
                b.js("document.querySelector(\".lk-main\")?.click()"); time.sleep(1)
                print("  dialog", b.js("const d=document.querySelector(\"dialog.lk-dlg\");return d?[d.open,location.pathname]:null"))
                b.shot(f"out/bc-viewer-dialog-{name}.png"); b.keys(""); time.sleep(0.4)
            if path=="/fastest": b.shot(f"out/bc-viewer-rank-{name}.png")
    finally: b.quit()
    time.sleep(1)
