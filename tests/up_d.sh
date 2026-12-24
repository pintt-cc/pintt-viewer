#!/bin/sh
# batch D 的隔離測試環境（自己的名字與連接埠，不和其他測試環境衝突）：
# 資料庫＋假資料、public-api、member-api、public-web、viewer-web、入口（Caddy）。
#   公開站入口（含 /api/m 會員 API）：http://127.0.0.1:56422    viewer 入口：http://127.0.0.1:56420
set -eu
ID=pintt-d-test
HERE=$(cd "$(dirname "$0")" && pwd)
TMP="$HERE/stack-d"
# pintt-mirror 的原始碼目錄（要用它的 db/）；映像檔標籤用 TAG 指定（預設 batch-d）
MIG="${PINTT_MIRROR:-$HERE/../../pintt-mirror}"
T="${TAG:-batch-d}"
case "${1:-up}" in
down)
  for c in db api mapi web viewer edge oldweb newweb; do docker rm -f "$ID-$c" >/dev/null 2>&1 || true; done
  docker network rm "$ID" >/dev/null 2>&1 || true
  rm -rf "$TMP"; exit 0;;
esac
sh "$0" down
mkdir -p "$TMP/secrets" "$TMP/thumbs/cd"
for s in db_owner_pw db_crawler_pw db_public_pw db_imager_pw db_admin_pw db_notifier_pw db_member_pw db_backup_pw db_seo_pw ip_key member_key secrets_key; do openssl rand -hex 32 > "$TMP/secrets/$s"; done
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=test -keyout "$TMP/secrets/admin_tls_key" -out "$TMP/secrets/admin_tls_crt" 2>/dev/null
# 動圖梗圖的本站縮圖（靜態 WebP，1x1）
printf 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==' | base64 -d > "$TMP/thumbs/cd/$(printf 'cd%.0s' $(seq 32)).webp"
chmod -R a+rX "$TMP"
docker network create "$ID" >/dev/null
docker run -d --name "$ID-db" --network "$ID" --network-alias db --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=pintt_owner -e POSTGRES_DB=pintt -e POSTGRES_PASSWORD_FILE=/run/secrets/db_owner_pw \
  -v "$TMP/secrets:/run/secrets:ro" -v "$MIG/db/init:/docker-entrypoint-initdb.d:ro" postgres:17.12-bookworm >/dev/null
i=0; until docker exec "$ID-db" psql -U pintt_owner -d pintt -h 127.0.0.1 -qtAc 'SELECT 1' >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 60 ] || { echo db failed; exit 1; }; sleep 1; done
docker run --rm --network "container:$ID-db" -e PGHOST=127.0.0.1 -v "$TMP/secrets:/run/secrets:ro" \
  -v "$MIG/db/migrate.sh:/migrate.sh:ro" -v "$MIG/db/migrations:/migrations:ro" --entrypoint sh postgres:17.12-bookworm /migrate.sh | tail -1
# SEEDS：要放哪些假資料（跑 batch C 以前的檢查時不放 seed-d.sql，名次才和當時一樣）
for f in ${SEEDS:-seed.sql seed-links.sql seed-batch-a.sql seed-c.sql seed-d.sql}; do
  docker exec -i "$ID-db" psql -U pintt_owner -d pintt -h 127.0.0.1 -v ON_ERROR_STOP=1 -q < "$HERE/$f" >/dev/null
done
docker run -d --name "$ID-api" --network "$ID" --network-alias public-api -v "$TMP/secrets:/run/secrets:ro" -v "$TMP/thumbs:/data/thumbs:ro" \
  -e DB_HOST=db -e DB_NAME=pintt -e DB_USER=pintt_public -e DB_PASSWORD_FILE=/run/secrets/db_public_pw -e IP_KEY_FILE=/run/secrets/ip_key \
  -e TRUST_PROXY=true -e LISTEN=0.0.0.0:8082 -e THUMB_DIR=/data/thumbs -e RUST_LOG=info "pintt-public-api:$T" >/dev/null
docker run -d --name "$ID-mapi" --network "$ID" --network-alias member-api -v "$TMP/secrets:/run/secrets:ro" --tmpfs /data \
  -e DB_HOST=db -e DB_NAME=pintt -e DB_USER=pintt_member -e DB_PASSWORD_FILE=/run/secrets/db_member_pw \
  -e MEMBER_KEY_FILE=/run/secrets/member_key -e SECRETS_KEY_FILE=/run/secrets/secrets_key -e TRUST_PROXY=true -e COOKIE_SECURE=false \
  -e ALLOWED_ORIGIN=http://127.0.0.1:56422 -e LISTEN=0.0.0.0:8083 -e RUST_LOG=info "pintt-member-api:$T" >/dev/null
docker run -d --name "$ID-web" --network "$ID" --network-alias public-web -e PUBLIC_API=http://public-api:8082 "pintt-public-web:$T" >/dev/null
# 比對用：改動前的網站（有給 OLD_WEB_IMG 才起）http://127.0.0.1:56425；新的直接連在 56426
if [ -n "${OLD_WEB_IMG:-}" ]; then
  docker run -d --name "$ID-oldweb" --network "$ID" -e PUBLIC_API=http://public-api:8082 -p 127.0.0.1:56425:3000 "$OLD_WEB_IMG" >/dev/null
  docker run -d --name "$ID-newweb" --network "$ID" -e PUBLIC_API=http://public-api:8082 -p 127.0.0.1:56426:3000 "pintt-public-web:$T" >/dev/null
fi
docker run -d --name "$ID-viewer" --network "$ID" --network-alias viewer-web --read-only --tmpfs /tmp --user 65532:65532 "pintt-viewer-web:$T" >/dev/null
# 入口的設定還會轉給 admin-api：測試不需要，給一個同名的空位讓 Caddy 起得來
docker run -d --name "$ID-edge" --network "$ID" --read-only --tmpfs /tmp --user 65532:65532 -v "$TMP/secrets:/run/secrets:ro" \
  -p 127.0.0.1:56420:8082 -p 127.0.0.1:56422:8080 "${EDGE_IMG:-pintt-admin-web:dev}" >/dev/null
sleep 6
docker ps -a --filter "name=$ID" --format '{{.Names}} {{.Status}}'
