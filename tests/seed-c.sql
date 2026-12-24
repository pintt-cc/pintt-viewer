-- batch C 的假資料：多一個同網站的連結（相關連結用）、一張梗圖（測代號網址與舊網址轉址）
INSERT INTO archive.link_previews (url, host, status, title, description, site_name, image_url, image_w, image_h, fetched_at) VALUES
 ('https://news.example.com/a9', 'news.example.com', 'ok', '假新聞九：同一個網站的另一則', '相關連結用的假資料。', '範例新聞網', NULL, NULL, NULL, now()),
 ('https://x.com/someone/status/1', 'x.com', 'ok', '某人 (@someone)', '這是貼文的內容，應該變成卡片的標題', 'X', NULL, NULL, NULL, now());
WITH a AS (SELECT id, row_number() OVER (ORDER BY net_push DESC, id) rn FROM archive.articles WHERE posted_ts > now() - interval '20 hours')
INSERT INTO archive.article_links (article_id, url)
SELECT id, 'https://news.example.com/a9' FROM a WHERE rn IN (1, 7)
UNION ALL SELECT id, 'https://x.com/someone/status/1' FROM a WHERE rn IN (4);

INSERT INTO archive.images (sha256, mime, width, height, bytes, original_bytes, compressed, storage_key)
VALUES (decode(repeat('ab', 32), 'hex'), 'image/jpeg', 600, 400, 1, 1, false, 'test/ab');
INSERT INTO archive.meme_groups (title, description, ocr_text, tags, read_at) VALUES ('測試梗圖', '假資料的梗圖說明', '這只是剛開始', '{測試}', now());
INSERT INTO archive.memes (sha256, group_id) SELECT decode(repeat('ab', 32), 'hex'), max(id) FROM archive.meme_groups;
INSERT INTO archive.meme_uses (sha256, article_id, push_hash, occurrence, url)
SELECT decode(repeat('ab', 32), 'hex'), p.article_id, p.push_hash, p.occurrence, 'https://i.example.com/meme.jpg'
  FROM (SELECT a.id, row_number() OVER (ORDER BY a.net_push DESC, a.id) AS rn FROM archive.articles a ORDER BY a.net_push DESC, a.id LIMIT 4) t
  JOIN archive.pushes p ON p.article_id = t.id AND p.ord = t.rn;
SELECT id AS meme_group FROM archive.meme_groups;
SELECT id, url FROM archive.link_previews ORDER BY id;
