use crate::models::{EchoItem, EchoSubstat, OcrEchoResult};
use chrono::Utc;
use serde_json::Value;
use std::collections::HashSet;
use std::path::Path;
use std::sync::OnceLock;

const EMBEDDED_CATALOG_JSON: &str = include_str!("../../../src/shared/data/catalog.json");
const MAX_OCR_IMAGE_BYTES: u64 = 25 * 1024 * 1024;
const DEFAULT_SONATA_SET: &str = "浮星祛暗";

static SONATA_SETS: OnceLock<Vec<String>> = OnceLock::new();

/// English Global Sonata Set names mapped to canonical CN catalog names.
const EN_SONATA_ALIASES: &[(&str, &str)] = &[
    ("windward pilgrimage", "愿戴荣光之旅"),
    ("sierra gale", "啸谷长风"),
    ("havoc eclipse", "沉日劫明"),
    ("sun-sinking eclipse", "沉日劫明"),
    ("sunsinking eclipse", "沉日劫明"),
    ("celestial light", "浮星祛暗"),
    ("molten rift", "熔山裂谷"),
    ("freezing frost", "凝夜白霜"),
    ("void thunder", "彻空冥雷"),
    ("frosty resolve", "凌冽决断之心"),
    ("eternal radiance", "此间永驻之光"),
    ("midnight veil", "幽夜隐匿之帷"),
    ("tidebreaking courage", "无惧浪涛之勇"),
    ("gusts of welkin", "流云逝尽之空"),
    ("moonlit clouds", "轻云出月"),
    ("rejuvenating glow", "隐世回光"),
    ("flaming clawprint", "奔狼燎原之焰"),
    ("dream of the lost", "失序彼岸之梦"),
    ("crown of valor", "荣斗铸锋之冠"),
    ("law of harmony", "息界同调之律"),
    ("flamewing's shadow", "焚羽猎魔之影"),
    ("flamewings shadow", "焚羽猎魔之影"),
    ("thread of severed fate", "命理崩毁之弦"),
    ("pact of neonlight leap", "逆光跃彩之约"),
    ("halo of starry radiance", "星构寻辉之环"),
    ("trailblazing star", "长路启航之星"),
];

#[derive(Debug, Clone)]
pub struct ParsedOcrEcho {
    pub echo: EchoItem,
    pub confidence: f64,
    pub matched_sonata: bool,
    pub matched_cost: bool,
    pub matched_main_stat: bool,
    pub matched_substat_count: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StatKind {
    Fixed(&'static str),
    Atk,
    Hp,
    Def,
}

fn sonata_sets() -> &'static [String] {
    SONATA_SETS.get_or_init(|| {
        serde_json::from_str::<Value>(EMBEDDED_CATALOG_JSON)
            .ok()
            .and_then(|v| v.get("sonataSets").and_then(Value::as_array).cloned())
            .map(|arr| {
                arr.into_iter()
                    .filter_map(|v| v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string))
                    .collect()
            })
            .unwrap_or_default()
    })
}

fn is_cjk(c: char) -> bool {
    ('\u{4E00}'..='\u{9FFF}').contains(&c)
}

fn normalize_ocr_line(raw: &str) -> String {
    let mut mapped: Vec<char> = Vec::with_capacity(raw.len());
    for ch in raw.chars() {
        if ch == '\u{FEFF}' || ch == '\0' || (ch.is_control() && ch != '\t') {
            continue;
        }
        let c = match ch {
            '０'..='９' => char::from_u32('0' as u32 + (ch as u32 - '０' as u32)).unwrap_or(ch),
            'Ａ'..='Ｚ' => char::from_u32('A' as u32 + (ch as u32 - 'Ａ' as u32)).unwrap_or(ch),
            'ａ'..='ｚ' => char::from_u32('a' as u32 + (ch as u32 - 'ａ' as u32)).unwrap_or(ch),
            '％' => '%',
            '＋' => '+',
            '：' => ':',
            '．' | '。' => '.',
            '，' => ',',
            '\u{00A0}' | '\u{3000}' | '\t' => ' ',
            _ => ch,
        };
        mapped.push(c);
    }

    // Windows WinRT OcrEngine inserts spaces between CJK glyphs ("暴 击 伤 害" -> "暴击伤害"),
    // after "+" ("+ 25" -> "+25"), around "." ("1 8 . 6 %" -> "18.6%"), and inside digits ("1 50" -> "150").
    let mut out = String::with_capacity(mapped.len());
    let len = mapped.len();
    for i in 0..len {
        let c = mapped[i];
        if c == ' ' {
            let prev = out.chars().last();
            let next = mapped[i + 1..].iter().copied().find(|&x| x != ' ');
            let drop_space = match (prev, next) {
                (Some(p), Some(n)) if is_cjk(p) && is_cjk(n) => true,
                (Some('+'), Some(n)) if n.is_ascii_digit() => true,
                (Some(p), Some('.')) if p.is_ascii_digit() => true,
                (Some('.'), Some(n)) if n.is_ascii_digit() => true,
                (Some(p), Some(',')) if p.is_ascii_digit() => true,
                (Some(','), Some(n)) if n.is_ascii_digit() => true,
                (Some(p), Some('%')) if p.is_ascii_digit() => true,
                (Some(p), Some(n)) if p.is_ascii_digit() && n.is_ascii_digit() => true,
                _ => false,
            };
            if drop_space {
                continue;
            }
        }
        out.push(c);
    }
    out.trim().to_string()
}

fn norm_match_text(s: &str) -> String {
    s.chars()
        .filter(|c| !c.is_whitespace() && !matches!(c, '\'' | '’' | '-' | '_' | '·' | '・' | ':' | '.'))
        .flat_map(char::to_lowercase)
        .collect()
}

fn detect_sonata(lines: &[String]) -> Option<String> {
    let joined_norm = norm_match_text(&lines.join(" "));
    if joined_norm.is_empty() {
        return None;
    }
    for set_name in sonata_sets() {
        let n = norm_match_text(set_name);
        if !n.is_empty() && joined_norm.contains(&n) {
            return Some(set_name.clone());
        }
    }
    for &(alias, canonical) in EN_SONATA_ALIASES {
        let n = norm_match_text(alias);
        if !n.is_empty() && joined_norm.contains(&n) {
            return Some(canonical.to_string());
        }
    }
    None
}

fn parse_cost_token(s: &str) -> Option<u8> {
    match s.trim() {
        "1" => Some(1),
        "3" => Some(3),
        "4" => Some(4),
        _ => None,
    }
}

fn detect_cost(lines: &[String]) -> Option<u8> {
    for (idx, line) in lines.iter().enumerate() {
        let lower = line.to_ascii_lowercase();
        if let Some(pos) = lower.find("cost") {
            let after = &lower[pos + 4..];
            let digit_after = after
                .chars()
                .find(|c| !c.is_whitespace() && *c != ':' && *c != '-');
            if let Some(d) = digit_after.and_then(|c| parse_cost_token(&c.to_string())) {
                return Some(d);
            }
            let before = lower[..pos].trim_end();
            if let Some(d) = before.chars().last().and_then(|c| parse_cost_token(&c.to_string())) {
                return Some(d);
            }
            if let Some(next_line) = lines.get(idx + 1) {
                if let Some(d) = parse_cost_token(next_line) {
                    return Some(d);
                }
            }
        }
    }
    None
}

fn detect_level(lines: &[String]) -> u32 {
    for line in lines {
        let bytes = line.as_bytes();
        // Match "+25" / "+0" style level badge (not "+12.5%" stat values)
        for (i, &b) in bytes.iter().enumerate() {
            if b == b'+' {
                let rest = &line[i + 1..];
                let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
                let next_char = rest.chars().nth(digits.len());
                if !digits.is_empty() && !matches!(next_char, Some('.' | '%')) {
                    if let Ok(v) = digits.parse::<u32>() {
                        if v <= 25 {
                            return v;
                        }
                    }
                }
            }
        }
        let lower = line.to_ascii_lowercase();
        for prefix in ["lv.", "lv ", "等级:", "等级 "] {
            if let Some(pos) = lower.find(prefix) {
                let rest = lower[pos + prefix.len()..].trim_start();
                let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
                if let Ok(v) = digits.parse::<u32>() {
                    if v <= 25 {
                        return v;
                    }
                }
            }
        }
    }
    25
}

fn parse_number_in_str(s: &str) -> Option<(f64, bool)> {
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_digit() {
            let mut num = String::new();
            let mut seen_dot = false;
            let mut j = i;
            while j < chars.len() {
                let c = chars[j];
                if c.is_ascii_digit() {
                    num.push(c);
                } else if c == '.' && !seen_dot && j + 1 < chars.len() && chars[j + 1].is_ascii_digit() {
                    seen_dot = true;
                    num.push('.');
                } else if c == ',' && !seen_dot && j + 1 < chars.len() && chars[j + 1].is_ascii_digit() {
                    // Thousands separator like "2,280"
                } else {
                    break;
                }
                j += 1;
            }
            let mut k = j;
            while k < chars.len() && chars[k] == ' ' {
                k += 1;
            }
            let is_pct = k < chars.len() && chars[k] == '%';
            if let Ok(val) = num.parse::<f64>() {
                if val.is_finite() && val > 0.0 {
                    let cap = if is_pct { 200.0 } else { 10_000.0 };
                    if val <= cap {
                        return Some((val, is_pct));
                    }
                }
            }
            i = j;
            continue;
        }
        i += 1;
    }
    None
}

fn is_standalone_number_line(line: &str) -> Option<(f64, bool)> {
    let trimmed = line.trim().trim_start_matches('+').trim();
    if trimmed.is_empty() {
        return None;
    }
    let body = trimmed.strip_suffix('%').unwrap_or(trimmed).trim();
    let is_pct = trimmed.ends_with('%');
    if body.is_empty() || !body.chars().all(|c| c.is_ascii_digit() || c == '.' || c == ',') {
        return None;
    }
    let clean: String = body.chars().filter(|&c| c != ',').collect();
    let val = clean.parse::<f64>().ok()?;
    let cap = if is_pct { 200.0 } else { 10_000.0 };
    (val.is_finite() && val > 0.0 && val <= cap).then_some((val, is_pct))
}

fn has_ascii_word(haystack: &str, needle: &str) -> Option<usize> {
    let h_bytes = haystack.as_bytes();
    let n_len = needle.len();
    let mut start = 0;
    while let Some(rel) = haystack[start..].find(needle) {
        let pos = start + rel;
        let before_ok = pos == 0 || !h_bytes[pos - 1].is_ascii_alphanumeric();
        let after_idx = pos + n_len;
        let after_ok = after_idx >= h_bytes.len() || !h_bytes[after_idx].is_ascii_alphanumeric();
        if before_ok && after_ok {
            return Some(pos + n_len);
        }
        start = pos + 1;
    }
    None
}

fn match_stat_label(line: &str) -> Option<(StatKind, usize)> {
    let lower = line.to_ascii_lowercase();
    // Ordered most-specific first so "暴击伤害"/"Basic Attack DMG"/"ATK%" match before "暴击"/"ATK".
    const PATTERNS: &[(&str, StatKind, bool)] = &[
        // Elemental & Healing main stats (CN + EN)
        ("气动伤害加成", StatKind::Fixed("aero_dmg"), false),
        ("氣動傷害加成", StatKind::Fixed("aero_dmg"), false),
        ("aero dmg bonus", StatKind::Fixed("aero_dmg"), false),
        ("aero damage bonus", StatKind::Fixed("aero_dmg"), false),
        ("aero dmg", StatKind::Fixed("aero_dmg"), false),
        ("衍射伤害加成", StatKind::Fixed("spectro_dmg"), false),
        ("衍射傷害加成", StatKind::Fixed("spectro_dmg"), false),
        ("spectro dmg bonus", StatKind::Fixed("spectro_dmg"), false),
        ("spectro damage bonus", StatKind::Fixed("spectro_dmg"), false),
        ("spectro dmg", StatKind::Fixed("spectro_dmg"), false),
        ("湮灭伤害加成", StatKind::Fixed("havoc_dmg"), false),
        ("湮滅傷害加成", StatKind::Fixed("havoc_dmg"), false),
        ("havoc dmg bonus", StatKind::Fixed("havoc_dmg"), false),
        ("havoc damage bonus", StatKind::Fixed("havoc_dmg"), false),
        ("havoc dmg", StatKind::Fixed("havoc_dmg"), false),
        ("热熔伤害加成", StatKind::Fixed("fusion_dmg"), false),
        ("熱熔傷害加成", StatKind::Fixed("fusion_dmg"), false),
        ("fusion dmg bonus", StatKind::Fixed("fusion_dmg"), false),
        ("fusion damage bonus", StatKind::Fixed("fusion_dmg"), false),
        ("fusion dmg", StatKind::Fixed("fusion_dmg"), false),
        ("冷凝伤害加成", StatKind::Fixed("glacio_dmg"), false),
        ("冷凝傷害加成", StatKind::Fixed("glacio_dmg"), false),
        ("glacio dmg bonus", StatKind::Fixed("glacio_dmg"), false),
        ("glacio damage bonus", StatKind::Fixed("glacio_dmg"), false),
        ("glacio dmg", StatKind::Fixed("glacio_dmg"), false),
        ("导电伤害加成", StatKind::Fixed("electro_dmg"), false),
        ("導電傷害加成", StatKind::Fixed("electro_dmg"), false),
        ("electro dmg bonus", StatKind::Fixed("electro_dmg"), false),
        ("electro damage bonus", StatKind::Fixed("electro_dmg"), false),
        ("electro dmg", StatKind::Fixed("electro_dmg"), false),
        ("治疗效果加成", StatKind::Fixed("healing_bonus"), false),
        ("治療效果加成", StatKind::Fixed("healing_bonus"), false),
        ("healing bonus", StatKind::Fixed("healing_bonus"), false),
        // Skill-type DMG substats (CN + EN)
        ("普通攻击伤害加成", StatKind::Fixed("basic_dmg"), false),
        ("普攻伤害加成", StatKind::Fixed("basic_dmg"), false),
        ("普攻傷害加成", StatKind::Fixed("basic_dmg"), false),
        ("basic attack dmg bonus", StatKind::Fixed("basic_dmg"), false),
        ("basic attack dmg", StatKind::Fixed("basic_dmg"), false),
        ("basic atk dmg", StatKind::Fixed("basic_dmg"), false),
        ("basic dmg", StatKind::Fixed("basic_dmg"), false),
        ("重击伤害加成", StatKind::Fixed("heavy_dmg"), false),
        ("重擊傷害加成", StatKind::Fixed("heavy_dmg"), false),
        ("heavy attack dmg bonus", StatKind::Fixed("heavy_dmg"), false),
        ("heavy attack dmg", StatKind::Fixed("heavy_dmg"), false),
        ("heavy atk dmg", StatKind::Fixed("heavy_dmg"), false),
        ("heavy dmg", StatKind::Fixed("heavy_dmg"), false),
        ("共鸣技能伤害加成", StatKind::Fixed("skill_dmg"), false),
        ("共鳴技能傷害加成", StatKind::Fixed("skill_dmg"), false),
        ("resonance skill dmg bonus", StatKind::Fixed("skill_dmg"), false),
        ("resonance skill dmg", StatKind::Fixed("skill_dmg"), false),
        ("skill dmg bonus", StatKind::Fixed("skill_dmg"), false),
        ("skill dmg", StatKind::Fixed("skill_dmg"), false),
        ("共鸣解放伤害加成", StatKind::Fixed("liberation_dmg"), false),
        ("共鳴解放傷害加成", StatKind::Fixed("liberation_dmg"), false),
        ("resonance liberation dmg bonus", StatKind::Fixed("liberation_dmg"), false),
        ("resonance liberation dmg", StatKind::Fixed("liberation_dmg"), false),
        ("liberation dmg bonus", StatKind::Fixed("liberation_dmg"), false),
        ("liberation dmg", StatKind::Fixed("liberation_dmg"), false),
        // Crit & Energy Regen (CN + EN)
        ("暴击伤害", StatKind::Fixed("crit_dmg"), false),
        ("暴擊傷害", StatKind::Fixed("crit_dmg"), false),
        ("crit. dmg", StatKind::Fixed("crit_dmg"), false),
        ("crit, dmg", StatKind::Fixed("crit_dmg"), false),
        ("crit dmg", StatKind::Fixed("crit_dmg"), false),
        ("critical dmg", StatKind::Fixed("crit_dmg"), false),
        ("crit damage", StatKind::Fixed("crit_dmg"), false),
        ("暴击率", StatKind::Fixed("crit_rate"), false),
        ("暴擊率", StatKind::Fixed("crit_rate"), false),
        ("暴击", StatKind::Fixed("crit_rate"), false),
        ("暴擊", StatKind::Fixed("crit_rate"), false),
        ("crit. rate", StatKind::Fixed("crit_rate"), false),
        ("crit, rate", StatKind::Fixed("crit_rate"), false),
        ("crit rate", StatKind::Fixed("crit_rate"), false),
        ("critical rate", StatKind::Fixed("crit_rate"), false),
        ("共鸣效率", StatKind::Fixed("energy_regen"), false),
        ("共鳴效率", StatKind::Fixed("energy_regen"), false),
        ("energy regen", StatKind::Fixed("energy_regen"), false),
        ("energy recharge", StatKind::Fixed("energy_regen"), false),
        // Explicit % vs flat ATK/HP/DEF
        ("攻击百分比", StatKind::Fixed("atk_pct"), false),
        ("攻击%", StatKind::Fixed("atk_pct"), false),
        ("atk%", StatKind::Fixed("atk_pct"), false),
        ("固定攻击", StatKind::Fixed("atk_flat"), false),
        ("生命百分比", StatKind::Fixed("hp_pct"), false),
        ("生命%", StatKind::Fixed("hp_pct"), false),
        ("hp%", StatKind::Fixed("hp_pct"), false),
        ("固定生命", StatKind::Fixed("hp_flat"), false),
        ("防御百分比", StatKind::Fixed("def_pct"), false),
        ("防御%", StatKind::Fixed("def_pct"), false),
        ("def%", StatKind::Fixed("def_pct"), false),
        ("固定防御", StatKind::Fixed("def_flat"), false),
        // Generic ATK / HP / DEF (disambiguated by trailing `%` on value)
        ("攻击力", StatKind::Atk, false),
        ("攻击", StatKind::Atk, false),
        ("攻擊", StatKind::Atk, false),
        ("attack", StatKind::Atk, true),
        ("atk", StatKind::Atk, true),
        ("生命值", StatKind::Hp, false),
        ("生命", StatKind::Hp, false),
        ("health", StatKind::Hp, true),
        ("hp", StatKind::Hp, true),
        ("防御力", StatKind::Def, false),
        ("防御", StatKind::Def, false),
        ("防禦", StatKind::Def, false),
        ("defense", StatKind::Def, true),
        ("def", StatKind::Def, true),
    ];

    for &(pat, kind, word_boundary) in PATTERNS {
        if word_boundary {
            if let Some(end) = has_ascii_word(&lower, pat) {
                return Some((kind, end));
            }
        } else if let Some(pos) = lower.find(pat) {
            return Some((kind, pos + pat.len()));
        }
    }
    None
}

fn resolve_stat_key(kind: StatKind, is_pct: bool) -> &'static str {
    match kind {
        StatKind::Fixed(k) => k,
        StatKind::Atk => if is_pct { "atk_pct" } else { "atk_flat" },
        StatKind::Hp => if is_pct { "hp_pct" } else { "hp_flat" },
        StatKind::Def => if is_pct { "def_pct" } else { "def_flat" },
    }
}

fn is_valid_main_stat_key(k: &str) -> bool {
    matches!(
        k,
        "crit_rate"
            | "crit_dmg"
            | "atk_pct"
            | "hp_pct"
            | "def_pct"
            | "energy_regen"
            | "healing_bonus"
            | "aero_dmg"
            | "spectro_dmg"
            | "havoc_dmg"
            | "fusion_dmg"
            | "glacio_dmg"
            | "electro_dmg"
    )
}

fn is_valid_substat_key(k: &str) -> bool {
    matches!(
        k,
        "crit_rate"
            | "crit_dmg"
            | "atk_pct"
            | "atk_flat"
            | "hp_pct"
            | "hp_flat"
            | "def_pct"
            | "def_flat"
            | "energy_regen"
            | "basic_dmg"
            | "heavy_dmg"
            | "skill_dmg"
            | "liberation_dmg"
    )
}

fn infer_cost_from_stats(main_key: &str, fixed_second: Option<(&str, f64)>) -> u8 {
    if matches!(main_key, "crit_rate" | "crit_dmg" | "healing_bonus") {
        return 4;
    }
    if matches!(
        main_key,
        "aero_dmg" | "spectro_dmg" | "havoc_dmg" | "fusion_dmg" | "glacio_dmg" | "electro_dmg" | "energy_regen"
    ) {
        return 3;
    }
    if let Some((k, v)) = fixed_second {
        if k == "hp_flat" && v >= 600.0 {
            return 1;
        }
        if k == "atk_flat" && v >= 130.0 {
            return 4;
        }
        if k == "atk_flat" && v >= 70.0 {
            return 3;
        }
    }
    4
}

fn default_main_stat_value(key: &str) -> f64 {
    match key {
        "crit_rate" => 22.0,
        "crit_dmg" => 44.0,
        "energy_regen" => 32.0,
        "healing_bonus" => 26.4,
        "aero_dmg" | "spectro_dmg" | "havoc_dmg" | "fusion_dmg" | "glacio_dmg" | "electro_dmg" => 30.0,
        "hp_pct" => 22.8,
        "atk_pct" | "def_pct" => 18.0,
        _ => 22.0,
    }
}

fn extract_echo_name(lines: &[String], sonata_opt: Option<&str>, cost: u8) -> String {
    let sonata_norm = sonata_opt.map(norm_match_text).unwrap_or_default();
    for line in lines.iter().take(4) {
        let t = line.trim();
        let lower = t.to_ascii_lowercase();
        let char_count = t.chars().count();
        let has_cjk = t.chars().any(|c| ('\u{4E00}'..='\u{9FFF}').contains(&c));
        if (char_count == 0) || (!has_cjk && char_count < 2) || char_count > 28 {
            continue;
        }
        if lower.contains("cost")
            || lower.starts_with("lv")
            || lower.starts_with('+')
            || lower == "echo"
            || lower == "声骸"
            || lower == "主属性"
            || lower == "副属性"
            || lower.contains("main stat")
            || lower.contains("substat")
            || match_stat_label(t).is_some()
            || is_standalone_number_line(t).is_some()
        {
            continue;
        }
        if !sonata_norm.is_empty() && norm_match_text(t) == sonata_norm {
            continue;
        }
        if t.chars().any(|c| c.is_alphabetic() || ('\u{4E00}'..='\u{9FFF}').contains(&c)) {
            return t.to_string();
        }
    }
    format!("OCR 声骸 (COST {cost})")
}

/// Parses bilingual CN / EN Global OCR text from an Echo screenshot into a structured `EchoItem`.
/// Guaranteed panic-free on arbitrary Unicode input, with bounded `cost ∈ {1, 3, 4}`, `substats.len() <= 5`,
/// finite numeric values, and `0.0 <= confidence <= 1.0`.
pub fn parse_echo_ocr_text(raw_text: &str) -> ParsedOcrEcho {
    let lines: Vec<String> = raw_text
        .lines()
        .map(normalize_ocr_line)
        .filter(|s| !s.is_empty())
        .collect();

    let detected_sonata = detect_sonata(&lines);
    let detected_cost = detect_cost(&lines);
    let level = detect_level(&lines);

    // Extract all (stat_key, value, is_pct) pairs in top-to-bottom visual order
    let mut extracted: Vec<(&'static str, f64, bool)> = Vec::new();
    let mut i = 0;
    while i < lines.len() {
        if let Some((kind, after_idx)) = match_stat_label(&lines[i]) {
            let tail = lines[i].get(after_idx..).unwrap_or("");
            if let Some((val, is_pct)) = parse_number_in_str(tail) {
                extracted.push((resolve_stat_key(kind, is_pct), val, is_pct));
            } else if let Some(next_line) = lines.get(i + 1) {
                if let Some((val, is_pct)) = is_standalone_number_line(next_line) {
                    extracted.push((resolve_stat_key(kind, is_pct), val, is_pct));
                    i += 1;
                }
            }
        }
        i += 1;
    }

    // Split primary main stat, optional fixed secondary flat main stat, and up to 5 substats
    let main_pos = extracted.iter().position(|(k, _, _)| is_valid_main_stat_key(k));
    let (main_stat_key, main_stat_value, matched_main_stat) = match main_pos {
        Some(idx) => {
            let (k, v, _) = extracted[idx];
            (k.to_string(), v, true)
        }
        None => ("crit_rate".to_string(), default_main_stat_value("crit_rate"), false),
    };

    let mut fixed_second: Option<(&'static str, f64)> = None;
    let mut substats: Vec<EchoSubstat> = Vec::with_capacity(5);
    let mut seen_sub_keys: HashSet<&'static str> = HashSet::new();

    if let Some(m_idx) = main_pos {
        let mut cursor = m_idx + 1;
        if let Some(&(k, v, _)) = extracted.get(cursor) {
            let remaining_after = extracted
                .get(cursor + 1..)
                .map(|sl| sl.iter().filter(|(sk, _, _)| is_valid_substat_key(sk)).count())
                .unwrap_or(0);
            let is_fixed_atk = k == "atk_flat" && (v >= 65.0 || remaining_after >= 5);
            let is_fixed_hp = k == "hp_flat" && (v >= 600.0 || remaining_after >= 5);
            if is_fixed_atk || is_fixed_hp {
                fixed_second = Some((k, v));
                cursor += 1;
            }
        }
        for &(k, v, _) in extracted.get(cursor..).unwrap_or(&[]) {
            if substats.len() >= 5 {
                break;
            }
            if is_valid_substat_key(k) && v.is_finite() && v > 0.0 && seen_sub_keys.insert(k) {
                substats.push(EchoSubstat {
                    key: k.to_string(),
                    value: (v * 100.0).round() / 100.0,
                });
            }
        }
    } else {
        for &(k, v, _) in &extracted {
            if substats.len() >= 5 {
                break;
            }
            if is_valid_substat_key(k) && v.is_finite() && v > 0.0 && seen_sub_keys.insert(k) {
                substats.push(EchoSubstat {
                    key: k.to_string(),
                    value: (v * 100.0).round() / 100.0,
                });
            }
        }
    }

    let cost = match detected_cost.unwrap_or_else(|| infer_cost_from_stats(&main_stat_key, fixed_second)) {
        1 => 1,
        3 => 3,
        _ => 4,
    };
    let sonata_set = detected_sonata.clone().unwrap_or_else(|| DEFAULT_SONATA_SET.to_string());
    let name = extract_echo_name(&lines, detected_sonata.as_deref(), cost);

    let matched_sonata = detected_sonata.is_some();
    let matched_cost = detected_cost.is_some();
    let matched_substat_count = substats.len();

    let raw_conf = (if matched_main_stat { 0.30 } else { 0.0 })
        + (if matched_cost { 0.15 } else { 0.0 })
        + (if matched_sonata { 0.15 } else { 0.0 })
        + (matched_substat_count.min(5) as f64) * 0.08;
    let confidence = ((raw_conf.clamp(0.0, 1.0)) * 100.0).round() / 100.0;

    let echo = EchoItem {
        id: format!("ocr_{}", Utc::now().timestamp_millis()),
        name,
        cost,
        level: level.min(25),
        sonata_set,
        main_stat_key,
        main_stat_value: (main_stat_value * 100.0).round() / 100.0,
        substats,
        equipped_by: None,
        slot_index: None,
        locked: None,
        note: Some("ocr".to_string()),
    };

    ParsedOcrEcho {
        echo,
        confidence,
        matched_sonata,
        matched_cost,
        matched_main_stat,
        matched_substat_count,
    }
}

#[cfg(windows)]
const WINRT_OCR_PS_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$imgPath = $env:SOLIS_OCR_IMAGE_PATH
if (-not $imgPath -or -not (Test-Path -LiteralPath $imgPath)) { Write-Error 'ERR:FILE_NOT_FOUND'; exit 2 }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.FileAccessMode, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await-WinRT($op, $resultType) {
    $netTask = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) {
    foreach ($tag in @('zh-Hans-CN', 'zh-CN', 'en-US', 'en-GB')) {
        $lang = [Windows.Globalization.Language]::new($tag)
        if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($lang)) {
            $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
            if ($null -ne $engine) { break }
        }
    }
}
if ($null -eq $engine) { Write-Error 'ERR:NO_LANG_PACK'; exit 3 }
$fullPath = [System.IO.Path]::GetFullPath($imgPath)
$storageFile = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPath)) ([Windows.Storage.StorageFile])
$stream = Await-WinRT ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
    $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
        $ocrResult = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        ($ocrResult.Lines | ForEach-Object { $_.Text }) -join "`n" | Write-Output
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
    }
} finally {
    if ($stream) { $stream.Dispose() }
}
"#;

#[cfg(windows)]
fn run_windows_native_ocr(image_path: &Path) -> Result<String, String> {
    use base64::Engine;
    use std::io::Read;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const OCR_TIMEOUT: Duration = Duration::from_secs(20);

    let utf16_bytes: Vec<u8> = WINRT_OCR_PS_SCRIPT
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    let encoded_cmd = base64::engine::general_purpose::STANDARD.encode(utf16_bytes);

    let mut child = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-EncodedCommand",
            &encoded_cmd,
        ])
        .env("SOLIS_OCR_IMAGE_PATH", image_path)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("无法启动 Windows 原生 OCR 引擎：{e}"))?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let out_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut r) = stdout_pipe {
            let _ = r.read_to_end(&mut buf);
        }
        buf
    });
    let err_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut r) = stderr_pipe {
            let _ = r.read_to_end(&mut buf);
        }
        buf
    });

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st,
            Ok(None) => {
                if started.elapsed() >= OCR_TIMEOUT {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = out_handle.join();
                    let _ = err_handle.join();
                    return Err("Windows OCR 识别超时（超过 20 秒），请裁剪声骸面板截图后重试。".into());
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = out_handle.join();
                let _ = err_handle.join();
                return Err(format!("等待 Windows OCR 进程失败：{e}"));
            }
        }
    };

    let stdout_bytes = out_handle.join().unwrap_or_default();
    let stderr_bytes = err_handle.join().unwrap_or_default();
    let stdout = String::from_utf8_lossy(&stdout_bytes).trim().to_string();
    let stderr = String::from_utf8_lossy(&stderr_bytes);

    if !status.success() {
        if stderr.contains("ERR:NO_LANG_PACK") {
            return Err("未检测到 Windows OCR 语言包，请在系统「设置 -> 时间和语言」安装简体中文或英文语言包后重试。".into());
        }
        if stderr.contains("ERR:FILE_NOT_FOUND") {
            return Err("所选截图文件不存在或无法读取。".into());
        }
        return Err("Windows 原生 OCR 识别失败，请确保截图清晰且为 PNG/JPG/WEBP/BMP 格式。".into());
    }
    Ok(stdout)
}

#[cfg(not(windows))]
fn run_windows_native_ocr(_image_path: &Path) -> Result<String, String> {
    Err("当前系统不支持 Windows 原生 WinRT OCR 截图识别，请使用手动录入或库街区同步。".into())
}

/// Runs zero-dependency Windows native WinRT OCR on an Echo screenshot and parses CN/EN stats into an `EchoItem`.
pub fn ocr_echo_from_image(image_path: &Path) -> OcrEchoResult {
    let meta = match std::fs::metadata(image_path) {
        Ok(m) if m.is_file() => m,
        _ => return OcrEchoResult::err("无法读取所选截图文件，请重新选择有效的图片。"),
    };
    if meta.len() == 0 || meta.len() > MAX_OCR_IMAGE_BYTES {
        return OcrEchoResult::err("截图文件为空或超过 25MB 限制，请裁剪后重试。");
    }

    let raw_text = match run_windows_native_ocr(image_path) {
        Ok(t) => t,
        Err(msg) => return OcrEchoResult::err(msg),
    };
    if raw_text.trim().is_empty() {
        return OcrEchoResult {
            success: false,
            message: "未在截图中识别到文字，请截取清晰的声骸属性详情面板后重试。".into(),
            raw_text: Some(raw_text),
            echo: None,
            confidence: Some(0.0),
        };
    }

    let parsed = parse_echo_ocr_text(&raw_text);
    if !parsed.matched_main_stat && parsed.matched_substat_count == 0 {
        return OcrEchoResult {
            success: false,
            message: "已识别图片文字但未检测到声骸主/副词条，请确认截图包含完整属性面板。".into(),
            raw_text: Some(raw_text),
            echo: Some(parsed.echo),
            confidence: Some(parsed.confidence),
        };
    }

    OcrEchoResult {
        success: true,
        message: format!(
            "OCR 识别成功：COST {} · {} · {} 条副词条（置信度 {:.0}%）",
            parsed.echo.cost,
            parsed.echo.sonata_set,
            parsed.matched_substat_count,
            parsed.confidence * 100.0
        ),
        raw_text: Some(raw_text),
        echo: Some(parsed.echo),
        confidence: Some(parsed.confidence),
    }
}
