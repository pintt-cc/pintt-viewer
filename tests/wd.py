# 極簡 WebDriver 用戶端（直接對 geckodriver 說 HTTP），測試用
import base64, json, subprocess, time, urllib.request

class Browser:
    def __init__(self, port, w, h):
        self.proc = subprocess.Popen(["geckodriver", "--port", str(port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.base = f"http://127.0.0.1:{port}"
        for _ in range(50):
            try:
                urllib.request.urlopen(self.base + "/status", timeout=1); break
            except Exception:
                time.sleep(0.2)
        r = self.req("POST", "/session", {"capabilities": {"alwaysMatch": {"browserName": "firefox", "moz:firefoxOptions": {
            "args": ["-headless"], "prefs": {"dom.serviceWorkers.testing.enabled": True, "intl.accept_languages": "zh-TW"}}}}})
        self.sid = r["sessionId"]
        self.size(w, h)
        self.req("POST", f"/session/{self.sid}/timeouts", {"script": 20000, "pageLoad": 20000})

    def req(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        rq = urllib.request.Request(self.base + path, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(rq, timeout=60) as r:
                return json.loads(r.read())["value"]
        except urllib.error.HTTPError as e:
            raise RuntimeError(e.read().decode()[:600])

    def size(self, w, h):
        self.req("POST", f"/session/{self.sid}/window/rect", {"width": w, "height": h})
    def go(self, url):
        self.req("POST", f"/session/{self.sid}/url", {"url": url})
    def js(self, script, *args):
        return self.req("POST", f"/session/{self.sid}/execute/sync", {"script": script, "args": list(args)})
    def ajs(self, script, *args):
        return self.req("POST", f"/session/{self.sid}/execute/async", {"script": script, "args": list(args)})
    def wait(self, script, timeout=10, what=""):
        end = time.time() + timeout
        while time.time() < end:
            v = self.js(script)
            if v:
                return v
            time.sleep(0.1)
        raise AssertionError("等不到：" + (what or script))
    def keys(self, text):
        acts = []
        for ch in text:
            acts += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
        self.req("POST", f"/session/{self.sid}/actions", {"actions": [{"type": "key", "id": "k", "actions": acts}]})
    def shot(self, path):
        open(path, "wb").write(base64.b64decode(self.req("GET", f"/session/{self.sid}/screenshot")))
    def quit(self):
        try:
            self.req("DELETE", f"/session/{self.sid}")
        finally:
            self.proc.terminate()
