use crate::connectors::catalog::{match_resonator_global, norm_resonator_name, CatalogEntry, CatalogStore};
use crate::http::{is_network_error, is_timeout_error, parse_json_field, strip_bom, HttpClients, CHROME_UA};
use crate::models::{
    EchoItem, EchoSubstat, KuroBbsStatus, KuroLoginResult, KuroSmsResult, KuroSyncResult,
    KuroWidgetResponse, KuroWidgetSummary, ResonatorBuild, SyncedResonatorSummary, UidProfile,
};
use crate::storage::{now_iso, random_hex_20, CredentialVault};
use chrono::{Datelike, DateTime, Duration as ChronoDuration, SecondsFormat, Utc};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, CONTENT_TYPE, ORIGIN, REFERER, USER_AGENT};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

pub const KURO_API_BASE: &str = "https://api.kurobbs.com";
const DEFAULT_CN_SERVER_ID: &str = "76402e5b20be2c39f095a152090afddc";
const MAX_SAFE_TS_MS: f64 = 8.64e15;

static FALLBACK_DEV_CODE: OnceLock<String> = OnceLock::new();

fn map_substat(label: &str, has_pct: bool) -> Option<&'static str> {
    if has_pct {
        match label { "攻击" => return Some("atk_pct"), "生命" => return Some("hp_pct"), "防御" => return Some("def_pct"), _ => {} }
    }
    match label {
        "暴击" | "暴击率" => Some("crit_rate"), "暴击伤害" => Some("crit_dmg"),
        "攻击百分比" | "攻击%" => Some("atk_pct"), "攻击" => Some("atk_flat"),
        "生命百分比" | "生命%" => Some("hp_pct"), "生命" => Some("hp_flat"),
        "防御百分比" | "防御%" => Some("def_pct"), "防御" => Some("def_flat"),
        "共鸣效率" => Some("energy_regen"), "普攻伤害加成" => Some("basic_dmg"),
        "重击伤害加成" => Some("heavy_dmg"), "共鸣技能伤害加成" => Some("skill_dmg"),
        "共鸣解放伤害加成" => Some("liberation_dmg"), _ => None,
    }
}

fn map_mainstat(label: &str) -> &'static str {
    match label {
        "暴击" | "暴击率" => "crit_rate", "暴击伤害" => "crit_dmg", "攻击" => "atk_pct",
        "生命" => "hp_pct", "防御" => "def_pct", "共鸣效率" => "energy_regen",
        "治疗效果加成" => "healing_bonus", "气动伤害加成" => "aero_dmg", "衍射伤害加成" => "spectro_dmg",
        "湮灭伤害加成" => "havoc_dmg", "热熔伤害加成" => "fusion_dmg", "冷凝伤害加成" => "glacio_dmg",
        "导电伤害加成" => "electro_dmg", _ => "crit_rate",
    }
}

fn to_f64(raw: Option<&Value>, fallback: f64) -> f64 {
    match raw {
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => {
            let clean: String = s.trim().chars().filter(|c| !matches!(c, '%' | ',' | '+')).collect();
            clean.parse::<f64>().ok()
        }
        _ => None,
    }
    .filter(|x| x.is_finite())
    .unwrap_or(fallback)
}

fn to_u32(raw: Option<&Value>, fallback: u32) -> u32 {
    let v = to_f64(raw, fallback as f64);
    if v.is_finite() && v >= 0.0 { v.round().min(u32::MAX as f64) as u32 } else { fallback }
}

fn val_str(v: Option<&Value>) -> Option<String> {
    match v {
        Some(Value::String(s)) => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

/// Strips accidental wrapping quotes or `Bearer ` prefix from captured tokens.
pub fn sanitize_kuro_token(raw: &str) -> String {
    let stripped = raw.trim().trim_matches('"').trim();
    let no_bearer = stripped
        .strip_prefix("Bearer ")
        .or_else(|| stripped.strip_prefix("bearer "))
        .or_else(|| stripped.strip_prefix("BEARER "))
        .unwrap_or(stripped);
    no_bearer.trim().to_string()
}

/// Rejects sentinel/garbage tokens (`null`, `undefined`, `bearer null*`, `bearer undefined*`, `<16` chars).
pub fn is_valid_captured_token(val: &str) -> bool {
    let raw_trim = val.trim();
    let raw_l = raw_trim.to_ascii_lowercase();
    if raw_l == "null" || raw_l == "undefined" || raw_l.starts_with("bearer null") || raw_l.starts_with("bearer undefined") {
        return false;
    }
    let clean = sanitize_kuro_token(val);
    if clean.chars().count() < 16 {
        return false;
    }
    let l = clean.to_ascii_lowercase();
    l != "null" && l != "undefined" && !l.starts_with("bearer null") && !l.starts_with("bearer undefined")
}

/// Idempotently merges KuroBBS synced echoes/builds, replacing only `kuro_*` echoes of synced resonators
/// that actually carried fresh echo data (so H5 calculator syncs without echoes never wipe existing echoes or equipped slots).
pub fn apply_kuro_sync_to_profile(profile: &UidProfile, res: &KuroSyncResult) -> UidProfile {
    let synced_with_echoes: HashSet<&str> = res
        .imported_echoes
        .iter()
        .filter_map(|e| e.equipped_by.as_deref())
        .chain(
            res.imported_builds
                .iter()
                .filter(|(_, b)| b.equipped_echo_ids.iter().any(Option::is_some))
                .map(|(k, _)| k.as_str()),
        )
        .collect();
    let mut next = profile.clone();
    let mut echoes = res.imported_echoes.clone();
    echoes.extend(profile.echo_inventory.iter().filter(|e| {
        !(e.id.starts_with("kuro_") && e.equipped_by.as_deref().map(|id| synced_with_echoes.contains(id)).unwrap_or(false))
    }).cloned());
    next.echo_inventory = echoes;
    for (k, v) in &res.imported_builds {
        let mut merged = v.clone();
        if merged.equipped_echo_ids.iter().all(Option::is_none) {
            if let Some(prev) = profile.builds.get(k) {
                merged.equipped_echo_ids = prev.equipped_echo_ids.clone();
                if merged.custom_weights.is_none() {
                    merged.custom_weights = prev.custom_weights.clone();
                }
                if merged.weapon_crit_rate_bonus.is_none() {
                    merged.weapon_crit_rate_bonus = prev.weapon_crit_rate_bonus;
                }
                if merged.weapon_crit_dmg_bonus.is_none() {
                    merged.weapon_crit_dmg_bonus = prev.weapon_crit_dmg_bonus;
                }
                if merged.weapon_er_bonus.is_none() {
                    merged.weapon_er_bonus = prev.weapon_er_bonus;
                }
                if merged.set_crit_rate_bonus.is_none() {
                    merged.set_crit_rate_bonus = prev.set_crit_rate_bonus;
                }
            }
        }
        next.builds.insert(k.clone(), merged);
    }
    if res.synced_resonators.is_some() {
        next.synced_resonators = res.synced_resonators.clone();
    }
    next
}

const HINT_10901: &str = "（建议点击「网页一键登录」重新捕获与设备指纹匹配的会话，或关闭第三方加速器后重试）";

fn with_10901_hint(msg: String, is_10901: bool) -> String {
    if (is_10901 || msg.contains("10901")) && !msg.contains("设备指纹") {
        format!("{msg}{HINT_10901}")
    } else {
        msg
    }
}

fn format_short_err(res: &ApiRes) -> String {
    if res.ok {
        match (res.code, res.msg.as_deref().map(str::trim).filter(|s| !s.is_empty())) {
            (Some(c), Some(m)) => format!("{c}:{m}"),
            (Some(c), None) => c.to_string(),
            (None, Some(m)) => m.to_string(),
            (None, None) => format!("HTTP {}", res.http_status),
        }
    } else {
        match res.msg.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(m) => format!("HTTP {}:{m}", res.http_status),
            None => format!("HTTP {}", res.http_status),
        }
    }
}

fn classify_api_error(code: Option<i64>, msg: Option<&str>, http_status: Option<u16>) -> String {
    let m = msg.unwrap_or("");
    let ml = m.to_ascii_lowercase();
    if matches!(http_status, Some(401 | 403)) || matches!(code, Some(220 | 221 | 401)) {
        return "库街区登录凭证已过期，请点击「网页一键登录」重新获取 Token。".into();
    }
    if http_status == Some(429) || code == Some(429) || m.contains("频繁") || m.contains("限流") || ml.contains("rate") {
        return "库街区请求过于频繁，请等待片刻后再重试。".into();
    }
    if !m.is_empty() && (["登录", "失效", "过期", "未认证"].iter().any(|k| m.contains(k)) || ml.contains("token")) {
        return "库街区登录状态已失效，请重新登录后再试。".into();
    }
    if !m.is_empty() && (["风控", "验证", "安全"].iter().any(|k| m.contains(k)) || ml.contains("captcha")) {
        return "触发库街区安全校验，建议稍后重试或使用离线 JSON 导入。".into();
    }
    if let Some(st) = http_status {
        if st >= 500 { return format!("库街区服务器暂时不可用 (HTTP {st})，请稍后重试。"); }
        if st >= 400 { return format!("库街区接口返回 HTTP {st}，请检查网络或重新登录。"); }
    }
    let cl = code.map(|c| c.to_string()).unwrap_or_else(|| "ERR".into());
    let base = if !m.is_empty() { format!("库街区返回 ({cl})：{m}") } else { format!("库街区接口返回异常 ({cl})，请重新登录后重试。") };
    with_10901_hint(base, code == Some(10901))
}

fn classify_fetch_err(err: &reqwest::Error, ctx: &str) -> String {
    if is_timeout_error(err) { format!("{ctx}超时，请检查网络连接或关闭异常代理后重试。") }
    else if is_network_error(err) { "无法连接库街区服务器，请检查网络连接后重试。".into() }
    else { format!("{ctx}失败，请稍后重试或使用离线 JSON 导入。") }
}

fn fail_widget(uid: Option<String>, message: impl Into<String>) -> KuroWidgetResponse {
    KuroWidgetResponse { success: false, message: message.into(), uid, profile_created: None, widget: None }
}

fn fail_sync(uid: Option<String>, role_name: Option<String>, message: impl Into<String>) -> KuroSyncResult {
    KuroSyncResult {
        success: false, message: message.into(), uid, role_name,
        imported_echoes: Vec::new(), imported_builds: HashMap::new(), synced_resonators: None, raw_role_count: None,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KuroSource { H5, Ios, Android }
impl KuroSource {
    pub fn as_str(&self) -> &'static str {
        match self { Self::H5 => "h5", Self::Ios => "ios", Self::Android => "android" }
    }
}

struct ApiRes { ok: bool, http_status: u16, code: Option<i64>, msg: Option<String>, data: Option<Value> }
struct BoundRole { role_id: String, server_id: String, role_name: Option<String>, user_id: Option<String>, game_level: Option<u32> }

fn build_rolebox_form<'a>(role: &'a BoundRole, extra: &[(&'a str, &'a str)]) -> Vec<(&'a str, &'a str)> {
    let mut form = Vec::with_capacity(4 + extra.len());
    form.push(("gameId", "3"));
    form.push(("serverId", role.server_id.as_str()));
    form.push(("roleId", role.role_id.as_str()));
    if let Some(uid) = role.user_id.as_deref().filter(|s| !s.is_empty()) {
        form.push(("userId", uid));
    }
    form.extend_from_slice(extra);
    form
}

fn resolve_dev_code(dev_code: Option<&str>) -> String {
    if let Some(c) = dev_code.map(str::trim).filter(|s| !s.is_empty() && !s.to_ascii_uppercase().starts_with("SOLIS")) {
        return c.to_string();
    }
    FALLBACK_DEV_CODE.get_or_init(random_hex_20).clone()
}

fn put_hdr(map: &mut HeaderMap, key: &'static str, val: &str) {
    if let (Ok(k), Ok(v)) = (HeaderName::from_bytes(key.as_bytes()), HeaderValue::from_str(val)) {
        map.insert(k, v);
    }
}

const SRC_H5_FIRST: &[KuroSource] = &[KuroSource::H5, KuroSource::Ios, KuroSource::Android];
const SRC_IOS_FIRST: &[KuroSource] = &[KuroSource::Ios, KuroSource::Android, KuroSource::H5];
const SRC_IOS_ONLY: &[KuroSource] = &[KuroSource::Ios];

fn preferred_sources(saved_source: Option<&str>) -> &'static [KuroSource] {
    match saved_source.map(str::trim) {
        Some("ios" | "android") => SRC_IOS_FIRST,
        _ => SRC_H5_FIRST,
    }
}

/// Normalizes Chinese mainland mobile inputs (strips spaces, `-`, `()`, leading `+86`/`86` prefix).
pub fn normalize_cn_mobile(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && !matches!(c, '-' | '(' | ')' | '（' | '）'))
        .collect();
    let stripped = cleaned
        .strip_prefix("+86")
        .or_else(|| cleaned.strip_prefix("0086"))
        .or_else(|| {
            if cleaned.len() == 13 && cleaned.starts_with("861") {
                cleaned.strip_prefix("86")
            } else {
                None
            }
        })
        .unwrap_or(&cleaned);
    (stripped.len() == 11 && stripped.starts_with('1') && stripped.bytes().all(|b| b.is_ascii_digit()))
        .then(|| stripped.to_string())
}

pub struct KuroBbsConnector;

impl KuroBbsConnector {
    pub fn get_status(&self, vault: &CredentialVault) -> KuroBbsStatus {
        let c = vault.get_kuro_credentials();
        let has_token = c.kuro_bbs_token.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false);
        let is_app = matches!(c.kuro_bbs_source.as_deref(), Some("ios" | "android"));
        let token_mode = has_token.then(|| if is_app { "app".into() } else { "h5".into() });
        let note = if has_token {
            if is_app {
                "已启用库街区 App 模式（Windows DPAPI 本地加密），支持完整声骸与副词条直拉。"
            } else {
                "Token 已通过 Windows DPAPI 加密保存于本地（网页模式；改用手机号验证码登录可解锁声骸副词条直拉）。"
            }
        } else {
            "尚未绑定库街区 Token；推荐使用手机号验证码登录以解锁完整声骸副词条同步。"
        };
        KuroBbsStatus {
            has_token,
            token_mode,
            bound_uid: c.kuro_bbs_uid,
            last_sync_at: c.last_sync_at,
            endpoint: KURO_API_BASE.into(),
            note: note.into(),
        }
    }

    pub fn save_token(&self, vault: &CredentialVault, token: &str, dev_code: Option<&str>, uid: Option<&str>) -> KuroBbsStatus {
        let _ = vault.save_kuro_credentials(token, dev_code, uid);
        self.get_status(vault)
    }

    pub fn clear_token(&self, vault: &CredentialVault) -> KuroBbsStatus {
        vault.clear_kuro_credentials();
        self.get_status(vault)
    }

    pub async fn send_sms_code(
        &self,
        http: &HttpClients,
        mobile: &str,
        dev_code: Option<&str>,
        gee_test_data: Option<&str>,
    ) -> KuroSmsResult {
        self.send_sms_code_with_base(http, mobile, dev_code, gee_test_data, KURO_API_BASE)
            .await
    }

    pub async fn send_sms_code_with_base(
        &self,
        http: &HttpClients,
        mobile: &str,
        dev_code: Option<&str>,
        gee_test_data: Option<&str>,
        api_base: &str,
    ) -> KuroSmsResult {
        let Some(phone) = normalize_cn_mobile(mobile) else {
            return KuroSmsResult {
                success: false,
                need_gee_test: false,
                dev_code: None,
                message: "请输入有效的 11 位中国大陆手机号。".into(),
            };
        };
        let dc = resolve_dev_code(dev_code);
        let gt = gee_test_data.unwrap_or("").trim();
        let form = [("mobile", phone.as_str()), ("geeTestData", gt)];
        match self
            .post_api(http, api_base, "/user/getSmsCode", &form, "", Some(&dc), None, 15, SRC_IOS_ONLY)
            .await
        {
            Ok(res) if res.ok && res.code == Some(200) => {
                let need_gt = parse_json_field(res.data.as_ref())
                    .and_then(|d| d.get("geeTest").and_then(Value::as_bool))
                    .unwrap_or(false);
                if need_gt {
                    KuroSmsResult {
                        success: false,
                        need_gee_test: true,
                        dev_code: Some(dc),
                        message: "请完成极验滑块安全验证以发送短信验证码".into(),
                    }
                } else {
                    KuroSmsResult {
                        success: true,
                        need_gee_test: false,
                        dev_code: Some(dc),
                        message: "短信验证码已发送，请查收并输入 6 位验证码。".into(),
                    }
                }
            }
            Ok(res) => {
                let msg = if !res.ok {
                    classify_api_error(None, res.msg.as_deref(), Some(res.http_status))
                } else {
                    classify_api_error(res.code, res.msg.as_deref(), None)
                };
                KuroSmsResult {
                    success: false,
                    need_gee_test: false,
                    dev_code: Some(dc),
                    message: msg,
                }
            }
            Err(e) => KuroSmsResult {
                success: false,
                need_gee_test: false,
                dev_code: Some(dc),
                message: classify_fetch_err(&e, "发送短信验证码"),
            },
        }
    }

    pub async fn login_with_sms_code(
        &self,
        http: &HttpClients,
        vault: &CredentialVault,
        mobile: &str,
        code: &str,
        dev_code: Option<&str>,
        uid: Option<&str>,
    ) -> KuroLoginResult {
        self.login_with_sms_code_with_base(http, vault, mobile, code, dev_code, uid, KURO_API_BASE)
            .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn login_with_sms_code_with_base(
        &self,
        http: &HttpClients,
        vault: &CredentialVault,
        mobile: &str,
        code: &str,
        dev_code: Option<&str>,
        uid: Option<&str>,
        api_base: &str,
    ) -> KuroLoginResult {
        let Some(phone) = normalize_cn_mobile(mobile) else {
            return KuroLoginResult::err("请输入有效的 11 位中国大陆手机号。");
        };
        let sms = code.trim();
        if !(4..=8).contains(&sms.len()) || !sms.chars().all(|c| c.is_ascii_digit()) {
            return KuroLoginResult::err("请输入 4–8 位数字短信验证码。");
        }
        let dc = resolve_dev_code(dev_code);
        let form = [("mobile", phone.as_str()), ("code", sms), ("devCode", dc.as_str())];
        match self
            .post_api(http, api_base, "/user/sdkLogin", &form, "", Some(&dc), None, 15, SRC_IOS_ONLY)
            .await
        {
            Ok(res) if res.ok && res.code == Some(200) => {
                let data = parse_json_field(res.data.as_ref());
                let token = data
                    .as_ref()
                    .and_then(|d| d.get("token").and_then(Value::as_str))
                    .map(sanitize_kuro_token)
                    .filter(|t| is_valid_captured_token(t));
                let Some(tok) = token else {
                    return KuroLoginResult::err("库街区登录响应缺少有效 Token，请重新获取验证码后再试。");
                };
                let user_id = data
                    .as_ref()
                    .and_then(|d| val_str(d.get("userId")))
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                if let Err(e) = vault.save_kuro_session_with_source(
                    &tok,
                    Some(&dc),
                    uid,
                    user_id.as_deref(),
                    None,
                    Some("ios"),
                ) {
                    return KuroLoginResult::err(format!("保存加密凭证失败：{e}"));
                }
                KuroLoginResult {
                    success: true,
                    has_token: Some(true),
                    message: "库街区 App 模式登录成功（已解锁声骸副词条直拉），正在自动同步...".into(),
                }
            }
            Ok(res) => {
                let msg = if !res.ok {
                    classify_api_error(None, res.msg.as_deref(), Some(res.http_status))
                } else {
                    classify_api_error(res.code, res.msg.as_deref(), None)
                };
                KuroLoginResult::err(msg)
            }
            Err(e) => KuroLoginResult::err(classify_fetch_err(&e, "库街区验证码登录")),
        }
    }

    /// Pure source-isolated headers: `ios`/`android` omit `Origin`/`Referer`; `devCode`/`did` are 40-char hex, never `SOLIS-*`.
    pub fn build_headers(&self, token: &str, dev_code: Option<&str>, bat: Option<&str>, source: KuroSource) -> HeaderMap {
        self.build_headers_for_endpoint(token, dev_code, bat, source, "/user/role/findRoleList")
    }

    /// Endpoint-aware source headers: `/aki/roleBox/*` H5 requests use `https://web-static.kurobbs.com`,
    /// `/user/*`, `/gamer/*`, `/aki/calculator/*` H5 requests use `https://www.kurobbs.com`, and `ios`/`android` use app version `3.5.0` with no web Origin/Referer.
    pub fn build_headers_for_endpoint(
        &self, token: &str, dev_code: Option<&str>, bat: Option<&str>, source: KuroSource, endpoint: &str,
    ) -> HeaderMap {
        let dc = resolve_dev_code(dev_code);
        let clean_tok = sanitize_kuro_token(token);
        let mut h = HeaderMap::new();
        put_hdr(&mut h, "source", source.as_str());
        if !clean_tok.is_empty() {
            put_hdr(&mut h, "token", &clean_tok);
        }
        put_hdr(&mut h, "devcode", &dc);
        put_hdr(&mut h, "did", &dc);
        if let Some(b) = bat.map(str::trim).filter(|s| !s.is_empty()) {
            put_hdr(&mut h, "b-at", b);
        }
        h.insert(CONTENT_TYPE, HeaderValue::from_static("application/x-www-form-urlencoded;charset=UTF-8"));
        match source {
            KuroSource::Ios => {
                put_hdr(&mut h, "version", "3.5.0");
                h.insert(USER_AGENT, HeaderValue::from_static("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)  KuroGameBox/3.5.0"));
            }
            KuroSource::Android => {
                put_hdr(&mut h, "version", "3.5.0");
                h.insert(USER_AGENT, HeaderValue::from_static("okhttp/3.11.0"));
            }
            KuroSource::H5 => {
                let (orig, refr) = if endpoint.starts_with("/aki/roleBox/") {
                    ("https://web-static.kurobbs.com", "https://web-static.kurobbs.com/")
                } else {
                    ("https://www.kurobbs.com", "https://www.kurobbs.com/")
                };
                h.insert(ORIGIN, HeaderValue::from_static(orig));
                h.insert(REFERER, HeaderValue::from_static(refr));
                h.insert(USER_AGENT, HeaderValue::from_static(CHROME_UA));
            }
        }
        h
    }

    #[allow(clippy::too_many_arguments)]
    async fn post_api(
        &self, http: &HttpClients, api_base: &str, endpoint: &str, form: &[(&str, &str)],
        token: &str, dev_code: Option<&str>, bat: Option<&str>, timeout_secs: u64, sources: &[KuroSource],
    ) -> Result<ApiRes, reqwest::Error> {
        let direct = http.direct_client();
        let is_loopback = api_base.starts_with("http://127.0.0.1") || api_base.starts_with("http://localhost");
        let url = format!("{}{}", api_base.trim_end_matches('/'), endpoint);
        let body = url::form_urlencoded::Serializer::new(String::new()).extend_pairs(form.iter().copied()).finish();
        let mut last = ApiRes { ok: false, http_status: 0, code: None, msg: None, data: None };
        for &src in sources {
            let hdrs = self.build_headers_for_endpoint(token, dev_code, bat, src, endpoint);
            let resp = match direct
                .post(&url)
                .timeout(Duration::from_secs(timeout_secs))
                .headers(hdrs.clone())
                .body(body.clone())
                .send()
                .await
            {
                Ok(r) => r,
                Err(direct_err) if !is_loopback => {
                    // Auto-fallback to proxy_client when local TLS-intercepting proxy/TUN rejects direct connections
                    match http
                        .proxy_client()
                        .post(&url)
                        .timeout(Duration::from_secs(timeout_secs))
                        .headers(hdrs)
                        .body(body.clone())
                        .send()
                        .await
                    {
                        Ok(r) => r,
                        Err(_) => return Err(direct_err),
                    }
                }
                Err(e) => return Err(e),
            };
            let status = resp.status().as_u16();
            if !resp.status().is_success() {
                last = ApiRes { ok: false, http_status: status, code: None, msg: None, data: None };
                if status >= 500 { continue; }
                return Ok(last);
            }
            let text = resp.text().await.unwrap_or_default();
            last = match serde_json::from_str::<Value>(strip_bom(&text).trim()) {
                Ok(json) => {
                    let code = json.get("code").and_then(|v| v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse().ok())));
                    let res = ApiRes {
                        ok: true, http_status: status, code,
                        msg: json.get("msg").and_then(Value::as_str).map(str::to_string),
                        data: json.get("data").cloned(),
                    };
                    if code == Some(200) { return Ok(res); }
                    res
                }
                Err(_) => ApiRes {
                    ok: false, http_status: status, code: None, data: None,
                    msg: Some("库街区返回非 JSON 响应（可能触发网关拦截或网络劫持）".into()),
                },
            };
        }
        Ok(last)
    }

    async fn fetch_mine_user_id(
        &self, http: &HttpClients, api_base: &str, token: &str, dev_code: Option<&str>, sources: &[KuroSource],
    ) -> Option<String> {
        let res = self.post_api(http, api_base, "/user/mineV2", &[], token, dev_code, None, 10, sources).await.ok()?;
        if !res.ok || res.code != Some(200) {
            return None;
        }
        let d = parse_json_field(res.data.as_ref())?;
        val_str(d.get("mine").and_then(|m| m.get("userId")).or_else(|| d.get("userId")))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    }

    #[allow(clippy::too_many_arguments)]
    async fn resolve_bound_role(
        &self, http: &HttpClients, api_base: &str, token: &str, dev_code: Option<&str>,
        preferred_uid: Option<&str>, saved_user_id: Option<&str>, sources: &[KuroSource],
    ) -> Result<BoundRole, String> {
        let pref = preferred_uid.map(str::trim).filter(|s| !s.is_empty());
        let saved_uid = saved_user_id.map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
        let fallback = || pref.map(|u| BoundRole {
            role_id: u.into(), server_id: DEFAULT_CN_SERVER_ID.into(), role_name: None, user_id: saved_uid.clone(), game_level: None,
        });

        let mut resolved = match self.post_api(http, api_base, "/user/role/findRoleList", &[("gameId", "3")], token, dev_code, None, 12, sources).await {
            Err(e) => fallback().ok_or_else(|| format!("[findRoleList] {}", classify_fetch_err(&e, "获取库街区绑定角色")))?,
            Ok(res) if !res.ok => fallback().ok_or_else(|| format!("[findRoleList] {}", classify_api_error(res.code, res.msg.as_deref(), Some(res.http_status))))?,
            Ok(res) if res.code == Some(200) => {
                let mut found = None;
                if let Some(list) = parse_json_field(res.data.as_ref()).and_then(|v| v.as_array().cloned()).filter(|a| !a.is_empty()) {
                    let wuwa: Vec<&Value> = list.iter().filter(|r| r.is_object() && match r.get("gameId") {
                        None | Some(Value::Null) => true,
                        Some(v) => val_str(Some(v)).as_deref() == Some("3"),
                    }).collect();
                    let pool: Vec<&Value> = if !wuwa.is_empty() { wuwa } else { list.iter().collect() };
                    let matched = pref.and_then(|pu| pool.iter().copied().find(|r| val_str(r.get("roleId")).as_deref() == Some(pu)))
                        .or_else(|| pool.first().copied());
                    if let Some(m) = matched {
                        if let Some(role_id) = val_str(m.get("roleId")).filter(|s| !s.is_empty()) {
                            found = Some(BoundRole {
                                role_id,
                                server_id: val_str(m.get("serverId")).filter(|s| !s.is_empty()).unwrap_or_else(|| DEFAULT_CN_SERVER_ID.into()),
                                role_name: m.get("roleName").and_then(Value::as_str).map(str::to_string),
                                user_id: val_str(m.get("userId")).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).or_else(|| saved_uid.clone()),
                                game_level: m.get("gameLevel").map(|v| to_u32(Some(v), 0)).filter(|&lv| lv > 0),
                            });
                        }
                    }
                }
                found.or_else(fallback).ok_or_else(|| "[findRoleList] 未在库街区账号下检测到绑定的《鸣潮》角色，请先在库街区 App / 网页绑定游戏角色后重试。".to_string())?
            }
            Ok(res) => {
                if let Some(code) = res.code {
                    if pref.is_none() || matches!(code, 220 | 221 | 401) {
                        return Err(format!("[findRoleList] {}", classify_api_error(Some(code), res.msg.as_deref(), None)));
                    }
                }
                fallback().ok_or_else(|| "[findRoleList] 未在库街区账号下检测到绑定的《鸣潮》角色，请先在库街区 App / 网页绑定游戏角色后重试。".to_string())?
            }
        };

        if resolved.user_id.is_none() {
            resolved.user_id = self.fetch_mine_user_id(http, api_base, token, dev_code, sources).await;
        }
        Ok(resolved)
    }

    async fn request_box_token(
        &self, http: &HttpClients, api_base: &str, token: &str, dev_code: Option<&str>, role: &BoundRole, sources: &[KuroSource],
    ) -> Result<String, String> {
        let mut form = vec![("serverId", role.server_id.as_str()), ("roleId", role.role_id.as_str())];
        if let Some(uid) = role.user_id.as_deref().filter(|s| !s.is_empty()) {
            form.push(("userId", uid));
        }
        let res = self.post_api(http, api_base, "/aki/roleBox/requestToken", &form, token, dev_code, None, 12, sources)
            .await
            .map_err(|e| format!("network:{e}"))?;
        if res.ok && res.code == Some(200) {
            if let Some(tok) = parse_json_field(res.data.as_ref())
                .and_then(|d| d.get("accessToken").and_then(Value::as_str).map(str::trim).map(str::to_string))
                .filter(|s| !s.is_empty())
            {
                return Ok(tok);
            }
            return Err("200:empty_accessToken".into());
        }
        Err(format_short_err(&res))
    }

    pub async fn fetch_widget_summary(&self, http: &HttpClients, vault: &CredentialVault, target_uid: Option<&str>) -> KuroWidgetResponse {
        self.fetch_widget_summary_with_base(http, vault, target_uid, KURO_API_BASE).await
    }

    pub async fn fetch_widget_summary_with_base(&self, http: &HttpClients, vault: &CredentialVault, target_uid: Option<&str>, api_base: &str) -> KuroWidgetResponse {
        let creds = vault.get_kuro_credentials();
        let Some(token) = creds.kuro_bbs_token.as_deref().filter(|s| !s.trim().is_empty()) else {
            return fail_widget(None, "尚未绑定库街区 Token。请使用手机号验证码登录或网页登录绑定。");
        };
        let dc = creds.kuro_bbs_dev_code.as_deref();
        let sources = preferred_sources(creds.kuro_bbs_source.as_deref());
        let role = match self.resolve_bound_role(http, api_base, token, dc, target_uid.or(creds.kuro_bbs_uid.as_deref()), creds.kuro_bbs_user_id.as_deref(), sources).await {
            Ok(r) => r,
            Err(m) => return fail_widget(None, m),
        };
        let widget_form = [("gameId", "3"), ("serverId", role.server_id.as_str()), ("roleId", role.role_id.as_str())];
        let res = match self.post_api(http, api_base, "/gamer/widget/game3/getData", &widget_form, token, dc, None, 15, sources).await {
            Ok(r) => r,
            Err(e) => return fail_widget(Some(role.role_id), classify_fetch_err(&e, "库街区总览同步")),
        };
        let try_commit = |api_res: &ApiRes, msg: &str| -> Option<KuroWidgetResponse> {
            if api_res.ok && api_res.code == Some(200) {
                if let Some(Ok(mut widget)) = api_res.data.as_ref().map(|d| self.parse_widget_payload(d, &role.role_id, "kuro-live")) {
                    if widget.union_level == 0 {
                        if let Some(lv) = role.game_level {
                            widget.union_level = lv;
                        }
                    }
                    let uid = if widget.uid.is_empty() { role.role_id.clone() } else { widget.uid.clone() };
                    vault.mark_synced(Some(&uid));
                    return Some(KuroWidgetResponse { success: true, uid: Some(uid), profile_created: None, message: msg.into(), widget: Some(widget) });
                }
            }
            None
        };
        if let Some(ok) = try_commit(&res, "已同步库街区实时波片与账号总览") {
            return ok;
        }
        // Fallback on 10901 / HTML WAF / widget failure -> requestToken (or saved bat) + akiBox/baseData
        let (bat, rt_err) = match self.request_box_token(http, api_base, token, dc, &role, sources).await {
            Ok(t) => (Some(t), None),
            Err(e) => (creds.kuro_bbs_bat.clone().filter(|s| !s.trim().is_empty()), Some(e)),
        };
        let box_form = build_rolebox_form(&role, &[]);
        let base_res = self.post_api(http, api_base, "/aki/roleBox/akiBox/baseData", &box_form, token, dc, bat.as_deref(), 15, sources).await;
        if let Ok(ref br) = base_res {
            if let Some(ok) = try_commit(br, "已通过战绩通道同步账号总览与波片") {
                return ok;
            }
        }
        let widget_tag = format!("widget:{}", format_short_err(&res));
        let rt_tag = rt_err.as_deref().map(|e| format!(" / requestToken:{e}")).unwrap_or_default();
        let base_tag = match &base_res {
            Ok(br) => format!(" / baseData:{}", format_short_err(br)),
            Err(e) => format!(" / baseData:network:{e}"),
        };
        let primary = match &base_res {
            Ok(br) if br.ok => classify_api_error(br.code, br.msg.as_deref(), None),
            Ok(br) => classify_api_error(None, br.msg.as_deref(), Some(br.http_status)),
            Err(_) if !res.ok => classify_api_error(None, res.msg.as_deref(), Some(res.http_status)),
            Err(_) => classify_api_error(res.code, res.msg.as_deref(), None),
        };
        let has_10901 = res.code == Some(10901)
            || base_res.as_ref().ok().and_then(|b| b.code) == Some(10901)
            || rt_err.as_deref().map(|e| e.contains("10901")).unwrap_or(false);
        fail_widget(Some(role.role_id), with_10901_hint(format!("{primary} [{widget_tag}{rt_tag}{base_tag}]"), has_10901))
    }

    pub fn parse_widget_payload(&self, payload: &Value, fallback_uid: &str, source: &str) -> Result<KuroWidgetSummary, String> {
        let top = parse_json_field(Some(payload)).filter(Value::is_object).ok_or_else(|| "无效的库街区总览 JSON 结构".to_string())?;
        let unwrapped = top.get("data").and_then(|d| parse_json_field(Some(d))).filter(Value::is_object);
        let d = unwrapped.as_ref().unwrap_or(&top);
        let (e, se, lv, tw) = (
            d.get("energyData").filter(|v| v.is_object()),
            d.get("storeEnergyData").filter(|v| v.is_object()),
            d.get("livenessData").filter(|v| v.is_object()),
            d.get("towerData").filter(|v| v.is_object()),
        );
        let wp_cur = to_u32(e.and_then(|x| x.get("cur")).or_else(|| d.get("energy")).or_else(|| d.get("waveplatesCurrent")), 0);
        let wp_max = to_u32(e.and_then(|x| x.get("total")).or_else(|| d.get("maxEnergy")).or_else(|| d.get("waveplatesMax")), 240);
        let raw_ts = to_f64(e.and_then(|x| x.get("refreshTimeStamp")).or_else(|| d.get("energyRefreshTimeStamp")).or_else(|| d.get("refreshTimeStamp")), 0.0);
        let ts_ms = if raw_ts > 0.0 && raw_ts.is_finite() { if raw_ts > 1e12 { raw_ts } else { raw_ts * 1000.0 } } else { 0.0 };
        let refresh_at = (ts_ms > 0.0 && ts_ms.is_finite() && ts_ms.abs() <= MAX_SAFE_TS_MS)
            .then(|| DateTime::<Utc>::from_timestamp_millis(ts_ms as i64).filter(|dt| (1970..=9999).contains(&dt.year())))
            .flatten()
            .unwrap_or_else(|| Utc::now() + ChronoDuration::minutes(wp_max.saturating_sub(wp_cur) as i64 * 6))
            .to_rfc3339_opts(SecondsFormat::Millis, true);

        Ok(KuroWidgetSummary {
            uid: val_str(d.get("roleId").or_else(|| d.get("uid"))).unwrap_or_else(|| fallback_uid.into()),
            role_name: val_str(d.get("roleName").or_else(|| d.get("name"))).unwrap_or_else(|| "漂泊者".into()),
            server_name: val_str(d.get("serverName")).unwrap_or_else(|| "鸣潮国服".into()),
            union_level: to_u32(d.get("level").or_else(|| d.get("unionLevel")), 0),
            data_bank_level: to_u32(d.get("dataBankLevel").or_else(|| d.get("worldLevel")), 0),
            waveplates_current: wp_cur, waveplates_max: wp_max, waveplates_refresh_at: Some(refresh_at),
            crystal_solvent_current: to_u32(se.and_then(|x| x.get("cur")).or_else(|| d.get("storeEnergy")).or_else(|| d.get("crystalSolventCurrent")), 0),
            crystal_solvent_max: to_u32(se.and_then(|x| x.get("total")).or_else(|| d.get("storeEnergyLimit")).or_else(|| d.get("crystalSolventMax")), 480),
            daily_activity: to_u32(lv.and_then(|x| x.get("cur")).or_else(|| d.get("liveness")).or_else(|| d.get("dailyActivity")), 0),
            daily_activity_max: to_u32(lv.and_then(|x| x.get("total")).or_else(|| d.get("livenessMaxCount")).or_else(|| d.get("dailyActivityMax")), 100),
            tower_stars: to_u32(tw.and_then(|x| x.get("cur")).or_else(|| d.get("towerStars")), 0),
            tower_stars_max: to_u32(tw.and_then(|x| x.get("total")).or_else(|| d.get("towerStarsMax")), 30),
            source: source.into(), synced_at: now_iso(),
        })
    }

    /// Fallback sync channel for `source: h5` web login tokens (KuroBBS blocks `/aki/roleBox/*` with `10901`
    /// for H5 tokens, while `/aki/calculator/ownedRole/roleInfo` + `/aki/calculator/roleCultivateStatus` return `200 OK`).
    async fn sync_via_h5_calculator(
        &self,
        http: &HttpClients,
        api_base: &str,
        token: &str,
        dc: Option<&str>,
        role: &BoundRole,
    ) -> Option<KuroSyncResult> {
        let mut base_form = vec![("serverId", role.server_id.as_str()), ("roleId", role.role_id.as_str())];
        if let Some(uid) = role.user_id.as_deref().filter(|s| !s.is_empty()) {
            base_form.push(("userId", uid));
        }
        let _ = self.post_api(http, api_base, "/aki/calculator/refreshData", &base_form, token, dc, None, 10, &[KuroSource::H5]).await;
        let owned_res = self.post_api(http, api_base, "/aki/calculator/ownedRole/roleInfo", &base_form, token, dc, None, 12, &[KuroSource::H5]).await.ok()?;
        if !owned_res.ok || owned_res.code != Some(200) {
            return None;
        }
        let owned_list = parse_json_field(owned_res.data.as_ref())
            .and_then(|d| {
                d.get("roleInfoList")
                    .and_then(Value::as_array)
                    .cloned()
                    .or_else(|| d.as_array().cloned())
            })?;
        if owned_list.is_empty() {
            return None;
        }

        // Batch-fetch cultivate status (names, levels, equipped weapons) in chunks of 20
        let mut details_by_id: HashMap<String, Value> = HashMap::new();
        let all_ids: Vec<String> = owned_list
            .iter()
            .filter_map(|it| val_str(it.get("roleId").or_else(|| it.get("id"))))
            .filter(|s| !s.is_empty())
            .collect();
        for chunk in all_ids.chunks(20) {
            let joined = chunk.join(",");
            let mut cform = base_form.clone();
            cform.push(("ids", joined.as_str()));
            if let Ok(c_res) = self.post_api(http, api_base, "/aki/calculator/roleCultivateStatus", &cform, token, dc, None, 15, &[KuroSource::H5]).await {
                if c_res.ok && c_res.code == Some(200) {
                    if let Some(arr) = parse_json_field(c_res.data.as_ref()).and_then(|d| d.as_array().cloned()) {
                        for entry in arr {
                            if let Some(rid) = val_str(entry.get("roleId").or_else(|| entry.get("id"))) {
                                details_by_id.insert(rid, entry);
                            }
                        }
                    }
                }
            }
        }

        // Resolve any missing roleId -> roleName via /aki/calculator/listRole
        let needs_names = owned_list.iter().any(|it| {
            let rid = val_str(it.get("roleId").or_else(|| it.get("id"))).unwrap_or_default();
            details_by_id
                .get(&rid)
                .and_then(|d| d.get("roleName").and_then(Value::as_str))
                .map(|s| s.trim().is_empty())
                .unwrap_or(true)
        });
        let mut name_map: HashMap<String, String> = HashMap::new();
        if needs_names {
            if let Ok(lr) = self.post_api(http, api_base, "/aki/calculator/listRole", &[], token, dc, None, 12, &[KuroSource::H5]).await {
                if lr.ok && lr.code == Some(200) {
                    if let Some(arr) = parse_json_field(lr.data.as_ref()).and_then(|d| d.as_array().cloned()) {
                        for entry in arr {
                            if let (Some(rid), Some(rname)) = (
                                val_str(entry.get("roleId")),
                                entry.get("roleName").and_then(Value::as_str),
                            ) {
                                name_map.insert(rid, rname.trim().to_string());
                            }
                        }
                    }
                }
            }
        }

        let mut role_list = Vec::with_capacity(owned_list.len());
        for it in &owned_list {
            let rid = val_str(it.get("roleId").or_else(|| it.get("id"))).unwrap_or_default();
            let detail = details_by_id.get(&rid);
            let role_name = detail
                .and_then(|d| d.get("roleName").and_then(Value::as_str))
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .or_else(|| name_map.get(&rid).cloned())
                .unwrap_or_default();
            if role_name.is_empty() {
                continue;
            }
            let level = to_u32(
                detail.and_then(|d| d.get("roleLevel").or_else(|| d.get("level"))).or_else(|| it.get("level")),
                90,
            );
            let eq = detail.and_then(|d| d.get("equipWeapon")).filter(|v| v.is_object());
            let mut obj = json!({
                "roleId": rid,
                "roleName": role_name,
                "level": level,
                "chainUnlockNum": 0,
                "echoes": [],
            });
            if let Some(w) = eq {
                let w_name = w.get("weaponName").or_else(|| w.get("name")).and_then(Value::as_str).map(str::trim).unwrap_or("");
                let w_lvl = to_u32(w.get("weaponLevel").or_else(|| w.get("level")), 90);
                let w_rank = to_u32(w.get("resonLevel").or_else(|| w.get("rank")).or_else(|| w.get("resonanceLevel")), 1);
                if !w_name.is_empty() {
                    obj["weaponData"] = json!({
                        "weapon": { "weaponName": w_name },
                        "level": w_lvl,
                        "resonLevel": w_rank
                    });
                }
            }
            role_list.push(obj);
        }

        if role_list.is_empty() {
            return None;
        }
        let mut parsed = self.parse_kuro_payload(&json!({ "roleList": role_list }));
        if !parsed.success {
            return None;
        }
        let synced_count = parsed.synced_resonators.as_ref().map(Vec::len).unwrap_or(parsed.imported_builds.len());
        parsed.message = format!(
            "已通过网页培养通道同步 {synced_count} 位共鸣者与装备数据（网页登录暂不开放声骸副词条直拉；改用「手机号验证码登录」即可直接同步完整声骸与副词条）。"
        );
        Some(parsed)
    }

    pub async fn sync_resonators(&self, http: &HttpClients, vault: &CredentialVault, target_uid: Option<&str>) -> KuroSyncResult {
        self.sync_resonators_with_base(http, vault, target_uid, KURO_API_BASE).await
    }

    pub async fn sync_resonators_with_base(&self, http: &HttpClients, vault: &CredentialVault, target_uid: Option<&str>, api_base: &str) -> KuroSyncResult {
        let creds = vault.get_kuro_credentials();
        let Some(token) = creds.kuro_bbs_token.as_deref().filter(|s| !s.trim().is_empty()) else {
            return fail_sync(None, None, "未配置库街区 Token。请使用手机号验证码登录或网页登录绑定。");
        };
        let dc = creds.kuro_bbs_dev_code.as_deref();
        let sources = preferred_sources(creds.kuro_bbs_source.as_deref());
        let role = match self.resolve_bound_role(http, api_base, token, dc, target_uid.or(creds.kuro_bbs_uid.as_deref()), creds.kuro_bbs_user_id.as_deref(), sources).await {
            Ok(r) => r,
            Err(m) => return fail_sync(None, None, m),
        };
        let (bat, rt_err) = match self.request_box_token(http, api_base, token, dc, &role, sources).await {
            Ok(t) => (Some(t), None),
            Err(e) => (creds.kuro_bbs_bat.clone().filter(|s| !s.trim().is_empty()), Some(e)),
        };
        let form = build_rolebox_form(&role, &[]);
        let _ = self.post_api(http, api_base, "/aki/roleBox/akiBox/refreshData", &form, token, dc, bat.as_deref(), 10, sources).await;
        let allow_h5_calc = sources == SRC_H5_FIRST;
        let list_res = match self.post_api(http, api_base, "/aki/roleBox/akiBox/roleData", &form, token, dc, bat.as_deref(), 15, sources).await {
            Ok(r) => r,
            Err(e) => {
                if allow_h5_calc {
                    if let Some(mut calc_ok) = self.sync_via_h5_calculator(http, api_base, token, dc, &role).await {
                        vault.mark_synced(Some(&role.role_id));
                        calc_ok.uid = Some(role.role_id);
                        calc_ok.role_name = role.role_name;
                        return calc_ok;
                    }
                }
                return fail_sync(Some(role.role_id), role.role_name, format!("[roleData] {}", classify_fetch_err(&e, "库街区面板同步")));
            }
        };
        if !list_res.ok || list_res.code != Some(200) || list_res.data.is_none() {
            // Automatic fallback to H5 Calculator endpoints (works with www.kurobbs.com H5 web tokens without 10901!)
            if allow_h5_calc {
                if let Some(mut calc_ok) = self.sync_via_h5_calculator(http, api_base, token, dc, &role).await {
                    vault.mark_synced(Some(&role.role_id));
                    calc_ok.uid = Some(role.role_id);
                    calc_ok.role_name = role.role_name;
                    return calc_ok;
                }
            }
            let primary = if !list_res.ok { classify_api_error(None, list_res.msg.as_deref(), Some(list_res.http_status)) } else { classify_api_error(list_res.code, list_res.msg.as_deref(), None) };
            let rt_tag = rt_err.as_deref().map(|e| format!("requestToken:{e} / ")).unwrap_or_default();
            let has_10901 = list_res.code == Some(10901) || rt_err.as_deref().map(|e| e.contains("10901")).unwrap_or(false);
            return fail_sync(
                Some(role.role_id),
                role.role_name,
                with_10901_hint(format!("{primary} [{rt_tag}roleData:{}]", format_short_err(&list_res)), has_10901),
            );
        }

        let mut sorted = parse_json_field(list_res.data.as_ref())
            .and_then(|v| v.get("roleList").and_then(Value::as_array).cloned())
            .unwrap_or_default();
        sorted.sort_by_key(|a| std::cmp::Reverse(to_u32(a.get("level"), 0)));
        let mut combined = Vec::with_capacity(sorted.len());
        for (idx, item) in sorted.into_iter().enumerate() {
            let char_id = val_str(item.get("roleId").or_else(|| item.get("id"))).unwrap_or_default();
            if idx < 12 && !char_id.is_empty() {
                let dform = build_rolebox_form(&role, &[("id", char_id.as_str()), ("channelId", "19"), ("countryCode", "1")]);
                if let Ok(d_res) = self.post_api(http, api_base, "/aki/roleBox/akiBox/getRoleDetail", &dform, token, dc, bat.as_deref(), 12, sources).await {
                    if d_res.ok && d_res.code == Some(200) {
                        if let Some(Value::Object(d_map)) = parse_json_field(d_res.data.as_ref()) {
                            let mut merged = item.as_object().cloned().unwrap_or_default();
                            let nr = d_map.get("role").and_then(Value::as_object).cloned();
                            merged.extend(d_map);
                            if let Some(ref nr_obj) = nr {
                                for f in ["roleName", "level", "chainUnlockNum"] {
                                    if let Some(v) = nr_obj.get(f) { merged.insert(f.into(), v.clone()); }
                                }
                            }
                            combined.push(Value::Object(merged));
                            continue;
                        }
                    }
                }
            }
            combined.push(item);
        }

        let mut parsed = self.parse_kuro_payload(&json!({ "roleList": combined }));
        if parsed.success {
            vault.mark_synced(Some(&role.role_id));
        }
        parsed.uid = Some(role.role_id);
        parsed.role_name = role.role_name;
        parsed
    }

    pub fn parse_kuro_payload(&self, payload: &Value) -> KuroSyncResult {
        self.parse_kuro_payload_with_matcher(payload, match_resonator_global)
    }

    pub fn parse_kuro_payload_with_catalog(&self, payload: &Value, catalog: &CatalogStore) -> KuroSyncResult {
        self.parse_kuro_payload_with_matcher(payload, |name| catalog.match_resonator(name))
    }

    fn parse_kuro_payload_with_matcher<F>(&self, payload: &Value, matcher: F) -> KuroSyncResult
    where
        F: Fn(&str) -> Option<CatalogEntry>,
    {
        let (mut imported_echoes, mut imported_builds, mut synced_resonators) = (Vec::new(), HashMap::new(), Vec::new());
        let parsed = parse_json_field(Some(payload)).unwrap_or_else(|| payload.clone());
        let unwrapped = parsed.get("data").and_then(|d| parse_json_field(Some(d)))
            .filter(|u| u.get("roleList").and_then(Value::as_array).is_some() || u.get("roles").and_then(Value::as_array).is_some());
        let eff = unwrapped.as_ref().unwrap_or(&parsed);

        let role_list: Vec<&Value> = if let Some(a) = eff.get("roleList").or_else(|| eff.get("roles")).and_then(Value::as_array) {
            a.iter().collect()
        } else if let Some(a) = parsed.as_array() {
            a.iter().collect()
        } else if eff.get("roleName").is_some() || eff.get("role").and_then(|r| r.get("roleName")).is_some() {
            vec![eff]
        } else {
            Vec::new()
        };
        if role_list.is_empty() {
            return KuroSyncResult {
                success: false, message: "未在 JSON 中检测到有效的角色面板列表（需要 roleList / roles 或单角色结构）。".into(),
                uid: None, role_name: None, imported_echoes, imported_builds, synced_resonators: Some(synced_resonators), raw_role_count: None,
            };
        }

        let (stamp, mut seq) = (Utc::now().timestamp_millis(), 1usize);
        for role in &role_list {
            if !role.is_object() { continue; }
            let nr = role.get("role").filter(|v| v.is_object());
            let role_name = val_str(nr.and_then(|r| r.get("roleName")).or_else(|| role.get("roleName")).or_else(|| role.get("name")))
                .unwrap_or_default().trim().to_string();
            if role_name.is_empty() { continue; }
            let level = to_u32(nr.and_then(|r| r.get("level")).or_else(|| role.get("level")), 90);
            let chain = to_u32(nr.and_then(|r| r.get("chainUnlockNum")).or_else(|| role.get("chainUnlockNum")).or_else(|| role.get("resonanceChain")), 0);

            let Some(cat) = matcher(&role_name) else {
                let norm = norm_resonator_name(&role_name);
                let suffix = if norm.is_empty() { let s = seq.to_string(); seq += 1; s } else { norm };
                synced_resonators.push(SyncedResonatorSummary { id: format!("kuro_unknown_{suffix}"), name: role_name, level, chain, element: "spectro".into() });
                continue;
            };
            let res_id = cat.id.as_str();
            let res_name = cat.name.as_str();
            let element = cat.element.as_str();
            let default_set = cat.default_sonata_set.as_str();
            let sig_weapon = cat.signature_weapon.as_deref();

            let pd = parse_json_field(role.get("phantomData"));
            let echo_arr = pd.as_ref().and_then(|v| v.get("equipPhantomList").and_then(Value::as_array).cloned())
                .or_else(|| role.get("echoes").and_then(Value::as_array).cloned()).unwrap_or_default();
            let mut slot_ids = vec![None; 5];

            for (idx, raw) in echo_arr.iter().take(5).enumerate() {
                if !raw.is_object() { continue; }
                let pp = raw.get("phantomProp").filter(|v| v.is_object()).unwrap_or(raw);
                let def_cost = if idx == 0 { 4 } else if idx <= 2 { 3 } else { 1 };
                let cost = match to_u32(pp.get("cost").or_else(|| raw.get("cost")), def_cost) { 4 => 4, 3 => 3, _ => 1 };
                let first_main = raw.get("mainProps").and_then(Value::as_array).and_then(|a| a.first());
                let substats: Vec<EchoSubstat> = raw.get("subProps").or_else(|| raw.get("substats")).and_then(Value::as_array)
                    .into_iter().flatten().filter(|s| s.is_object()).filter_map(|s| {
                        let val_raw = val_str(s.get("attributeValue").or_else(|| s.get("value")))?;
                        let num = to_f64(Some(&Value::String(val_raw.clone())), 0.0);
                        if num <= 0.0 { return None; }
                        let key = s.get("key").and_then(Value::as_str).map(str::to_string).or_else(|| {
                            let label = s.get("attributeName").and_then(Value::as_str).unwrap_or("").trim();
                            map_substat(label, val_raw.contains('%')).map(str::to_string)
                        })?;
                        Some(EchoSubstat { key, value: num })
                    }).take(5).collect();

                let echo_id = format!("kuro_{res_id}_{stamp}_{seq}");
                seq += 1;
                imported_echoes.push(EchoItem {
                    id: echo_id.clone(),
                    name: val_str(pp.get("name").or_else(|| raw.get("name"))).unwrap_or_else(|| format!("声骸 #{}", idx + 1)).trim().into(),
                    cost, level: to_u32(raw.get("level"), 25),
                    sonata_set: raw.get("fetterDetail").and_then(|f| f.get("name")).and_then(Value::as_str)
                        .or_else(|| raw.get("sonataSet").and_then(Value::as_str)).unwrap_or(default_set).trim().into(),
                    main_stat_key: map_mainstat(first_main.and_then(|m| m.get("attributeName")).and_then(Value::as_str)
                        .or_else(|| raw.get("mainStatName").and_then(Value::as_str)).unwrap_or("暴击").trim()).into(),
                    main_stat_value: to_f64(first_main.and_then(|m| m.get("attributeValue")).or_else(|| raw.get("mainStatValue")), 22.0),
                    substats, equipped_by: Some(res_id.into()), slot_index: Some(idx), locked: None, note: None,
                });
                slot_ids[idx] = Some(echo_id);
            }

            let wd = parse_json_field(role.get("weaponData"));
            let weapon_name = wd.as_ref().and_then(|w| w.get("weapon")).and_then(|w| w.get("weaponName")).and_then(Value::as_str)
                .or_else(|| role.get("weaponName").and_then(Value::as_str)).or(sig_weapon).unwrap_or("千古洑流").into();
            imported_builds.insert(res_id.into(), ResonatorBuild {
                resonator_id: res_id.into(), level, resonance_chain: chain, weapon_name,
                weapon_level: to_u32(wd.as_ref().and_then(|w| w.get("level")), 90),
                weapon_rank: to_u32(wd.as_ref().and_then(|w| w.get("resonLevel")), 1),
                weapon_crit_rate_bonus: None, weapon_crit_dmg_bonus: None, weapon_er_bonus: None,
                set_crit_rate_bonus: None, custom_weights: None, equipped_echo_ids: slot_ids,
            });
            synced_resonators.push(SyncedResonatorSummary { id: res_id.into(), name: res_name.into(), level, chain, element: element.into() });
        }

        let total_synced = imported_builds.len().max(synced_resonators.len());
        KuroSyncResult {
            success: true,
            message: format!("成功同步 {} 位共鸣者与 {} 枚声骸数据。", total_synced, imported_echoes.len()),
            uid: None, role_name: None, imported_echoes, imported_builds,
            synced_resonators: Some(synced_resonators), raw_role_count: Some(role_list.len()),
        }
    }
}
