#!/bin/sh
# 從 pintt-mirror（pintt-website）複製網站的頁面、畫面、元件、工具函式與樣式。
# 用法：sh scripts/sync-shared.sh /path/to/pintt-mirror
#
# App 直接執行網站的頁面程式，所以頁面只有一份：改 pintt-mirror 的原檔，再跑這支，兩邊都生效。
# src/shared 裡的檔案不要直接改。
# 少數幾個檔在 App 裡要換成自己的版本（網站版面、伺服器端取資料）：放在 src/overrides/，同步後蓋過去。
set -eu
src="${1:?用法：sh scripts/sync-shared.sh /path/to/pintt-mirror}/web/public"
cd "$(dirname "$0")/.."
rm -rf src/shared
mkdir -p src/shared
for d in views components lib styles pages; do cp -R "$src/$d" "src/shared/$d"; done
# 只在伺服器端用的：API、sitemap、robots、Next.js 的外框
rm -rf src/shared/pages/api src/shared/pages/sitemap src/shared/pages/bbs
rm -f src/shared/pages/_app.tsx src/shared/pages/_document.tsx src/shared/pages/sitemap.xml.tsx \
      src/shared/pages/robots.txt.tsx src/shared/pages/indexnow.txt.tsx \
      src/shared/lib/app.ts src/shared/lib/sitemap.ts
# 會員與申請的頁面 App 不提供（開一般網頁版）
rm -rf src/shared/pages/request
rm -f src/shared/pages/login.tsx src/shared/pages/account.tsx src/shared/pages/join.tsx src/shared/pages/verify.tsx src/shared/pages/bookmarks.tsx
cp -R src/overrides/. src/shared/
for f in favicon.ico favicon.svg icon-192.png icon-512.png icon-maskable-512.png apple-touch-icon.png; do
  cp "$src/public/$f" "public/$f"
done
# 記下是從哪個版本複製的
( cd "$src" && git rev-parse --short HEAD 2>/dev/null || echo unknown ) > src/shared/SOURCE
echo "已同步（pintt-mirror $(cat src/shared/SOURCE)）；請跑 npm run typecheck 確認"
