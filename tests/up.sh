#!/bin/sh
# pintt-viewer 隔離測試環境：測試資料庫＋假資料、public-api、public-web、viewer-web、admin-web（Caddy 入口）。
# 入口：http://127.0.0.1:56300（等同正式的 admin-web:8082）
# 映像檔用環境變數指定：API_IMG、WEB_IMG、EDGE_IMG（從 pintt-mirror 建）、VIEWER_IMG；預設都是 :dev
set -eu
ID=pintt-viewer-test
HERE=$(cd "$(dirname "$0")" && pwd)
TMP="$HERE/stack"
# pintt-mirror 的原始碼目錄（要用它的 db/）
MIG="${PINTT_MIRROR:-$HERE/../../pintt-mirror}"
case "${1:-up}" in
down)
  for c in db api web viewer edge oldweb newweb; do docker rm -f "$ID-$c" >/dev/null 2>&1 || true; done
  docker network rm "$ID" >/dev/null 2>&1 || true
  rm -rf "$TMP"; exit 0;;
esac
sh "$0" down
mkdir -p "$TMP/secrets"
for s in db_owner_pw db_crawler_pw db_public_pw db_imager_pw db_admin_pw db_notifier_pw db_member_pw db_backup_pw db_seo_pw ip_key; do openssl rand -hex 32 > "$TMP/secrets/$s"; done
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=test -keyout "$TMP/secrets/admin_tls_key" -out "$TMP/secrets/admin_tls_crt" 2>/dev/null
chmod 755 "$TMP" "$TMP/secrets"; chmod 644 "$TMP/secrets"/*
docker network create "$ID" >/dev/null
docker run -d --name "$ID-db" --network "$ID" --network-alias db --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=pintt_owner -e POSTGRES_DB=pintt -e POSTGRES_PASSWORD_FILE=/run/secrets/db_owner_pw \
  -v "$TMP/secrets:/run/secrets:ro" -v "$MIG/db/init:/docker-entrypoint-initdb.d:ro" postgres:17.12-bookworm >/dev/null
i=0; until docker exec "$ID-db" psql -U pintt_owner -d pintt -h 127.0.0.1 -qtAc 'SELECT 1' >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 60 ] || { echo db failed; exit 1; }; sleep 1; done
docker run --rm --network "container:$ID-db" -e PGHOST=127.0.0.1 -v "$TMP/secrets:/run/secrets:ro" \
  -v "$MIG/db/migrate.sh:/migrate.sh:ro" -v "$MIG/db/migrations:/migrations:ro" --entrypoint sh postgres:17.12-bookworm /migrate.sh | tail -1
docker exec -i "$ID-db" psql -U pintt_owner -d pintt -h 127.0.0.1 -v ON_ERROR_STOP=1 -q < "$(dirname "$0")/seed.sql"
docker run -d --name "$ID-api" --network "$ID" --network-alias public-api -v "$TMP/secrets:/run/secrets:ro" \
  -e DB_HOST=db -e DB_NAME=pintt -e DB_USER=pintt_public -e DB_PASSWORD_FILE=/run/secrets/db_public_pw -e IP_KEY_FILE=/run/secrets/ip_key \
  -e TRUST_PROXY=true -e LISTEN=0.0.0.0:8082 -e THUMB_DIR=/data/thumbs -e RUST_LOG=info "${API_IMG:-pintt-public-api:dev}" >/dev/null
docker run -d --name "$ID-web" --network "$ID" --network-alias public-web -e PUBLIC_API=http://public-api:8082 "${WEB_IMG:-pintt-public-web:dev}" >/dev/null
# 比對用：改動前的網站（有給 OLD_WEB_IMG 才起），http://127.0.0.1:56301；新的直接連在 56302
if [ -n "${OLD_WEB_IMG:-}" ]; then
  docker run -d --name "$ID-oldweb" --network "$ID" -e PUBLIC_API=http://public-api:8082 -p 127.0.0.1:56301:3000 "$OLD_WEB_IMG" >/dev/null
  docker run -d --name "$ID-newweb" --network "$ID" -e PUBLIC_API=http://public-api:8082 -p 127.0.0.1:56302:3000 "${WEB_IMG:-pintt-public-web:dev}" >/dev/null
fi
docker run -d --name "$ID-viewer" --network "$ID" --network-alias viewer-web --read-only --tmpfs /tmp --user 65532:65532 "${VIEWER_IMG:-pintt-viewer-web:dev}" >/dev/null
docker run -d --name "$ID-edge" --network "$ID" --read-only --tmpfs /tmp --user 65532:65532 -v "$TMP/secrets:/run/secrets:ro" \
  -p 127.0.0.1:56300:8082 "${EDGE_IMG:-pintt-admin-web:dev}" >/dev/null
sleep 6
docker ps --filter "name=$ID" --format '{{.Names}} {{.Status}}'
