# 端到端測試

在隔離環境跑（測試資料庫＋假資料），不碰正式站。需要 pintt-mirror 的映像檔與 `db/` 目錄、Firefox 與 geckodriver。

```sh
sh up.sh            # 起資料庫、public-api、public-web、viewer-web、入口（http://127.0.0.1:56300）
python3 -I test.py  # 約 60 項：換頁、返回位置、長推文、離線、下架後刪除、離線搜尋、電腦雙欄
sh up.sh down
```

pintt-mirror 的位置用環境變數 `PINTT_MIRROR` 指定（預設是旁邊的 `../../pintt-mirror`）。
