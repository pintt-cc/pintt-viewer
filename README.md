# pintt-viewer

[PinTT](https://pintt.cc) 的瀏覽 App：打開網址就能用（電腦、手機都可以），內容和網站相同，但換頁不用等。

- **換頁不用等**：列表出現後先把前幾篇拿回來；手指一碰到某一篇就開始拿。點下去時通常已經在裝置上。
- **返回時留在原位**：最近幾個畫面只是藏起來，不拆掉。回到列表不重新載入，也不會跳回最上面。
- **離線也能看**：看過的文章存在裝置上（IndexedDB），程式本身由 service worker 存著，沒網路也開得起來。
- **長推文不卡**：幾千則推文分段畫，只有畫面附近的真的畫出來。
- **離線搜尋**：裝置上的文章連內文、推文都能搜，用 Rust 編成的 WebAssembly 比對，不經過伺服器。
- **操作**：手機左右滑換上下篇；電腦 `←` `→` 換篇、`Esc` 返回、`/` 搜尋；寬螢幕左邊列表、右邊文章。

與 PTT 官方無關。

## 架構

| 目錄 | 內容 |
|---|---|
| `src/` | App 本體（React + TypeScript，Vite 建置） |
| `src/store.ts` | 向 PinTT 拿資料、存在裝置上、預先載入 |
| `src/App.tsx` | 決定顯示哪個畫面、把最近的畫面留著 |
| `src/screens/` | 列表、文章、看板、搜尋、已保存 |
| `src/shared/` | 從 pintt-mirror 原樣複製的元件（文章內文、推文、圖片放大、樣式）。不要直接改，見 `scripts/sync-shared.sh` |
| `src/shims/` | `next/link`、`next/router` 的替身，讓共用元件不用改就能在這裡用 |
| `core/` | Rust：離線搜尋，編成 WebAssembly |

畫面用一般的網頁元素，所以選字、複製、頁內搜尋、翻譯、無障礙功能都照常。WebAssembly 只負責運算。

### 需要的 API

App 自己沒有資料，全部向同網域的 `/api` 拿（由反向代理轉給 PinTT 的 public-web）：

- `GET /api/app/home?range=&sort=&board=&page=`：熱門列表
- `GET /api/app/search?q=`：全站搜尋
- `GET /api/viewer/a/{board}/{pid}`：一篇文章；加 `?peek=1` 表示預先載入，伺服器不算一次瀏覽
- `GET /api/viewer/boards`：看板清單
- `GET /api/th/*`、`/api/lp/*`：縮圖

### 裝置上的資料

文章是暫存，不是永久備份：最多 300 篇；超過 3 天沒有向伺服器確認過的會刪掉；伺服器回 404／410（已下架）的立刻刪掉。
這樣原作者申請刪除後，舊內容不會一直留在讀者的裝置上。

## 建置

```sh
docker build -t pintt-viewer-web .
docker run --rm -p 8080:8080 pintt-viewer-web   # 只有靜態檔；/api 要由前面的反向代理提供
```

本機開發：先建出 WebAssembly（`cd core && cargo build --release --target wasm32-unknown-unknown`，再用同版本的
`wasm-bindgen --target web --out-dir ../src/wasm` 處理），然後 `npm install && VIEWER_API=https://pintt.cc npx vite`。

## 授權

AGPL-3.0-or-later，見 [LICENSE](LICENSE)。
