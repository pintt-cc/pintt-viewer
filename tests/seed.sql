-- pintt-viewer 隔離測試用的假資料（全部是編的）
INSERT INTO archive.boards(name, title) VALUES ('Gossiping','八卦'),('C_Chat','希洽'),('Baseball','棒球') ON CONFLICT (name) DO UPDATE SET title = EXCLUDED.title;
INSERT INTO archive.articles (board_id, ptt_id, index_title, index_author, posted_ts, captured_at, last_fetched_at, latest_body, hot_at, state, net_push, push_up, push_down, push_arrow)
SELECT b.id,
       'M.' || (1798000000 + g * 100 + b.id) || '.A.' || upper(lpad(to_hex(g * 7 + b.id), 3, '0')),
       CASE WHEN g = 1 AND b.name = 'Gossiping' THEN '[新聞] 台積電法說會 營收創新高' ELSE '[問卦] 測試文章 ' || b.title || ' 第 ' || g || ' 篇' END,
       'author' || g,
       now() - make_interval(mins => g * 40 + b.id::int),
       now(), now(),
       E'作者: author' || g || E' (測試) 看板: ' || b.name || E'\n\n這是第 ' || g || E' 篇測試文章的內文。\n' ||
       CASE WHEN g = 1 THEN E'台積電今天舉行法說會，營收創新高。\nhttps://example.com/news/' || b.id || E'\n\n※ 引述《someone (某人)》之銘言：\n: 真的假的\n: : 更早的引文\n\n我覺得 ＩＰｈｏｎｅ 還是比較好用。\n' ELSE '' END ||
       repeat(E'這一段是用來把文章撐長的文字，測試捲動與讀到哪裡的記憶功能。\n\n', 12) ||
       E'--\n※ 發信站: 批踢踢實業坊(ptt.cc), 來自: ⟦ip:1⟧\n※ 文章網址: https://www.ptt.cc/bbs/' || b.name || '/M.1.A.000.html',
       now() - make_interval(mins => g * 40), 'public',
       130 - g, 140 - g, 6, 4
  FROM archive.boards b, generate_series(1, 25) g WHERE b.name IN ('Gossiping','C_Chat','Baseball');

-- 每篇 30 則推文；八卦板第 1 篇 3000 則（測試長推文）
INSERT INTO archive.pushes (article_id, push_hash, occurrence, ord, tag, user_id, content, time_text, first_seen_at, last_seen_at)
SELECT a.id, sha256((a.id || ':' || n)::bytea), 1, n,
       CASE WHEN n % 9 = 0 THEN '噓' WHEN n % 4 = 0 THEN '→' ELSE '推' END,
       'user' || (n % 37),
       CASE WHEN n = 2500 THEN '這則很後面的推文提到颱風假' WHEN n % 50 = 7 THEN '圖 https://i.imgur.com/abcdefg.jpg' ELSE '第 ' || n || ' 樓的推文內容，測試用' END,
       to_char(now() - make_interval(mins => 3000 - n), 'MM/DD HH24:MI'), now(), now()
  FROM archive.articles a
  JOIN archive.boards b ON b.id = a.board_id
  CROSS JOIN LATERAL generate_series(0, CASE WHEN a.index_title LIKE '%台積電%' THEN 2999 ELSE 29 END) n;
SELECT count(*) AS articles FROM pub.articles;
