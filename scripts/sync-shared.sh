#!/bin/sh
# 從 pintt-mirror 重新複製共用的元件（文章內文、推文、圖片放大、樣式）。
# 用法：sh scripts/sync-shared.sh /path/to/pintt-mirror
# src/shared 裡的檔案不要直接改：改 pintt-mirror 的原檔，再跑這支。
set -eu
src="${1:?用法：sh scripts/sync-shared.sh /path/to/pintt-mirror}/web/public"
cd "$(dirname "$0")/.."
for f in components/Body.tsx components/PushText.tsx components/Lightbox.tsx components/BackupImage.tsx components/MemeView.tsx \
         components/Bookmark.tsx components/Logo.tsx components/Sparkline.tsx components/Dropdown.tsx \
         lib/format.ts lib/types.ts lib/pushes.ts lib/pttref.tsx lib/memelinks.tsx lib/shortlinks.tsx lib/member.ts lib/bookmarks.ts \
         styles/globals.css; do
  mkdir -p "src/shared/$(dirname "$f")"
  cp "$src/$f" "src/shared/$f"
done
for f in favicon.ico favicon.svg icon-192.png icon-512.png icon-maskable-512.png apple-touch-icon.png; do
  cp "$src/public/$f" "public/$f"
done
echo "已同步；請跑 npm run typecheck 確認"
