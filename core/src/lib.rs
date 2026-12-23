//! pintt-viewer 在瀏覽器裡跑的部分（編成 WebAssembly）：搜尋存在裝置上的文章。
//!
//! 讀者看過的文章存在自己的裝置（IndexedDB）。這裡把它們的標題、內文、推文放進記憶體，
//! 搜尋時直接比對文字，不經過伺服器：離線也能搜，打一個字就有結果。
//!
//! 做法刻意簡單：不建索引，每次搜尋把全部文字掃一遍。裝置上最多幾百篇、十幾 MB，
//! 掃一遍只要幾毫秒；中文不用斷詞，找到的一定是連續出現的字，也不必另外保存索引。
//!
//! 比對前先「正規化」：英文轉小寫、全形英數轉半形。每個字都對應成一個字（字數不變），
//! 所以回傳的位置（第幾個字）可以直接拿去原文取出前後文。

use serde::Serialize;
use wasm_bindgen::prelude::*;

/// 每篇推文最多放進來的字數（位元組）：幾千則推文的文章只搜前面這一段，記憶體才不會被少數幾篇佔滿
const MAX_PUSH_BYTES: usize = 200_000;
const MAX_BODY_BYTES: usize = 200_000;

struct Doc {
    key: String,
    title: String,
    body: String,
    pushes: String,
    /// 發文時間（秒）；分數相同時新的在前
    ts: f64,
}

#[derive(Serialize)]
struct Hit<'a> {
    key: &'a str,
    score: u32,
    /// 第一個關鍵字出現在哪裡："title"、"body"、"pushes"
    field: &'static str,
    /// 出現的位置與長度（第幾個字，不是位元組）
    at: usize,
    len: usize,
}

/// 存在裝置上的文章（只在記憶體）
#[wasm_bindgen]
#[derive(Default)]
pub struct Corpus {
    docs: Vec<Doc>,
}

/// 一個字的正規化：英文轉小寫、全形英數與符號轉半形、全形空白轉一般空白。一個字進、一個字出
fn fold(c: char) -> char {
    match c {
        'A'..='Z' => c.to_ascii_lowercase(),
        '\u{FF01}'..='\u{FF5E}' => {
            let half = char::from_u32(c as u32 - 0xFEE0).unwrap_or(c);
            half.to_ascii_lowercase()
        }
        '\u{3000}' => ' ',
        _ => c,
    }
}

/// 正規化；超過 max 位元組就在字的邊界截斷
fn normalize(s: &str, max: usize) -> String {
    let mut out = String::with_capacity(s.len().min(max));
    for c in s.chars() {
        if out.len() + 4 > max {
            break;
        }
        out.push(fold(c));
    }
    out
}

/// 把搜尋字串拆成關鍵字（用空白分開）；全部都要出現才算符合
fn terms(q: &str) -> Vec<String> {
    let mut v: Vec<String> = normalize(q, 400).split_whitespace().map(str::to_owned).collect();
    v.dedup();
    v.truncate(8);
    v
}

/// 出現幾次（最多數到 cap）
fn count(hay: &str, needle: &str, cap: u32) -> u32 {
    let mut n = 0;
    let mut from = 0;
    while n < cap {
        match hay[from..].find(needle) {
            Some(i) => {
                n += 1;
                from += i + needle.len();
            }
            None => break,
        }
    }
    n
}

#[wasm_bindgen]
impl Corpus {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Corpus {
        Corpus::default()
    }

    /// 加入一篇（同一個 key 已經有就換掉）
    pub fn add(&mut self, key: &str, title: &str, body: &str, pushes: &str, ts: f64) {
        let doc = Doc {
            key: key.to_owned(),
            title: normalize(title, 2_000),
            body: normalize(body, MAX_BODY_BYTES),
            pushes: normalize(pushes, MAX_PUSH_BYTES),
            ts,
        };
        match self.docs.iter_mut().find(|d| d.key == key) {
            Some(d) => *d = doc,
            None => self.docs.push(doc),
        }
    }

    pub fn remove(&mut self, key: &str) {
        self.docs.retain(|d| d.key != key);
    }

    pub fn clear(&mut self) {
        self.docs.clear();
    }

    pub fn has(&self, key: &str) -> bool {
        self.docs.iter().any(|d| d.key == key)
    }

    #[wasm_bindgen(getter)]
    pub fn len(&self) -> usize {
        self.docs.len()
    }

    /// 佔用的文字量（位元組），給「已保存」頁顯示
    #[wasm_bindgen(getter)]
    pub fn bytes(&self) -> usize {
        self.docs.iter().map(|d| d.title.len() + d.body.len() + d.pushes.len()).sum()
    }

    /// 搜尋：回傳 JSON 陣列（分數高的在前）。每個關鍵字都要出現在標題、內文或推文裡。
    /// 分數：標題出現最重要，其次內文，再來推文；出現越多次越高（有上限，長文不會無限加分）
    pub fn search(&self, q: &str, limit: usize) -> String {
        let terms = terms(q);
        if terms.is_empty() {
            return "[]".into();
        }
        let mut hits: Vec<(u32, f64, Hit)> = Vec::new();
        for d in &self.docs {
            let mut score = 0u32;
            let mut all = true;
            for t in &terms {
                let s = 20 * count(&d.title, t, 2) + 3 * count(&d.body, t, 5) + count(&d.pushes, t, 10);
                if s == 0 {
                    all = false;
                    break;
                }
                score += s;
            }
            if !all {
                continue;
            }
            // 前後文取第一個關鍵字：內文優先（標題本來就會顯示），沒有才看推文、標題
            let t0 = &terms[0];
            let (field, text) = if d.body.contains(t0.as_str()) {
                ("body", &d.body)
            } else if d.pushes.contains(t0.as_str()) {
                ("pushes", &d.pushes)
            } else {
                ("title", &d.title)
            };
            let byte = text.find(t0.as_str()).unwrap_or(0);
            let at = text[..byte].chars().count();
            hits.push((score, d.ts, Hit { key: &d.key, score, field, at, len: t0.chars().count() }));
        }
        hits.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.total_cmp(&a.1)));
        hits.truncate(limit.max(1));
        let out: Vec<&Hit> = hits.iter().map(|h| &h.2).collect();
        serde_json::to_string(&out).unwrap_or_else(|_| "[]".into())
    }
}

/// 把文字正規化（和搜尋用的規則相同）：畫面上標出關鍵字時用
#[wasm_bindgen]
pub fn fold_text(s: &str) -> String {
    normalize(s, usize::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn corpus() -> Corpus {
        let mut c = Corpus::new();
        c.add("Gossiping/M.1", "[問卦] iPhone 值得買嗎", "最近想換手機\n大家覺得 ＩＰＨＯＮＥ 好嗎", "推 買了不後悔\n噓 太貴", 100.0);
        c.add("Tech_Job/M.2", "[新聞] 台積電法說會", "台積電今天舉行法說會，營收創新高", "推 台積電神\n推 買手機", 200.0);
        c.add("Baseball/M.3", "[討論] 中職季後賽", "今天的比賽很精彩", "推 台積電贊助？", 300.0);
        c
    }

    fn keys(c: &Corpus, q: &str) -> Vec<String> {
        let v: serde_json::Value = serde_json::from_str(&c.search(q, 20)).unwrap();
        v.as_array().unwrap().iter().map(|h| h["key"].as_str().unwrap().to_owned()).collect()
    }

    #[test]
    fn finds_chinese_phrases_without_segmentation() {
        let c = corpus();
        assert_eq!(keys(&c, "法說會"), ["Tech_Job/M.2"]);
        // 一個字也找得到
        assert_eq!(keys(&c, "噓"), ["Gossiping/M.1"]);
        assert!(keys(&c, "沒有這個詞").is_empty());
    }

    #[test]
    fn title_outranks_body_and_pushes() {
        let c = corpus();
        // 標題有的排最前，只在推文出現的排最後
        assert_eq!(keys(&c, "台積電"), ["Tech_Job/M.2", "Baseball/M.3"]);
    }

    #[test]
    fn case_and_width_do_not_matter() {
        let c = corpus();
        assert_eq!(keys(&c, "IPHONE"), ["Gossiping/M.1"]);
        assert_eq!(keys(&c, "ｉｐｈｏｎｅ"), ["Gossiping/M.1"]);
    }

    #[test]
    fn every_term_must_match_somewhere() {
        let c = corpus();
        // 「手機」兩篇都有，加上「台積電」只剩一篇
        assert_eq!(keys(&c, "手機").len(), 2);
        assert_eq!(keys(&c, "手機 台積電"), ["Tech_Job/M.2"]);
        assert!(keys(&c, "手機 中職").is_empty());
        assert!(keys(&c, "   ").is_empty());
    }

    #[test]
    fn positions_are_in_characters_of_the_original_text() {
        let c = corpus();
        let v: serde_json::Value = serde_json::from_str(&c.search("iphone", 5)).unwrap();
        let h = &v[0];
        assert_eq!(h["field"], "body");
        let body: Vec<char> = "最近想換手機\n大家覺得 ＩＰＨＯＮＥ 好嗎".chars().collect();
        let at = h["at"].as_u64().unwrap() as usize;
        let len = h["len"].as_u64().unwrap() as usize;
        assert_eq!(body[at..at + len].iter().collect::<String>(), "ＩＰＨＯＮＥ");
    }

    #[test]
    fn add_replaces_and_remove_forgets() {
        let mut c = corpus();
        c.add("Baseball/M.3", "[討論] 改過的標題", "", "", 300.0);
        assert_eq!(c.len(), 3);
        assert!(keys(&c, "季後賽").is_empty());
        assert_eq!(keys(&c, "改過的標題"), ["Baseball/M.3"]);
        c.remove("Baseball/M.3");
        assert!(!c.has("Baseball/M.3"));
        assert!(keys(&c, "改過的標題").is_empty());
        c.clear();
        assert_eq!(c.len(), 0);
    }

    #[test]
    fn long_text_is_cut_on_a_character_boundary() {
        let mut c = Corpus::new();
        let long = "推".repeat(MAX_PUSH_BYTES);
        c.add("A/M.1", "t", "", &long, 1.0);
        assert!(c.bytes() <= MAX_PUSH_BYTES + 16);
        assert_eq!(keys(&c, "推"), ["A/M.1"]);
    }

    #[test]
    fn newer_first_when_scores_tie() {
        let mut c = Corpus::new();
        c.add("A/M.1", "颱風假", "", "", 1.0);
        c.add("A/M.2", "颱風假", "", "", 2.0);
        assert_eq!(keys(&c, "颱風假"), ["A/M.2", "A/M.1"]);
    }
}
