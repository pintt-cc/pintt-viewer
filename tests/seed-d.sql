-- batch D 的假資料：
-- 一、四十個連結（標題、說明長短不一，瀑布牆與「看更多連結」用）
INSERT INTO archive.link_previews (url, host, status, title, description, site_name, image_url, image_w, image_h, fetched_at)
SELECT 'https://many.example.com/n' || g, 'many.example.com', 'ok',
       '批次連結 ' || g || repeat('：標題長短不一', g % 4),
       CASE WHEN g % 3 = 0 THEN NULL ELSE repeat('說明文字也有長有短。', 1 + g % 5) END,
       '範例站 ' || (g % 5), CASE WHEN g % 2 = 0 THEN 'https://many.example.com/i' || g || '.jpg' END, 1200, 630, now()
  FROM generate_series(1, 40) g;
WITH a AS (SELECT id, row_number() OVER (ORDER BY net_push DESC, id) rn, count(*) OVER () n FROM archive.articles WHERE posted_ts > now() - interval '20 hours' AND net_push >= 10)
INSERT INTO archive.article_links (article_id, url)
SELECT a.id, 'https://many.example.com/n' || g FROM generate_series(1, 40) g JOIN a ON a.rn = 1 + (g % a.n);
-- 有本站縮圖的（1x1 WebP）：視窗與連結頁的全螢幕檢視用
UPDATE archive.link_previews SET image = decode('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'), image_url = NULL, image_w = 1200, image_h = 630
 WHERE url LIKE 'https://many.example.com/n%' AND (substring(url from 'n(\d+)$'))::int % 4 = 0;
-- 二、同一篇文章貼了三個網址、預覽一模一樣（應該併成一張）；另一篇文章貼了長得一樣的第四個（不併）
INSERT INTO archive.link_previews (url, host, status, title, description, site_name, image_url, image_w, image_h, fetched_at)
SELECT 'https://cards.example.com/card/?card_id=' || g, 'cards.example.com', 'ok', '卡片一覽（一模一樣的預覽）', '同一個網站的好幾張卡片頁，預覽完全相同。', '範例卡片站',
       'https://cards.example.com/og.png', 1200, 630, now() FROM generate_series(1, 4) g;
WITH a AS (SELECT id, row_number() OVER (ORDER BY net_push DESC, id) rn FROM archive.articles WHERE posted_ts > now() - interval '20 hours')
INSERT INTO archive.article_links (article_id, url)
SELECT id, 'https://cards.example.com/card/?card_id=' || g FROM a, generate_series(1, 3) g WHERE rn = 2
UNION ALL SELECT id, 'https://cards.example.com/card/?card_id=4' FROM a WHERE rn = 6;
-- 三、一張動圖梗圖（有本站靜態縮圖；原圖是外站的 GIF）
INSERT INTO archive.images (sha256, mime, width, height, bytes, original_bytes, compressed, storage_key, fp_animated)
VALUES (decode(repeat('cd', 32), 'hex'), 'image/gif', 400, 400, 1, 1, false, 'test/cd', true);
INSERT INTO archive.image_thumbs (sha256, width, height, bytes) VALUES (decode(repeat('cd', 32), 'hex'), 1, 1, 34);
INSERT INTO archive.meme_groups (title, description, ocr_text, tags, read_at) VALUES ('測試動圖', '假資料的動圖', '會動', '{測試}', now());
INSERT INTO archive.memes (sha256, group_id) SELECT decode(repeat('cd', 32), 'hex'), max(id) FROM archive.meme_groups;
INSERT INTO archive.meme_uses (sha256, article_id, push_hash, occurrence, url)
SELECT decode(repeat('cd', 32), 'hex'), p.article_id, p.push_hash, p.occurrence, 'https://upload.wikimedia.org/wikipedia/commons/2/2c/Rotating_earth_%28large%29.gif'
  FROM (SELECT a.id, row_number() OVER (ORDER BY a.net_push DESC, a.id) AS rn FROM archive.articles a ORDER BY a.net_push DESC, a.id LIMIT 4) t
  JOIN archive.pushes p ON p.article_id = t.id AND p.ord = t.rn + 4;
-- 本站縮圖只給「公開文章貼過、已備份」的圖：補上圖片來源與文章連結
INSERT INTO archive.image_sources (url, host, status, image_sha256)
VALUES ('https://upload.wikimedia.org/wikipedia/commons/2/2c/Rotating_earth_%28large%29.gif', 'upload.wikimedia.org', 'stored', decode(repeat('cd', 32), 'hex'));
INSERT INTO archive.article_links (article_id, url)
SELECT id, 'https://upload.wikimedia.org/wikipedia/commons/2/2c/Rotating_earth_%28large%29.gif' FROM archive.articles ORDER BY net_push DESC, id LIMIT 1;
-- 四、一個已啟用的會員與登入中的連線（瀏覽器測試直接帶這個 cookie：pintt_m=batch-d-test-token）
INSERT INTO members.accounts (username, password_hash, email_hash, email_verified_at, status,
       perm_alive_new, perm_alive_old, perm_del_expired, perm_del_self, perm_del_mod, perm_del_unknown, perm_images, perm_board)
VALUES ('dtester', 'x', decode(repeat('d0', 32), 'hex'), now(), 'active', true, true, false, false, false, false, false, false);
INSERT INTO members.sessions (token_hash, member_id, stage) SELECT sha256('batch-d-test-token'::bytea), id, 'full' FROM members.accounts WHERE username = 'dtester';
