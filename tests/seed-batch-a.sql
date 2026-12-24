-- batch A 的假資料：網站設定、推文時間（最快爆文）、鄉民摘要、話題、連結
INSERT INTO config.settings (key, value) VALUES ('site.indexable', 'true'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
-- 八卦板第 2～6 篇：各加 150 則推，第 g 篇每 g×20 秒一則（淨推到 100 的時間各不相同）
INSERT INTO archive.pushes (article_id, push_hash, occurrence, ord, tag, user_id, content, time_text, first_seen_at, last_seen_at)
SELECT a.id, sha256((a.id || ':x' || n)::bytea), 1, n, '推', 'fan' || (n % 53), '加推 ' || n,
       to_char((a.posted_ts + make_interval(secs => (n - 99) * 20 * (1 + (a.id % 5)))) AT TIME ZONE 'Asia/Taipei', 'MM/DD HH24:MI'), now(), now() + interval '1 minute'
  FROM archive.articles a JOIN archive.boards b ON b.id = a.board_id
  CROSS JOIN generate_series(100, 249) n
 WHERE b.name = 'Gossiping' AND a.index_title NOT LIKE '%台積電%' AND a.posted_ts > now() - interval '5 hours';
-- 原本的假推文時間是 UTC 的「現在往前推」，和發文時間對不上：改成發文後每分鐘一則（台北時間）
UPDATE archive.pushes p SET time_text = to_char((a.posted_ts + make_interval(mins => p.ord)) AT TIME ZONE 'Asia/Taipei', 'MM/DD HH24:MI')
  FROM archive.articles a WHERE a.id = p.article_id AND p.ord < 100;
UPDATE archive.pushes p SET time_text = to_char((a.posted_ts + make_interval(secs => p.ord * 2)) AT TIME ZONE 'Asia/Taipei', 'MM/DD HH24:MI')
  FROM archive.articles a WHERE a.id = p.article_id AND p.ord >= 100 AND a.index_title LIKE '%台積電%';
-- 鄉民摘要
INSERT INTO seo.push_digests (article_id, digest, model, pushes)
SELECT id, jsonb_build_object('summary', '鄉民多半認為這次法說會的數字比預期好，也有人提醒明年的資本支出才是重點；少數人覺得股價已經反映。', 'views', '[]'::jsonb), 'test', 30
  FROM archive.articles WHERE index_title LIKE '%台積電%';
-- 話題
INSERT INTO seo.topics (name, kind, status) VALUES ('台積電', 'name', 'active');
INSERT INTO seo.topic_aliases (alias, topic_id) SELECT '台積電', id FROM seo.topics WHERE name = '台積電';
INSERT INTO seo.article_topics (article_id, topic_id, rank) SELECT a.id, t.id, 0 FROM archive.articles a, seo.topics t WHERE t.name = '台積電' AND (a.index_title LIKE '%台積電%' OR a.id % 9 = 0);
-- X 的預覽：只有帳號名、只有「X」、兩樣都沒有
INSERT INTO archive.link_previews (url, host, status, title, description, site_name, fetched_at) VALUES
 ('https://x.com/someone/status/111', 'x.com', 'ok', '某人 (@someone)', '這是貼文的內容，應該變成卡片的標題', 'X', now()),
 ('https://x.com/other/status/222', 'x.com', 'ok', 'X', '只有內容的貼文', NULL, now()),
 ('https://x.com/empty/status/333', 'x.com', 'ok', 'X', NULL, 'X', now());
INSERT INTO archive.article_links (article_id, url)
SELECT id, u FROM (SELECT id, row_number() OVER (ORDER BY id) rn FROM archive.articles WHERE posted_ts > now() - interval '10 hours') a
  JOIN (VALUES (4, 'https://x.com/someone/status/111'), (5, 'https://x.com/other/status/222'), (6, 'https://x.com/empty/status/333')) v(rn, u) USING (rn);
-- 分散在四天的常駐連結（看不到更早的資料時靠天數判斷）
UPDATE archive.articles SET posted_ts = now() - make_interval(days => ((id % 3) + 1)::int) WHERE id IN (SELECT id FROM archive.articles ORDER BY id DESC OFFSET 1 LIMIT 3);
INSERT INTO archive.link_previews (url, host, status, title, site_name, fetched_at) VALUES ('https://daily.example.com/table', 'daily.example.com', 'ok', '四天都有人貼的行情表', '範例行情', now());
INSERT INTO archive.article_links (article_id, url) SELECT id, 'https://daily.example.com/table' FROM (SELECT id FROM archive.articles ORDER BY id DESC OFFSET 1 LIMIT 3) x
 UNION ALL SELECT id, 'https://daily.example.com/table' FROM (SELECT id FROM archive.articles WHERE posted_ts > now() - interval '3 hours' ORDER BY id LIMIT 1) y;
SELECT 'settings', count(*) FROM config.settings UNION ALL SELECT 'topics', count(*) FROM pub.topic_stats UNION ALL SELECT 'digests', count(*) FROM pub.push_digests;
UPDATE archive.articles SET index_title = index_title || chr(19968 + (id % 2000)::int) || chr(20000 + ((id * 7) % 3000)::int) WHERE index_title NOT LIKE $$%台積電%$$;
