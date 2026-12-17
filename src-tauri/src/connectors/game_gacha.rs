use crate::http::{is_network_error, is_timeout_error, send_with_retry, HttpClients};
use crate::models::{
    ExportFormat, GachaRecord, GameEnvironmentSnapshot, GameGraphicsSettings, GameInstallInfo,
    GameScreenshotItem, ImportProgressEvent, ServerRegion, UidProfile,
};
use base64::Engine;
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

const CN_SERVER_IDS: &[&str] = &["76402e5b20be2c39f095a152090afddc", "919752ae5ea09c1ced910dd668a63ffb"];
const TAIL_PRIMARY_BYTES: u64 = 2 * 1024 * 1024;
const TAIL_FALLBACK_BYTES: u64 = 12 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES: u64 = 4 * 1024 * 1024;
const APP_EXPORT_VERSION: &str = env!("CARGO_PKG_VERSION");

const ALL_BANNERS: &[(&str, &str)] = &[
    ("1", "角色活动唤取"), ("2", "武器活动唤取"), ("3", "角色常驻唤取"),
    ("4", "武器常驻唤取"), ("5", "新手唤取"), ("6", "新手自选唤取"), ("7", "感恩定向唤取"),
];

const LOG_REL_PATHS: &[&[&str]] = &[
    &["Client", "Saved", "Logs", "Client.log"],
    &["Client", "Saved", "Logs", "Client-Win64-Shipping.log"],
    &["Client", "Binaries", "Win64", "ThirdParty", "KrPcSdk_Global", "KRSDKRes", "KRSDKWebView", "debug.log"],
];

const WW: &str = "Wuthering Waves\\Wuthering Waves Game";
const WWO: &str = "Wuthering Waves Overseas\\Wuthering Waves Game";
const DRIVE_PREFIXES: &[(&str, &str, ServerRegion)] = &[
    ("", WW, ServerRegion::Cn), ("Program Files\\", WW, ServerRegion::Cn),
    ("Program Files (x86)\\", WW, ServerRegion::Cn), ("WeGameApps\\rail_apps\\", WW, ServerRegion::Cn),
    ("WeGameApps\\rail_apps\\鸣潮\\", "Wuthering Waves Game", ServerRegion::Cn),
    ("WeGameApps\\rail_apps\\Wuthering Waves(2002137)\\", "Wuthering Waves Game", ServerRegion::Cn),
    ("WeGame\\", WW, ServerRegion::Cn), ("BiliGame\\", WW, ServerRegion::Cn),
    ("Bilibili\\", WW, ServerRegion::Cn), ("Games\\", WW, ServerRegion::Cn),
    ("", WWO, ServerRegion::Global), ("Program Files\\", WWO, ServerRegion::Global),
    ("Program Files\\Epic Games\\WutheringWaves\\", "Wuthering Waves Game", ServerRegion::Global),
    ("Program Files (x86)\\Steam\\steamapps\\common\\", WW, ServerRegion::Global),
    ("SteamLibrary\\steamapps\\common\\", WW, ServerRegion::Global),
];

fn strip_all_boms(text: &str) -> &str { text.trim_start_matches('\u{feff}') }

fn decode_utf16le_slice(bytes: &[u8]) -> String {
    let pairs = bytes.as_chunks::<2>().0.iter().map(|&c| u16::from_le_bytes(c));
    let decoded: String = char::decode_utf16(pairs).map(|r| r.unwrap_or(char::REPLACEMENT_CHARACTER)).collect();
    strip_all_boms(&decoded).replace('\0', "")
}

/// Safely decodes raw log/INI bytes (UTF-16LE BOM, UTF-8 BOM, mid-UTF-8 tail slice, NUL bytes).
pub fn decode_buffer_safe(buf: &[u8]) -> String {
    if buf.len() >= 2 && buf[0] == 0xFF && buf[1] == 0xFE { return decode_utf16le_slice(&buf[2..]); }
    let slice = buf.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(buf);
    strip_all_boms(&String::from_utf8_lossy(slice)).replace('\0', "")
}

fn open_shared_read(file_path: &Path) -> std::io::Result<File> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // FILE_SHARE_READ (1) | FILE_SHARE_WRITE (2) | FILE_SHARE_DELETE (4) — never blocked by running game client
        fs::OpenOptions::new().read(true).share_mode(0x0000_0007).open(file_path)
    }
    #[cfg(not(windows))]
    {
        File::open(file_path)
    }
}

/// Tail-reads at most `max_bytes`; peeks offset-0 UTF-16LE BOM and even-aligns seek for >2MB UTF-16LE logs.
pub fn read_tail_chunk(file_path: &Path, size: u64, max_bytes: u64) -> std::io::Result<String> {
    if size == 0 || max_bytes == 0 { return Ok(String::new()); }
    let mut file = open_shared_read(file_path)?;
    let mut head = [0u8; 2];
    let is_utf16le = size >= 2 && file.read_exact(&mut head).is_ok() && head == [0xFF, 0xFE];
    let len = size.min(max_bytes);
    if is_utf16le {
        let start = size.saturating_sub(len).max(2) & !1;
        file.seek(SeekFrom::Start(start))?;
        let mut buf = Vec::with_capacity(size.saturating_sub(start) as usize);
        file.take(size.saturating_sub(start)).read_to_end(&mut buf)?;
        return Ok(decode_utf16le_slice(&buf));
    }
    file.seek(if len < size { SeekFrom::End(-(len as i64)) } else { SeekFrom::Start(0) })?;
    let mut buf = Vec::with_capacity(len as usize);
    file.take(len).read_to_end(&mut buf)?;
    Ok(decode_buffer_safe(&buf))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedGachaUrl {
    pub raw_url: String, pub region: ServerRegion, pub api_base: String, pub player_id: String,
    pub svr_id: String, pub record_id: String, pub card_pool_id: String, pub language_code: String,
}

pub fn parse_gacha_record_url(raw_url: &str) -> Option<ParsedGachaUrl> {
    let trimmed = strip_all_boms(raw_url).trim()
        .trim_start_matches(['"', '\'', '`', '(', '<', '['])
        .trim_end_matches(['"', '\'', '`', ')', '>', ']', ',', ';']);
    let query = &trimmed[trimmed.find('?')? + 1..];
    let (mut player_id, mut svr_id, mut record_id, mut card_pool_id, mut lang, mut svr_area) =
        (String::new(), String::new(), String::new(), String::new(), String::new(), String::new());
    for (k, v) in url::form_urlencoded::parse(query.as_bytes()) {
        let val = v.trim();
        match k.as_ref() {
            "player_id" => player_id = val.into(), "svr_id" => svr_id = val.into(),
            "record_id" => record_id = val.into(), "resources_id" => card_pool_id = val.into(),
            "lang" => lang = val.into(), "svr_area" => svr_area = val.into(), _ => {}
        }
    }
    if player_id.is_empty() || svr_id.is_empty() || record_id.is_empty() { return None; }
    let lower = trimmed.to_ascii_lowercase();
    let is_global = lower.contains("oversea") || lower.contains("aki-game.net")
        || svr_area.eq_ignore_ascii_case("global")
        || (!lower.contains("aki-game.com") && !CN_SERVER_IDS.contains(&svr_id.as_str()));
    let (region, api_base) = if is_global {
        (ServerRegion::Global, "https://gmserver-api.aki-game2.net/gacha/record/query")
    } else {
        (ServerRegion::Cn, "https://gmserver-api.aki-game2.com/gacha/record/query")
    };
    Some(ParsedGachaUrl {
        raw_url: trimmed.into(), region, api_base: api_base.into(), player_id, svr_id, record_id, card_pool_id,
        language_code: if lang.is_empty() { "zh-Hans".into() } else { lang },
    })
}

/// Scans backwards from EOF for the latest valid WuWa gacha URL (`O(distance from EOF)`).
pub fn extract_latest_gacha_url_from_log(log_content: &str) -> Option<String> {
    const NEEDLE: &str = "https://aki-gm-resources";
    let clean = strip_all_boms(log_content);
    let mut cursor = clean.len();
    while let Some(pos) = clean[..cursor].rfind(NEEDLE) {
        let rest = &clean[pos + NEEDLE.len()..];
        let after = rest.strip_prefix("-oversea").unwrap_or(rest).strip_prefix(".aki-game.")
            .and_then(|s| s.strip_prefix("com").or_else(|| s.strip_prefix("net")))
            .and_then(|s| s.strip_prefix("/aki/gacha/index.html#/record"));
        if let Some(tail) = after {
            let end = tail.find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>' | '`' | '\\')).unwrap_or(tail.len());
            if end > 0 {
                let prefix_len = clean.len() - pos - tail.len();
                let cand = clean[pos..pos + prefix_len + end]
                    .trim_end_matches(['"', '\'', '`', ')', '>', ']', ',', ';']);
                if parse_gacha_record_url(cand).is_some() { return Some(cand.into()); }
            }
        }
        cursor = pos;
    }
    None
}

fn classify_resource_type(raw: &str) -> &'static str {
    if raw.contains("角色") || raw.contains("共鳴者") || raw.contains("共鸣者") { return "角色"; }
    let l = raw.to_ascii_lowercase();
    if l.contains("resonator") || l.contains("character") { "角色" } else { "武器" }
}

fn system_time_iso(t: SystemTime) -> String { DateTime::<Utc>::from(t).to_rfc3339_opts(SecondsFormat::Millis, true) }

#[cfg(windows)]
fn read_reg_sz(root: windows_sys::Win32::System::Registry::HKEY, subkey: &str, val_name: &str) -> Option<String> {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, KEY_READ, REG_EXPAND_SZ, REG_SZ,
    };
    unsafe {
        let sk: Vec<u16> = subkey.encode_utf16().chain(Some(0)).collect();
        let mut hkey: HKEY = std::ptr::null_mut();
        if RegOpenKeyExW(root, sk.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return None;
        }
        let vn: Vec<u16> = val_name.encode_utf16().chain(Some(0)).collect();
        let (mut ty, mut size) = (0u32, 0u32);
        let ok = RegQueryValueExW(hkey, vn.as_ptr(), std::ptr::null_mut(), &mut ty, std::ptr::null_mut(), &mut size);
        let mut res = None;
        if ok == 0 && (ty == REG_SZ || ty == REG_EXPAND_SZ) && (2..=65_536).contains(&size) {
            let wide_len = (size as usize).div_ceil(2);
            let mut wide = vec![0u16; wide_len];
            let mut cap = (wide_len * 2) as u32;
            if RegQueryValueExW(hkey, vn.as_ptr(), std::ptr::null_mut(), &mut ty, wide.as_mut_ptr().cast(), &mut cap) == 0 {
                let used = ((cap as usize) / 2).min(wide.len());
                let end = wide[..used].iter().position(|&c| c == 0).unwrap_or(used);
                let clean = String::from_utf16_lossy(&wide[..end]).trim().trim_matches('"').to_string();
                if !clean.is_empty() {
                    res = Some(clean);
                }
            }
        }
        RegCloseKey(hkey);
        res
    }
}

#[cfg(windows)]
fn query_registry_install_paths() -> Vec<(PathBuf, ServerRegion)> {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER as HKCU, HKEY_LOCAL_MACHINE as HKLM};
    const UNINST: &str = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\";
    const WOW: &str = "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\";
    let queries = [
        (HKLM, format!("{WOW}KRInstall Wuthering Waves"), "InstallPath", Some(ServerRegion::Cn)),
        (HKLM, format!("{WOW}KRInstall Wuthering Waves Overseas"), "InstallPath", Some(ServerRegion::Global)),
        (HKLM, format!("{UNINST}KRInstall Wuthering Waves"), "InstallPath", Some(ServerRegion::Cn)),
        (HKCU, "Software\\KuroGames\\Wuthering Waves".into(), "InstallPath", Some(ServerRegion::Cn)),
        (HKLM, format!("{UNINST}Wuthering Waves"), "InstallPath", None),
        (HKLM, format!("{UNINST}Wuthering Waves"), "InstallLocation", None),
        (HKLM, format!("{WOW}Wuthering Waves"), "InstallLocation", None),
    ];
    queries
        .iter()
        .filter_map(|(root, sk, vn, hint)| {
            let p = read_reg_sz(*root, sk, vn)?;
            let reg = hint.unwrap_or_else(|| {
                if p.to_ascii_lowercase().contains("oversea") { ServerRegion::Global } else { ServerRegion::Cn }
            });
            Some((PathBuf::from(p), reg))
        })
        .collect()
}

#[cfg(not(windows))]
fn query_registry_install_paths() -> Vec<(PathBuf, ServerRegion)> {
    Vec::new()
}

pub struct LocalGameConnector;

impl LocalGameConnector {
    pub fn discover_installations(&self) -> Vec<GameInstallInfo> {
        let mut candidates: Vec<(PathBuf, ServerRegion, &str)> = query_registry_install_paths()
            .into_iter()
            .map(|(p, r)| (p, r, "registry"))
            .collect();
        for drive in ['C', 'D', 'E', 'F', 'G', 'H'] {
            let root = format!("{drive}:\\");
            if Path::new(&root).exists() {
                for (prefix, leaf, region) in DRIVE_PREFIXES {
                    candidates.push((Path::new(&root).join(prefix).join(leaf), *region, "scan"));
                }
            }
        }
        let mut seen = HashSet::new();
        candidates
            .into_iter()
            .filter(|(dir, _, _)| seen.insert(dir.to_string_lossy().to_ascii_lowercase()))
            .map(|(dir, region, source)| self.inspect_directory(&dir.to_string_lossy(), region, source))
            .filter(|info| info.found)
            .collect()
    }

    pub fn inspect_directory(&self, input_path: &str, region_hint: ServerRegion, source: &str) -> GameInstallInfo {
        let clean_path = input_path.trim();
        let input = PathBuf::from(clean_path);
        let (mut log_path, mut install_path, mut candidate_logs) = (None, input.clone(), Vec::new());

        if clean_path.to_ascii_lowercase().ends_with(".log") && input.exists() {
            candidate_logs.push(input.clone());
            log_path = Some(input.clone());
            if let Some(root) = input.ancestors().nth(4) {
                install_path = root.to_path_buf();
            }
        } else {
            for base in [input.clone(), input.join("Wuthering Waves Game")] {
                for rel in LOG_REL_PATHS {
                    let p = rel.iter().fold(base.clone(), |acc, seg| acc.join(seg));
                    if p.exists() {
                        if log_path.is_none() {
                            log_path = Some(p.clone());
                            install_path = base.clone();
                        }
                        candidate_logs.push(p);
                    }
                }
            }
        }

        let Some(found_log) = log_path.filter(|p| p.exists()) else {
            return GameInstallInfo {
                found: false, region: region_hint,
                log_path: install_path.join("Client\\Saved\\Logs\\Client.log").to_string_lossy().into(),
                install_path: install_path.to_string_lossy().into(),
                log_updated_at: None, detected_gacha_url: None, source: source.into(),
            };
        };

        let log_updated_at = fs::metadata(&found_log).and_then(|m| m.modified()).ok().map(system_time_iso);
        let (mut detected_gacha_url, mut detected_region) = (None, region_hint);
        for log_file in &candidate_logs {
            let Ok(meta) = fs::metadata(log_file) else { continue };
            let sz = meta.len();
            let mut url = read_tail_chunk(log_file, sz, TAIL_PRIMARY_BYTES).ok().and_then(|t| extract_latest_gacha_url_from_log(&t));
            if url.is_none() && sz > TAIL_PRIMARY_BYTES {
                url = read_tail_chunk(log_file, sz, TAIL_FALLBACK_BYTES).ok().and_then(|t| extract_latest_gacha_url_from_log(&t));
            }
            if let Some(u) = url {
                if let Some(p) = parse_gacha_record_url(&u) { detected_region = p.region; }
                detected_gacha_url = Some(u);
                break;
            }
        }
        GameInstallInfo {
            found: true, region: detected_region, install_path: install_path.to_string_lossy().into(),
            log_path: found_log.to_string_lossy().into(), log_updated_at, detected_gacha_url, source: source.into(),
        }
    }

    pub fn parse_game_user_settings_ini(&self, ini_content: &str, raw_ini_path: Option<String>) -> GameGraphicsSettings {
        let mut kv = HashMap::new();
        for line in ini_content.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('[') && !l.starts_with(';')) {
            if let Some((k, v)) = line.split_once('=') { kv.entry(k.trim()).or_insert_with(|| v.trim()); }
        }
        let f = |k: &str| kv.get(k).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite());
        let u = |k: &str| f(k).filter(|v| *v >= 0.0).map(|v| v as u32);
        let b = |k: &str| kv.get(k).and_then(|v| match v.to_ascii_lowercase().as_str() { "true" | "1" => Some(true), "false" | "0" => Some(false), _ => None });
        GameGraphicsSettings {
            resolution_x: u("ResolutionSizeX"), resolution_y: u("ResolutionSizeY"),
            fullscreen_mode: u("FullscreenMode").and_then(|m| ["独占全屏", "无边框窗口全屏", "窗口模式"].get(m as usize).map(|s| (*s).into())),
            frame_rate_limit: f("FrameRateLimit"), vsync: b("bUseVSync"),
            dlss_enabled: b("bEnableDLSS").or_else(|| b("r.NGX.DLSS.Enable")),
            shadow_quality: f("sg.ShadowQuality").map(|s| ["极低", "低", "中", "高", "极高"][s.round().clamp(0.0, 4.0) as usize].into()),
            raw_ini_path,
        }
    }

    pub fn read_game_environment(&self, install_path: &str, region: ServerRegion) -> GameEnvironmentSnapshot {
        let inspected = self.inspect_directory(install_path, region, "manual");
        let root_dir = PathBuf::from(&inspected.install_path);
        let log_size_bytes = if inspected.found { fs::metadata(&inspected.log_path).map(|m| m.len()).unwrap_or(0) } else { 0 };
        let graphics = ["WindowsNoEditor", "WindowsClient"].iter().find_map(|sub| {
            let p = root_dir.join("Client\\Saved\\Config").join(sub).join("GameUserSettings.ini");
            Some(self.parse_game_user_settings_ini(&decode_buffer_safe(&fs::read(&p).ok()?), Some(p.to_string_lossy().into())))
        });
        let screenshot_dir = root_dir.join("Client\\Saved\\ScreenShot");
        let mut items: Vec<_> = fs::read_dir(&screenshot_dir).into_iter().flatten().flatten().filter_map(|e| {
            let path = e.path();
            let ext = path.extension()?.to_str()?.to_ascii_lowercase();
            let meta = e.metadata().ok().filter(|m| m.is_file() && matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp"))?;
            Some((e.file_name().to_string_lossy().to_string(), path, ext, meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len()))
        }).collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.3));
        let screenshot_count = items.len();
        let recent_screenshots = items.into_iter().take(12).map(|(file_name, full_path, ext, mtime, size_bytes)| {
            let thumbnail_data_url = (size_bytes <= MAX_THUMBNAIL_BYTES).then(|| fs::read(&full_path).ok()).flatten().map(|bytes| {
                let mime = match ext.as_str() { "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", _ => "image/png" };
                format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
            });
            GameScreenshotItem { file_name, file_path: full_path.to_string_lossy().into(), created_at: system_time_iso(mtime), size_bytes, thumbnail_data_url }
        }).collect();
        GameEnvironmentSnapshot {
            install_path: inspected.install_path, region: inspected.region, log_path: inspected.log_path, log_size_bytes,
            log_updated_at: inspected.log_updated_at, has_gacha_url: inspected.detected_gacha_url.is_some(),
            graphics, screenshot_dir: screenshot_dir.to_string_lossy().into(), screenshot_count, recent_screenshots,
        }
    }
}

// ============================================================================
// Official Gacha API Connector (CN direct / Global proxy, 7 banners)
// ============================================================================

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KuroGachaApiItem {
    #[serde(default)] resource_id: Option<Value>,
    #[serde(default)] quality_level: Option<Value>,
    #[serde(default)] resource_type: Option<String>,
    #[serde(default)] name: Option<String>,
    #[serde(default)] count: Option<Value>,
    #[serde(default)] time: Option<String>,
}

#[derive(Debug, Deserialize)]
struct KuroGachaApiResponse {
    code: i64,
    #[serde(default)] message: Option<String>,
    #[serde(default)] data: Option<Vec<KuroGachaApiItem>>,
}

fn value_to_i64(v: Option<&Value>, fallback: i64) -> i64 {
    match v {
        Some(Value::Number(n)) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)).unwrap_or(fallback),
        Some(Value::String(s)) => s.trim().parse::<i64>().unwrap_or(fallback),
        _ => fallback,
    }
}

fn clamp_quality(q: i64) -> u8 {
    match q { 5 => 5, 4 => 4, _ => 3 }
}

fn classify_gacha_err(err: &reqwest::Error, banner: &str) -> String {
    if is_timeout_error(err) {
        format!("拉取【{banner}】超时，请检查网络连接或代理设置后重试。")
    } else if is_network_error(err) {
        format!("无法连接官方唤取服务器（{banner}），请检查网络后重试。")
    } else {
        format!("拉取【{banner}】失败：{err}")
    }
}

fn is_expired_msg(msg: &str) -> bool {
    let l = msg.to_ascii_lowercase();
    ["expire", "invalid", "token", "auth"].iter().any(|k| l.contains(k)) || msg.contains("过期") || msg.contains("失效")
}

pub struct GachaApiConnector;

impl GachaApiConnector {
    pub async fn fetch_by_url<F>(
        &self,
        http: &HttpClients,
        raw_url: &str,
        on_progress: F,
    ) -> Result<(String, ServerRegion, Vec<GachaRecord>), String>
    where
        F: FnMut(ImportProgressEvent),
    {
        self.fetch_by_url_with_override(http, raw_url, None, 200, on_progress).await
    }

    pub async fn fetch_by_url_with_override<F>(
        &self,
        http: &HttpClients,
        raw_url: &str,
        api_base_override: Option<&str>,
        throttle_ms: u64,
        mut on_progress: F,
    ) -> Result<(String, ServerRegion, Vec<GachaRecord>), String>
    where
        F: FnMut(ImportProgressEvent),
    {
        let parsed = parse_gacha_record_url(raw_url).ok_or_else(|| {
            "唤取链接无效：未检测到完整的 player_id、svr_id 与 record_id 参数，请重新复制或扫描游戏日志。".to_string()
        })?;
        let client = if api_base_override.is_some() || parsed.region == ServerRegion::Cn {
            http.direct_client()
        } else {
            http.proxy_client()
        };
        let api_base = api_base_override.unwrap_or(&parsed.api_base);
        let (mut collected, mut seq, stamp) = (Vec::new(), 1usize, Utc::now().timestamp_millis());

        for (i, (code, banner)) in ALL_BANNERS.iter().enumerate() {
            on_progress(ImportProgressEvent {
                stage: "fetching".into(),
                banner_name: Some((*banner).into()),
                fetched_count: collected.len(),
                message: format!("正在拉取【{banner}】({}/{})...", i + 1, ALL_BANNERS.len()),
            });
            let body = json!({
                "cardPoolId": parsed.card_pool_id, "cardPoolType": code.parse::<u32>().unwrap_or(1),
                "languageCode": parsed.language_code, "playerId": parsed.player_id,
                "recordId": parsed.record_id, "serverId": parsed.svr_id,
            });
            let resp = send_with_retry(2, || {
                client.post(api_base).timeout(Duration::from_secs(15))
                    .header("Content-Type", "application/json").header("Accept", "application/json")
                    .json(&body).send()
            }).await.map_err(|e| classify_gacha_err(&e, banner))?;

            let status = resp.status().as_u16();
            if status == 429 {
                return Err(format!("唤取服务器请求过于频繁（{banner}），请稍候 10 秒再重试。"));
            }
            if !resp.status().is_success() {
                return Err(format!("唤取服务器响应异常 HTTP {status}（{banner}），请稍后重试。"));
            }
            let text = resp.text().await.map_err(|e| classify_gacha_err(&e, banner))?;
            let json: KuroGachaApiResponse = serde_json::from_str(strip_all_boms(&text).trim())
                .map_err(|e| format!("拉取【{banner}】响应解析失败：{e}"))?;
            if json.code != 0 {
                let msg = json.message.as_deref().unwrap_or("");
                if json.code == -1 || is_expired_msg(msg) {
                    return Err("唤取链接已过期或失效。请先在《鸣潮》游戏内重新打开「唤取 → 唤取记录」翻页后再重新扫描。".into());
                }
                return Err(if msg.is_empty() { format!("官方接口返回错误码 {}", json.code) } else { format!("官方接口返回错误 ({})：{msg}", json.code) });
            }
            for item in json.data.unwrap_or_default().into_iter().rev() {
                collected.push(GachaRecord {
                    id: format!("api_{}_{}_{}_{}", parsed.player_id, code, stamp, seq),
                    card_pool_type: (*code).into(),
                    resource_id: value_to_i64(item.resource_id.as_ref(), 0),
                    quality_level: clamp_quality(value_to_i64(item.quality_level.as_ref(), 3)),
                    resource_type: classify_resource_type(item.resource_type.as_deref().unwrap_or("")).into(),
                    name: item.name.as_deref().unwrap_or("未知目标").trim().into(),
                    count: value_to_i64(item.count.as_ref(), 1).max(1) as u32,
                    time: item.time.as_deref().unwrap_or("").trim().into(),
                });
                seq += 1;
            }
            if throttle_ms > 0 && i + 1 < ALL_BANNERS.len() {
                tokio::time::sleep(Duration::from_millis(throttle_ms)).await;
            }
        }

        on_progress(ImportProgressEvent {
            stage: "merging".into(),
            banner_name: None,
            fetched_count: collected.len(),
            message: format!("拉取完成，共获取 {} 条记录，正在去重合并...", collected.len()),
        });
        Ok((parsed.player_id, parsed.region, collected))
    }
}

// ============================================================================
// Universal I/O Connector (JSON / WWGF / UIGF v4 / RFC-4180 CSV)
// ============================================================================

#[derive(Debug, Clone)]
pub struct ParsedImportPayload {
    pub format: ExportFormat,
    pub uid: Option<String>,
    pub region: Option<ServerRegion>,
    pub records: Vec<GachaRecord>,
}

pub fn normalize_banner_type(raw: &str) -> String {
    let s = raw.trim();
    if s.len() == 1 && matches!(s.as_bytes()[0], b'1'..=b'7') {
        return s.into();
    }
    let l = s.to_ascii_lowercase();
    let rules: &[(&[&str], &str)] = &[
        (&["角色活动", "featured resonator", "character event"], "1"),
        (&["武器活动", "featured weapon", "weapon event"], "2"),
        (&["角色常驻", "standard resonator", "standard character"], "3"),
        (&["武器常驻", "standard weapon"], "4"),
        (&["新手自选", "beginner's choice", "choice"], "6"),
        (&["新手", "novice", "beginner"], "5"),
        (&["定向", "giveback"], "7"),
    ];
    for (keys, code) in rules {
        if keys.iter().any(|k| s.contains(k) || l.contains(k)) {
            return (*code).into();
        }
    }
    "1".into()
}

/// RFC-4180 multi-record CSV parser handling quoted commas, escaped `""` quotes, and embedded `\r\n`/`\n` inside quoted fields.
pub fn parse_csv_records(csv_text: &str) -> Vec<Vec<String>> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut cols: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut in_q = false;
    let mut chars = strip_all_boms(csv_text).chars().peekable();

    while let Some(ch) = chars.next() {
        if in_q {
            if ch == '"' && chars.peek() == Some(&'"') {
                chars.next();
                cur.push('"');
            } else if ch == '"' {
                in_q = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' {
            in_q = true;
        } else if ch == ',' {
            cols.push(cur.trim().into());
            cur.clear();
        } else if ch == '\r' || ch == '\n' {
            if ch == '\r' && chars.peek() == Some(&'\n') {
                chars.next();
            }
            cols.push(cur.trim().into());
            cur.clear();
            if cols.iter().any(|c| !c.is_empty()) {
                rows.push(std::mem::take(&mut cols));
            } else {
                cols.clear();
            }
        } else {
            cur.push(ch);
        }
    }
    if !cur.is_empty() || !cols.is_empty() {
        cols.push(cur.trim().into());
        if cols.iter().any(|c| !c.is_empty()) {
            rows.push(cols);
        }
    }
    rows
}

/// RFC-4180 single-row CSV parser handling quoted commas and escaped `""` quotes.
pub fn parse_csv_row(line: &str) -> Vec<String> {
    let (mut cols, mut cur, mut in_q) = (Vec::new(), String::new(), false);
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        if in_q {
            if ch == '"' && chars.peek() == Some(&'"') {
                chars.next();
                cur.push('"');
            } else if ch == '"' {
                in_q = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' {
            in_q = true;
        } else if ch == ',' {
            cols.push(cur.trim().into());
            cur.clear();
        } else {
            cur.push(ch);
        }
    }
    cols.push(cur.trim().into());
    cols
}

fn value_as_string(v: Option<&Value>) -> Option<String> {
    match v {
        Some(Value::String(s)) => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

fn parse_region_opt(raw: Option<&str>) -> ServerRegion {
    if raw.map(|s| s.eq_ignore_ascii_case("global")).unwrap_or(false) { ServerRegion::Global } else { ServerRegion::Cn }
}

fn csv_quote(v: &str) -> String {
    format!("\"{}\"", v.replace('"', "\"\""))
}

pub struct UniversalIOConnector;

impl UniversalIOConnector {
    pub fn parse_import_text(&self, raw_text: &str, file_name: Option<&str>) -> Result<ParsedImportPayload, String> {
        let trimmed = strip_all_boms(raw_text).trim();
        if trimmed.is_empty() {
            return Err("导入内容为空，请选择有效的记录文件。".into());
        }
        if file_name.map(|n| n.to_ascii_lowercase().ends_with(".csv")).unwrap_or(false)
            || (!trimmed.starts_with('{') && !trimmed.starts_with('['))
        {
            return self.parse_csv(trimmed);
        }

        let parsed: Value = serde_json::from_str(trimmed)
            .map_err(|_| "JSON 文件格式损坏或无法解析，请确认文件完整后重试。".to_string())?;
        if let Some(arr) = parsed.as_array() {
            return Ok(ParsedImportPayload { format: ExportFormat::Json, uid: None, region: None, records: self.map_records(arr, "json") });
        }
        let Some(obj) = parsed.as_object() else {
            return Err("未能识别该文件格式。支持原生 JSON、WWGF、UIGF v4 或 CSV。".into());
        };

        if let Some(info) = obj.get("info").and_then(Value::as_object) {
            let is_v4 = obj.contains_key("wuwa")
                || info.get("version").and_then(Value::as_str).map(|v| v.to_ascii_lowercase().starts_with("v4")).unwrap_or(false);
            if is_v4 {
                if let Some(buckets) = obj.get("wuwa").or_else(|| obj.get("list")).and_then(Value::as_array).filter(|b| !b.is_empty()) {
                    let first = &buckets[0];
                    let uid = value_as_string(first.get("uid")).filter(|s| !s.trim().is_empty());
                    let list = first.get("list").and_then(Value::as_array).unwrap_or(buckets);
                    return Ok(ParsedImportPayload { format: ExportFormat::UigfV4, uid, region: None, records: self.map_records(list, "uigf") });
                }
            }
            if let Some(list) = obj.get("list").and_then(Value::as_array) {
                return Ok(ParsedImportPayload {
                    format: ExportFormat::Wwgf,
                    uid: value_as_string(info.get("uid")).filter(|s| !s.trim().is_empty()),
                    region: Some(parse_region_opt(info.get("region").and_then(Value::as_str))),
                    records: self.map_records(list, "wwgf"),
                });
            }
        }
        if let Some(records) = obj.get("records").and_then(Value::as_array) {
            return Ok(ParsedImportPayload {
                format: ExportFormat::Json,
                uid: value_as_string(obj.get("uid")).filter(|s| !s.trim().is_empty()),
                region: Some(parse_region_opt(obj.get("region").and_then(Value::as_str))),
                records: self.map_records(records, "json"),
            });
        }
        Err("未能识别该文件格式。支持原生 JSON、WWGF、UIGF v4 或 CSV。".into())
    }

    fn map_records(&self, list: &[Value], prefix: &str) -> Vec<GachaRecord> {
        let (mut seen, mut out) = (HashSet::with_capacity(list.len()), Vec::with_capacity(list.len()));
        let (stamp, fallback_time) = (Utc::now().timestamp_millis(), Utc::now().format("%Y-%m-%d %H:%M:%S").to_string());
        for (i, val) in list.iter().enumerate() {
            let Some(item) = val.as_object() else { continue };
            let explicit_id = value_as_string(item.get("id")).map(|s| s.trim().to_string()).unwrap_or_default();
            if !explicit_id.is_empty() && !seen.insert(explicit_id.clone()) {
                continue;
            }
            let pool = value_as_string(item.get("cardPoolType").or_else(|| item.get("gacha_type")).or_else(|| item.get("pool"))).unwrap_or_else(|| "1".into());
            let rt = value_as_string(item.get("resourceType").or_else(|| item.get("item_type"))).unwrap_or_default();
            out.push(GachaRecord {
                id: if explicit_id.is_empty() { format!("{prefix}_{stamp}_{i}") } else { explicit_id },
                card_pool_type: normalize_banner_type(&pool),
                resource_id: value_to_i64(item.get("resourceId").or_else(|| item.get("item_id")), 0),
                quality_level: clamp_quality(value_to_i64(item.get("qualityLevel").or_else(|| item.get("rank_type")).or_else(|| item.get("rarity")), 3)),
                resource_type: classify_resource_type(&rt).into(),
                name: value_as_string(item.get("name")).unwrap_or_else(|| "未知目标".into()).trim().into(),
                count: value_to_i64(item.get("count"), 1).max(1) as u32,
                time: value_as_string(item.get("time")).map(|s| s.trim().into()).unwrap_or_else(|| fallback_time.clone()),
            });
        }
        out
    }

    fn parse_csv(&self, csv_text: &str) -> Result<ParsedImportPayload, String> {
        let rows = parse_csv_records(csv_text);
        if rows.len() < 2 {
            return Err("CSV 文件缺少有效数据行，请确认包含表头与至少一条抽卡记录。".into());
        }
        let headers = &rows[0];
        let col = |names: &[&str]| names.iter().find_map(|t| headers.iter().position(|h| h == t));
        let (i_id, i_pool, i_rid, i_q, i_rt, i_name, i_cnt, i_time) = (
            col(&["id"]), col(&["cardPoolType", "卡池"]), col(&["resourceId"]),
            col(&["qualityLevel", "rarity", "星级"]), col(&["resourceType", "类型"]),
            col(&["name", "名称"]), col(&["count"]), col(&["time", "时间"]),
        );
        let (stamp, mut seen, mut records) = (Utc::now().timestamp_millis(), HashSet::with_capacity(rows.len()), Vec::with_capacity(rows.len() - 1));
        for (row_idx, cols) in rows[1..].iter().enumerate() {
            let get = |idx: Option<usize>| idx.and_then(|i| cols.get(i)).map(String::as_str).unwrap_or("");
            let explicit_id = get(i_id).trim();
            if !explicit_id.is_empty() && !seen.insert(explicit_id.to_string()) {
                continue;
            }
            let pool = get(i_pool);
            let name = get(i_name).trim();
            records.push(GachaRecord {
                id: if explicit_id.is_empty() { format!("csv_{stamp}_{row_idx}") } else { explicit_id.into() },
                card_pool_type: normalize_banner_type(if pool.is_empty() { "1" } else { pool }),
                resource_id: get(i_rid).trim().parse::<i64>().unwrap_or(0),
                quality_level: clamp_quality(get(i_q).trim().parse::<i64>().unwrap_or(3)),
                resource_type: classify_resource_type(get(i_rt)).into(),
                name: if name.is_empty() { "未知".into() } else { name.into() },
                count: get(i_cnt).trim().parse::<i64>().unwrap_or(1).max(1) as u32,
                time: get(i_time).trim().into(),
            });
        }
        Ok(ParsedImportPayload { format: ExportFormat::Csv, uid: None, region: None, records })
    }

    pub fn serialize_export(&self, profile: &UidProfile, format: ExportFormat) -> (String, &'static str) {
        let ts = Utc::now().timestamp();
        match format {
            ExportFormat::Wwgf => {
                let list: Vec<Value> = profile.records.iter().map(|r| json!({
                    "cardPoolType": r.card_pool_type, "resourceId": r.resource_id, "qualityLevel": r.quality_level,
                    "resourceType": r.resource_type, "name": r.name, "count": r.count, "time": r.time,
                })).collect();
                let payload = json!({
                    "info": { "uid": profile.uid, "lang": "zh-cn", "export_timestamp": ts,
                        "export_app": "WuWaTools // 鸣潮工坊", "export_app_version": APP_EXPORT_VERSION,
                        "wwgf_version": "v0.1b", "region": profile.region.as_str() },
                    "list": list,
                });
                (serde_json::to_string_pretty(&payload).unwrap_or_default(), "json")
            }
            ExportFormat::UigfV4 => {
                let list: Vec<Value> = profile.records.iter().map(|r| json!({
                    "id": r.id, "gacha_type": r.card_pool_type, "item_id": r.resource_id.to_string(),
                    "rank_type": r.quality_level.to_string(), "item_type": r.resource_type,
                    "name": r.name, "count": r.count.to_string(), "time": r.time,
                })).collect();
                let payload = json!({
                    "info": { "export_timestamp": ts, "export_app": "WuWaTools", "export_app_version": APP_EXPORT_VERSION, "version": "v4.0" },
                    "wuwa": [{ "uid": profile.uid, "timezone": if profile.region == ServerRegion::Cn { 8 } else { 0 }, "list": list }],
                });
                (serde_json::to_string_pretty(&payload).unwrap_or_default(), "json")
            }
            ExportFormat::Csv => {
                let mut out = String::with_capacity(64 + profile.records.len() * 64);
                out.push_str("\u{feff}id,cardPoolType,name,resourceType,qualityLevel,count,time");
                for r in &profile.records {
                    out.push_str(&format!("\n{},{},{},{},{},{},{}",
                        csv_quote(&r.id), r.card_pool_type, csv_quote(&r.name), r.resource_type, r.quality_level, r.count, csv_quote(&r.time)));
                }
                (out, "csv")
            }
            ExportFormat::Json => (serde_json::to_string_pretty(profile).unwrap_or_default(), "json"),
        }
    }
}
