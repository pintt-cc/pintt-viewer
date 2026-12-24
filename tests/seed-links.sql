-- 轉貼排行的假資料：連結預覽 + 文章貼了哪些連結
INSERT INTO archive.link_previews (url, host, status, title, description, site_name, image_url, image_w, image_h, fetched_at) VALUES
 ('https://news.example.com/a1', 'news.example.com', 'ok', '假新聞一：測試用的大事件標題，寫長一點看看換行的樣子', '這是假資料的描述文字，用來確認卡片上描述最多顯示三行、超過的會被截掉。', '範例新聞網', 'https://news.example.com/a1.jpg', 1200, 630, now()),
 ('https://video.example.com/v2', 'video.example.com', 'ok', '假影片二：精華片段', NULL, '範例影音', NULL, NULL, NULL, now()),
 ('https://quiet.example.com/q3', 'quiet.example.com', 'ok', '冷門連結：沒什麼人討論', NULL, NULL, NULL, NULL, NULL, now()),
 ('https://standing.example.com/board', 'standing.example.com', 'ok', '常駐連結：每天都有人貼的行情表', NULL, '範例行情', NULL, NULL, NULL, now());
WITH a AS (SELECT id, net_push, posted_ts, row_number() OVER (ORDER BY net_push DESC, id) rn FROM archive.articles WHERE posted_ts > now() - interval '20 hours')
INSERT INTO archive.article_links (article_id, url)
SELECT id, 'https://news.example.com/a1' FROM a WHERE rn IN (1, 3, 5)
UNION ALL SELECT id, 'https://video.example.com/v2' FROM a WHERE rn IN (2)
UNION ALL SELECT id, 'https://standing.example.com/board' FROM a WHERE rn IN (1)
UNION ALL SELECT id, 'https://quiet.example.com/q3' FROM (SELECT id FROM archive.articles WHERE posted_ts > now() - interval '20 hours' ORDER BY net_push, id LIMIT 1) x;
-- 常駐連結：二十天前就有人貼過
UPDATE archive.articles SET posted_ts = now() - interval '20 days' WHERE id = (SELECT max(id) FROM archive.articles);
INSERT INTO archive.article_links (article_id, url)
SELECT id, 'https://standing.example.com/board' FROM archive.articles WHERE posted_ts < now() - interval '3 days' ORDER BY posted_ts LIMIT 1;
SELECT count(*) AS links FROM archive.article_links;
SELECT (now() - posted_ts)::text age, net_push, state FROM archive.articles ORDER BY posted_ts DESC LIMIT 30;
