import urllib.request, re, json
B="http://127.0.0.1:56322"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
op=urllib.request.build_opener(NoRedirect)
def get(p):
    try:
        r=op.open(B+p,timeout=30); return r.status, r.read().decode("utf-8","replace"), r.headers
    except urllib.error.HTTPError as e: return e.code, e.read().decode("utf-8","replace"), e.headers
def rob(h): m=re.search(r"<meta name=\"robots\" content=\"([^\"]+)",h); return m.group(1) if m else "-"
def can(h): m=re.search(r"rel=\"canonical\" href=\"([^\"]+)",h); return m.group(1) if m else "-"
def text(h): return re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",h))
ok=[]; bad=[]
def check(name, cond, info=""):
    (ok if cond else bad).append(name); print(("PASS " if cond else "FAIL ")+name, info if not cond else "")
s,h,_=get("/")
nav=re.findall(r"<nav class=\"nav\"[^>]*>(.*?)</nav>",h,re.S)[0]
labels=re.findall(r">([^<]+)</a>",nav)[:3]; check("nav is 熱門 梗圖 排行", labels==["熱門","梗圖","排行"], labels)
check("home panel names", "爆文排行" in h and "最快爆文</a>" not in h)
# links wall
s,h,_=get("/links"); check("links 200", s==200)
cards=re.findall(r"<article class=\"lk-card\">(.*?)</article>",h,re.S)
titles=[re.search(r"lk-title\">([^<]*)",c).group(1) for c in cards]; print(titles)
check("card href is link page", all(re.search(r"class=\"lk-main\" href=\"/link/[a-z2-9]{8}\"",c) for c in cards), cards[0][:200] if cards else "")
check("no stat line", "lk-stat" not in h and "篇文章轉貼" not in "".join(cards))
check("counts 推 噓 →", all(re.search(r"class=\"up\">推 <!-- -->?\d|class=\"up\">推",c) and "class=\"down\">噓" in c and "→" in c for c in cards))
check("no direct external href on card", not any(re.search(r"class=\"lk-main\" href=\"https?://",c) for c in cards))
check("X post uses text as title", any("這是貼文的內容" in t for t in titles), titles)
check("wall is a grid", "lk-wall" in h)
check("links tab on", re.search(r"<a class=\"on\" href=\"/links\">排行",h) is not None)
check("links indexable default", "noindex" not in rob(h), rob(h))
# link page
s,h,_=get("/link/6stt4js6"); t=text(h)
check("link page 200", s==200, s)
check("link page content", "假新聞一" in t and "前往原始連結" in t and "哪些文章貼了這個連結" in t and "3 篇" in t)
check("link page outbound rel", re.search(r"href=\"https://news.example.com/a1\" target=\"_blank\" rel=\"noopener noreferrer nofollow ugc\"",h) is not None)
check("link page related", "假新聞九" in t)
check("link page indexable (3 articles)", "noindex" not in rob(h) and can(h).endswith("/link/6stt4js6"), (rob(h),can(h)))
check("link page breadcrumb ld", "BreadcrumbList" in h)
s,h,_=get("/link/7vj8he22"); check("thin link page noindex", s==200 and "noindex" in rob(h), (s,rob(h)))
for p in ["/link/1","/link/zzzzzzzz","/link/6stt4js"]:
    s,h,_=get(p); check("bad link id 404 "+p, s==404, s)
# meme
s,h,hd=get("/meme/1"); check("old numeric meme url 308", s==308 and hd.get("location")=="/meme/d6ustqux", (s,hd.get("location")))
s,h,_=get("/meme/d6ustqux"); check("meme slug page 200", s==200 and "測試梗圖" in h, s)
check("meme canonical uses slug", can(h).endswith("/meme/d6ustqux"), can(h))
s,h,_=get("/meme/zzzzzzzz"); check("unknown meme 404", s==404, s)
s,h,_=get("/memes?range=all"); check("meme wall links use slug", "/meme/d6ustqux" in h and "href=\"/meme/1\"" not in h, re.findall(r"href=\"(/meme/[^\"]+)",h)[:3])
s,h,_=get("/api/app/memes/1"); check("app meme api by number", s==200 and "測試梗圖" in h, s)
# hot ranking
s,h,_=get("/fastest"); t=text(h)
check("ranking title", "PTT 爆文排行" in t and "最快爆文" in t and "最熱爆文" in t)
rows=re.findall(r"<li class=\"hr-row\">(.*?)</li>",h,re.S)
check("ranking uses list cards", len(rows)>0 and all("class=\"card" in r and "counts-bar" in r for r in rows), len(rows))
sides=[text(re.search(r"<div class=\"hr-side\">(.*?)</div>",r,re.S).group(1)).strip() for r in rows]; print(sides[:5])
check("side shows rank + 後爆文", all(re.match(r"^\d+ .*後爆文$",x) for x in sides), sides[:3])
def nets(h): return [int(x) for x in re.findall(r"<div class=\"badge-hot\"><small>爆</small><b>(\d+)</b>",h)]
def mins(h):
    out=[]
    for r in re.findall(r"<div class=\"hr-side\">(.*?)</div>",h,re.S):
        x=text(r); m=re.search(r"(?:(\d+) 小時)?\s*(?:(\d+) 分)?",x.split(" ",2)[-1] if False else x)
        out.append(x)
    return out
s2,h2,_=get("/fastest?sort=hot&range=month"); n2=nets(h2)
check("hottest sorted by 爆 N", s2==200 and len(n2)>1 and n2==sorted(n2,reverse=True), n2[:8])
check("hottest variant noindex", "noindex" in rob(h2), rob(h2))
check("fastest default indexable", "noindex" not in rob(h), rob(h))
s,h3,_=get("/fastest?board=Baseball"); check("board filter", s==200 and "noindex" in rob(h3))
s,h4,_=get("/fastest?sort=hot&page=2&range=month"); check("page 2 ok", s==200)
s,h,_=get("/sitemap/pages.xml"); print("sitemap len",len(h), re.findall(r"<loc>[^<]*/(?:link|meme)/[^<]*</loc>",h)[:4])
j=json.load(urllib.request.urlopen("http://127.0.0.1:56320/api/viewer/page?path=/link/6stt4js6")); check("viewer page api link", j.get("props",{}).get("ok") is True)
j=json.load(urllib.request.urlopen("http://127.0.0.1:56320/api/viewer/page?path=/meme/1")); check("viewer page api old meme redirect", "redirect" in j, list(j)[:3])
print("\nPASS",len(ok),"FAIL",len(bad),bad)
