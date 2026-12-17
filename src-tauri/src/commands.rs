use crate::connectors::backup_sync::{
    decrypt_backup_bundle, encrypt_backup_bundle, send_windows_toast, validate_webdav_url,
    webdav_download, webdav_upload,
};
use crate::connectors::catalog::CatalogStore;
use crate::connectors::game_gacha::{
    parse_gacha_record_url, GachaApiConnector, LocalGameConnector, UniversalIOConnector,
};
use crate::connectors::kuro_bbs::{apply_kuro_sync_to_profile, is_valid_captured_token, KuroBbsConnector};
use crate::connectors::list_connector_descriptors;
use crate::connectors::updater::GitHubUpdateConnector;
use crate::http::{parse_json_field, strip_bom, HttpClients, CHROME_UA};
use crate::models::{
    AppearanceSettings, ArtResult, ArtSlot, BackupSyncResult, ClearDemoProfilesResponse,
    ClipboardUrlEvent, ConnectorDescriptor, DeleteProfileResponse, ExportFormat, FileResult,
    GameEnvironmentSnapshot, GameInstallInfo, GitHubReleaseInfo, HotRulesBundle,
    ImportProgressEvent, ImportResult, KuroBbsStatus, KuroLoginResult, KuroSmsResult,
    KuroSyncResult, KuroWidgetResponse, ListProfilesResponse, OcrEchoResult,
    RemoteCatalogSyncResult, ResonatorArtMap, SaveProfileResponse, ServerRegion,
    SimpleActionResult, SnapshotMeta, UidProfile, UpdateDownloadProgress, WebDavStatus,
};
use crate::storage::{sanitize_uid_input, write_bytes_atomic, ArtCache, CredentialVault, ProfileStore};
use base64::Engine;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tokio::sync::oneshot;

pub const EVENT_IMPORT_PROGRESS: &str = "import:progress";
pub const EVENT_CLIPBOARD_URL: &str = "clipboard:urlDetected";
pub const EVENT_UPDATER_PROGRESS: &str = "updater:progress";

const MAX_WALLPAPER_BYTES: u64 = 15 * 1024 * 1024;
const MAX_IMPORT_BYTES: u64 = 50 * 1024 * 1024;
const MAX_RULES_BYTES: u64 = 5 * 1024 * 1024;
static WEBVIEW_SEQ: AtomicU64 = AtomicU64::new(0);

struct AbortOnDrop(JoinHandle<()>);
impl Drop for AbortOnDrop {
    fn drop(&mut self) { self.0.abort(); }
}
const KURO_LOGIN_URL: &str = "https://www.kurobbs.com/mc/home/9";
const KURO_TITLE_PREFIX: &str = "__SOLIS_AUTH__:";
const KURO_GT_PREFIX: &str = "__SOLIS_GT__:";
const KURO_GT_CLOSE: &str = "__SOLIS_GT_CLOSE__";
const KURO_GEETEST_HTML: &str = r#"<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>安全验证 · 请手动完成滑块验证</title><style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0b0d12;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center;padding:20px;box-sizing:border-box}.card{max-width:360px;padding:18px 20px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(232,199,123,.25)}h3{margin:0 0 8px;font-size:15px;color:#e8c77b}p{margin:0;font-size:12px;color:#94a3b8;line-height:1.6}button{margin-top:12px;padding:7px 14px;border-radius:8px;border:0;background:#e8c77b;color:#0b0d12;font-weight:700;font-size:12px;cursor:pointer;display:none}</style><script src="https://static.geetest.com/v4/gt4.js"></script></head><body><div class="card"><h3>库街区安全验证</h3><p id="msg">正在加载极验滑块验证，请手动完成验证以发送短信验证码…</p><button id="retry" onclick="location.reload()">重新加载验证</button></div><script>(function(){const msg=document.getElementById('msg'),btn=document.getElementById('retry');function fail(t){msg.textContent=t;btn.style.display='inline-block';}if(typeof window.initGeetest4!=='function'){fail('极验验证脚本加载失败，请检查网络连接后重试。');return;}window.initGeetest4({captchaId:'3f7e2d848ce0cb7e7d019d621e556ce2',product:'bind',language:'zho'},function(c){c.onReady(function(){msg.textContent='请在弹出窗口中手动完成滑块验证…';c.showCaptcha();});c.onSuccess(function(){const v=c.getValidate();if(v){msg.textContent='验证通过，正在发送短信验证码…';document.title='__SOLIS_GT__:'+JSON.stringify(v);}});c.onClose(function(){document.title='__SOLIS_GT_CLOSE__';});c.onError(function(){fail('验证加载异常，请点击下方按钮重试。');});});})();</script></body></html>"#;

pub struct AppState {
    pub store: Arc<ProfileStore>,
    pub vault: Arc<CredentialVault>,
    pub art_cache: Arc<ArtCache>,
    pub catalog: Arc<CatalogStore>,
    pub http: Arc<HttpClients>,
    pub data_dir: PathBuf,
    pub clipboard_task: Mutex<Option<JoinHandle<()>>>,
    pub app_version: String,
    pub repo_slug: String,
}

/// Strictly allows only `http://` or `https://` URLs (rejects `file://`, `javascript:`, `ms-msdt:`, etc.).
pub fn is_allowed_external_url(raw: &str) -> bool {
    let t = raw.trim();
    let l = t.to_ascii_lowercase();
    (l.starts_with("https://") || l.starts_with("http://"))
        && matches!(url::Url::parse(t).map(|u| u.scheme().to_ascii_lowercase()), Ok(ref s) if s == "https" || s == "http")
}

#[cfg(windows)]
fn shell_open_wide(target: &str) -> bool {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let verb: Vec<u16> = "open\0".encode_utf16().collect();
    let file: Vec<u16> = target.encode_utf16().chain(std::iter::once(0)).collect();
    let res = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    (res as isize) > 32
}
#[cfg(not(windows))]
fn shell_open_wide(_: &str) -> bool { false }

fn import_records_text_impl(store: &ProfileStore, text: &str, file_name: Option<&str>, target_uid: Option<&str>, reason: Option<&str>) -> ImportResult {
    let parsed = match UniversalIOConnector.parse_import_text(text, file_name) { Ok(p) => p, Err(m) => return ImportResult::err(m) };
    let uid = parsed.uid.clone().filter(|s| !s.trim().is_empty())
        .or_else(|| target_uid.map(str::trim).filter(|s| !s.is_empty()).map(str::to_string))
        .unwrap_or_else(|| store.get_active_uid());
    if uid.trim().is_empty() { return ImportResult::err("该文件不含 UID 信息，请先在左上角新建你的 UID 档案后再导入。"); }
    if parsed.uid.is_some() { store.clear_demo_profiles(); }
    let fmt = parsed.format.as_str().to_ascii_uppercase();
    let def_reason = format!("导入 {fmt} 文件前快照");
    match store.merge_records(&uid, &parsed.records, parsed.region, None, Some(reason.unwrap_or(&def_reason))) {
        Ok(m) => {
            store.set_active_uid(&m.profile.uid);
            let total = m.profile.records.len();
            ImportResult {
                success: true, uid: Some(m.profile.uid), added_count: m.added_count, total_count: total, snapshot_id: m.snapshot_id,
                message: format!("已从 {fmt} 导入 {} 条新记录（总计 {total} 条）", m.added_count),
            }
        }
        Err(msg) => ImportResult::err(msg),
    }
}

fn persist_kuro_sync(store: &ProfileStore, uid: &str, res: &KuroSyncResult, reason: &str) {
    let Ok((profile, created)) = store.ensure_profile(uid, res.role_name.as_deref(), ServerRegion::Cn) else { return; };
    let has_data = !res.imported_echoes.is_empty() || !res.imported_builds.is_empty()
        || res.synced_resonators.as_ref().map(|v| !v.is_empty()).unwrap_or(false);
    if has_data {
        if !created && (!profile.echo_inventory.is_empty() || !profile.builds.is_empty()) { let _ = store.create_snapshot(uid, reason); }
        let _ = store.save_profile(apply_kuro_sync_to_profile(&profile, res), false, None);
    }
    store.set_active_uid(uid);
}

// --- Connectors & Profiles ---

#[tauri::command]
pub fn list_connectors() -> Vec<ConnectorDescriptor> { list_connector_descriptors() }

#[tauri::command]
pub fn list_profiles(state: State<'_, AppState>) -> ListProfilesResponse {
    ListProfilesResponse { active_uid: state.store.get_active_uid(), profiles: state.store.list_profiles() }
}

#[tauri::command]
pub fn get_profile(state: State<'_, AppState>, uid: Option<String>) -> Option<Arc<UidProfile>> {
    let target = uid.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| state.store.get_active_uid());
    (!target.is_empty()).then(|| state.store.get_profile_arc(&target)).flatten()
}

#[tauri::command]
pub fn switch_profile(state: State<'_, AppState>, uid: String) -> Option<Arc<UidProfile>> {
    let clean = sanitize_uid_input(&uid)?;
    let profile = state.store.get_profile_arc(&clean)?;
    state.store.set_active_uid(&clean);
    Some(profile)
}

#[tauri::command]
pub fn save_profile(state: State<'_, AppState>, profile: UidProfile, create_snapshot: Option<bool>, reason: Option<String>) -> SaveProfileResponse {
    let uid = profile.uid.clone();
    match state.store.save_profile(profile, create_snapshot.unwrap_or(false), reason.as_deref()) {
        Ok((saved, snapshot)) => SaveProfileResponse { profile: Some(saved), snapshot },
        Err(_) => SaveProfileResponse { profile: state.store.get_profile(&uid), snapshot: None },
    }
}

#[tauri::command]
pub fn create_profile(state: State<'_, AppState>, uid: String, label: String, region: ServerRegion) -> Result<UidProfile, String> {
    let clean = sanitize_uid_input(&uid).ok_or_else(|| "请输入有效的数字 UID".to_string())?;
    let trimmed = label.trim();
    let (mut p, _) = state.store.ensure_profile(&clean, Some(trimmed), region)?;
    if !trimmed.is_empty() && trimmed != p.label {
        p.label = trimmed.into();
        p = state.store.save_profile(p, false, None)?.0;
    }
    state.store.set_active_uid(&clean);
    Ok(p)
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, uid: String) -> DeleteProfileResponse {
    let ok = state.store.delete_profile(&uid);
    let rem = state.store.list_profiles();
    if !rem.is_empty() && state.store.get_active_uid() == uid { state.store.set_active_uid(&rem[0].uid); }
    DeleteProfileResponse { ok, active_uid: if rem.is_empty() { String::new() } else { state.store.get_active_uid() } }
}

#[tauri::command]
pub fn clear_demo_profiles(state: State<'_, AppState>) -> ClearDemoProfilesResponse {
    let removed = state.store.clear_demo_profiles();
    let profiles = state.store.list_profiles();
    let active_uid = profiles.first().map(|p| p.uid.clone()).unwrap_or_default();
    if !active_uid.is_empty() { state.store.set_active_uid(&active_uid); }
    ClearDemoProfilesResponse { removed, active_uid, profiles }
}

// --- Snapshots, Appearance & Hot Rules ---

#[tauri::command]
pub fn list_snapshots(state: State<'_, AppState>, uid: String) -> Vec<SnapshotMeta> { state.store.list_snapshots(&uid) }

#[tauri::command]
pub fn create_snapshot(state: State<'_, AppState>, uid: String, reason: String) -> Option<SnapshotMeta> { state.store.create_snapshot(&uid, &reason) }

#[tauri::command]
pub fn restore_snapshot(state: State<'_, AppState>, uid: String, snapshot_id: String) -> Option<UidProfile> { state.store.restore_snapshot(&uid, &snapshot_id) }

#[tauri::command]
pub fn get_appearance(state: State<'_, AppState>) -> AppearanceSettings { state.store.get_appearance() }

#[tauri::command]
pub fn save_appearance(state: State<'_, AppState>, settings: AppearanceSettings) -> AppearanceSettings { state.store.save_appearance(settings) }

#[tauri::command]
pub async fn pick_wallpaper() -> Option<String> {
    let path = rfd::AsyncFileDialog::new().set_title("选择终端背景壁纸")
        .add_filter("图片文件", &["png", "jpg", "jpeg", "webp"]).pick_file().await?.path().to_path_buf();
    tokio::task::spawn_blocking(move || {
        if fs::metadata(&path).ok()?.len() > MAX_WALLPAPER_BYTES { return None; }
        let bytes = fs::read(&path).ok()?;
        let mime = match path.extension().and_then(|e| e.to_str()).unwrap_or("png").to_ascii_lowercase().as_str() {
            "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", _ => "image/png",
        };
        Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
    }).await.ok().flatten()
}

#[tauri::command]
pub fn get_hot_rules(state: State<'_, AppState>) -> HotRulesBundle { state.store.get_hot_rules() }

#[tauri::command]
pub fn save_hot_rules(state: State<'_, AppState>, bundle: HotRulesBundle) -> HotRulesBundle { state.store.save_hot_rules(bundle) }

#[tauri::command]
pub async fn import_hot_rules_file(state: State<'_, AppState>) -> Result<Option<HotRulesBundle>, String> {
    let Some(h) = rfd::AsyncFileDialog::new().set_title("导入热更新评分/版本规则 JSON")
        .add_filter("JSON 规则包", &["json"]).pick_file().await else { return Ok(None); };
    let path = h.path().to_path_buf();
    let Some(raw) = tokio::task::spawn_blocking(move || {
        if fs::metadata(&path).ok()?.len() > MAX_RULES_BYTES { return None; }
        fs::read_to_string(&path).ok()
    }).await.ok().flatten() else { return Ok(None); };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(strip_bom(&raw)) else { return Ok(None); };
    let mut cur = state.store.get_hot_rules();
    if let Some(rv) = val["rulesVersion"].as_str() { cur.rules_version = rv.into(); }
    if let Ok(vers) = serde_json::from_value(val["versions"].clone()) { cur.versions = vers; }
    if let Ok(ov) = serde_json::from_value::<std::collections::HashMap<String, std::collections::HashMap<String, f64>>>(val["customWeightsOverride"].clone()) {
        cur.custom_weights_override.extend(ov);
    }
    Ok(Some(state.store.save_hot_rules(cur)))
}

#[tauri::command]
pub fn get_catalog_override(state: State<'_, AppState>) -> Option<serde_json::Value> {
    state.catalog.get_override_json()
}

#[tauri::command]
pub async fn sync_remote_catalog(
    state: State<'_, AppState>,
    custom_url: Option<String>,
) -> Result<RemoteCatalogSyncResult, String> {
    Ok(state.catalog.sync_remote(&state.http, custom_url.as_deref()).await)
}

// --- Local Game, Gacha API & Clipboard Watcher ---

#[tauri::command]
pub async fn discover_game_installs() -> Vec<GameInstallInfo> {
    tokio::task::spawn_blocking(|| LocalGameConnector.discover_installations()).await.unwrap_or_default()
}

#[tauri::command]
pub async fn pick_game_directory() -> Option<GameInstallInfo> {
    let dir = rfd::AsyncFileDialog::new().set_title("选择鸣潮游戏目录或 Client.log 所在目录")
        .pick_folder().await?.path().to_string_lossy().to_string();
    tokio::task::spawn_blocking(move || LocalGameConnector.inspect_directory(&dir, ServerRegion::Cn, "manual")).await.ok()
}

#[tauri::command]
pub async fn read_game_environment(install_path: String, region: Option<ServerRegion>) -> GameEnvironmentSnapshot {
    let reg = region.unwrap_or(ServerRegion::Cn);
    tokio::task::spawn_blocking(move || LocalGameConnector.read_game_environment(&install_path, reg))
        .await.unwrap_or_else(|_| GameEnvironmentSnapshot {
            install_path: String::new(), region: reg, log_path: String::new(), log_size_bytes: 0,
            log_updated_at: None, has_gacha_url: false, graphics: None,
            screenshot_dir: String::new(), screenshot_count: 0, recent_screenshots: Vec::new(),
        })
}

#[tauri::command]
pub fn open_folder(folder_path: String) -> bool {
    let t = folder_path.trim();
    !t.is_empty() && Path::new(t).is_dir() && shell_open_wide(t)
}

#[tauri::command]
pub async fn fetch_gacha_by_url(app: AppHandle, state: State<'_, AppState>, raw_url: String) -> Result<ImportResult, String> {
    let emit_err = |msg: String| {
        let _ = app.emit(EVENT_IMPORT_PROGRESS, ImportProgressEvent { stage: "error".into(), banner_name: None, fetched_count: 0, message: msg.clone() });
        ImportResult::err(msg)
    };
    let app_ev = app.clone();
    let (uid, region, records) = match GachaApiConnector.fetch_by_url(&state.http, &raw_url, move |ev| { let _ = app_ev.emit(EVENT_IMPORT_PROGRESS, ev); }).await {
        Ok(v) => v,
        Err(m) => return Ok(emit_err(m)),
    };
    state.store.clear_demo_profiles();
    match state.store.merge_records(&uid, &records, Some(region), None, Some("官方唤取接口拉取前快照")) {
        Ok(m) => {
            state.store.set_active_uid(&m.profile.uid);
            let total = m.profile.records.len();
            let _ = app.emit(EVENT_IMPORT_PROGRESS, ImportProgressEvent {
                stage: "done".into(), banner_name: None, fetched_count: records.len(),
                message: format!("导入完成：新增 {} 条，共 {total} 条。", m.added_count),
            });
            Ok(ImportResult {
                success: true, uid: Some(m.profile.uid.clone()), added_count: m.added_count, total_count: total,
                snapshot_id: m.snapshot_id, message: format!("成功同步 UID {}（新增 {} 条）", m.profile.uid, m.added_count),
            })
        }
        Err(msg) => Ok(emit_err(msg)),
    }
}

#[tauri::command]
pub fn set_clipboard_watch(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> bool {
    let mut slot = state.clipboard_task.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(h) = slot.take() { h.abort(); }
    if enabled {
        let app_c = app.clone();
        *slot = Some(tauri::async_runtime::spawn(async move {
            let (mut last, mut tick) = (String::new(), tokio::time::interval(std::time::Duration::from_millis(1200)));
            tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                tick.tick().await;
                let txt = tokio::task::spawn_blocking(|| arboard::Clipboard::new().ok().and_then(|mut c| c.get_text().ok()).unwrap_or_default()).await.unwrap_or_default();
                let t = txt.trim();
                if t.is_empty() || t == last { continue; }
                if let Some(p) = parse_gacha_record_url(t) {
                    last = t.into();
                    let _ = app_c.emit(EVENT_CLIPBOARD_URL, ClipboardUrlEvent { raw_url: last.clone(), uid: p.player_id, region: p.region });
                }
            }
        }));
    }
    enabled
}

// --- Universal I/O & PNG Export / Clipboard ---

#[tauri::command]
pub fn import_gacha_text(state: State<'_, AppState>, text: String, file_name: Option<String>, target_uid: Option<String>) -> ImportResult {
    import_records_text_impl(&state.store, &text, file_name.as_deref(), target_uid.as_deref(), None)
}

#[tauri::command]
pub async fn open_import_dialog(state: State<'_, AppState>, target_uid: Option<String>) -> Result<ImportResult, String> {
    let Some(h) = rfd::AsyncFileDialog::new().set_title("选择抽卡记录文件 (JSON / WWGF / UIGF v4 / CSV)")
        .add_filter("抽卡记录文件", &["json", "csv"]).pick_file().await else { return Ok(ImportResult::err("已取消选择文件。")); };
    let path = h.path().to_path_buf();
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("import.json").to_string();
    let read_res = tokio::task::spawn_blocking(move || -> Result<String, String> {
        let meta = fs::metadata(&path).map_err(|e| format!("无法读取文件信息：{e}"))?;
        if meta.len() > MAX_IMPORT_BYTES { return Err("导入文件超过 50MB 上限，已拒绝读取。".into()); }
        fs::read_to_string(&path).map_err(|e| format!("读取文件失败：{e}"))
    }).await.unwrap_or_else(|_| Err("读取文件后台任务异常中断。".into()));
    Ok(match read_res {
        Ok(text) => import_records_text_impl(&state.store, &text, Some(&name), target_uid.as_deref(), Some(&format!("文件导入 ({name})"))),
        Err(e) => ImportResult::err(e),
    })
}

#[tauri::command]
pub async fn export_gacha(state: State<'_, AppState>, uid: String, format: ExportFormat) -> Result<FileResult, String> {
    let Some(profile) = state.store.get_profile_arc(&uid) else { return Ok(FileResult::err("未找到对应 UID 档案。")); };
    let (content, ext) = UniversalIOConnector.serialize_export(&profile, format);
    let fmt = format.as_str().to_ascii_uppercase();
    let def_name = format!("WuWa_{uid}_{}_{}.{ext}", format.as_str(), chrono::Utc::now().timestamp_millis());
    let Some(h) = rfd::AsyncFileDialog::new().set_title(format!("导出 {fmt} 记录"))
        .set_file_name(&def_name).add_filter(&fmt, &[ext]).save_file().await else { return Ok(FileResult::err("已取消导出。")); };
    let path = h.path().to_path_buf();
    let p_str = path.to_string_lossy().to_string();
    let wr = tokio::task::spawn_blocking(move || write_bytes_atomic(&path, content.as_bytes()))
        .await.unwrap_or_else(|_| Err("导出后台任务异常中断。".into()));
    Ok(match wr {
        Ok(()) => FileResult::ok(p_str.clone(), format!("已导出至 {p_str}")),
        Err(e) => FileResult::err(format!("导出失败：{e}")),
    })
}

#[tauri::command]
pub async fn save_png_data_url(data_url: String, default_name: String) -> FileResult {
    let Some(h) = rfd::AsyncFileDialog::new().set_title("保存 2× 高清分享长图")
        .set_file_name(&default_name).add_filter("PNG 图像", &["png"]).save_file().await else { return FileResult::err("已取消保存。"); };
    let b64 = data_url.strip_prefix("data:image/png;base64,").unwrap_or(&data_url).trim();
    let bytes = match base64::engine::general_purpose::STANDARD.decode(b64) { Ok(b) => b, Err(e) => return FileResult::err(format!("PNG 解码失败：{e}")) };
    let path = h.path().to_path_buf();
    let p_str = path.to_string_lossy().to_string();
    let wr = tokio::task::spawn_blocking(move || write_bytes_atomic(&path, &bytes))
        .await.unwrap_or_else(|_| Err("保存图片后台任务异常中断。".into()));
    match wr {
        Ok(()) => FileResult::ok(p_str.clone(), format!("已保存高清长图至 {p_str}")),
        Err(e) => FileResult::err(format!("保存失败：{e}")),
    }
}

#[tauri::command]
pub async fn copy_png_to_clipboard(data_url: String) -> bool {
    tokio::task::spawn_blocking(move || {
        let b64 = data_url.strip_prefix("data:image/png;base64,").unwrap_or(&data_url).trim();
        let bytes = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
        let rgba = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png).ok()?.to_rgba8();
        let (w, h) = rgba.dimensions();
        arboard::Clipboard::new().ok()?.set_image(arboard::ImageData {
            width: w as usize, height: h as usize, bytes: std::borrow::Cow::Owned(rgba.into_raw()),
        }).ok()
    }).await.ok().flatten().is_some()
}

// --- KuroBBS Sync & Isolated WebView2 Login Capture ---

const KURO_CAPTURE_INIT_SCRIPT: &str = r#"(function(){
if(window.__solisAuthHooked)return;window.__solisAuthHooked=true;
let sent=false,timer=null;
const state={token:'',devCode:'',did:'',bat:'',userId:''};
const xhrMap=new WeakMap();
const stripQ=v=>typeof v==='string'?v.trim().replace(/^"+|"+$/g,'').trim():'';
const valid=v=>{const c=stripQ(v);if(c.length<16)return false;const l=c.toLowerCase();return l!=='null'&&l!=='undefined'&&!l.startsWith('bearer null')&&!l.startsWith('bearer undefined');};
const nonEmpty=v=>{const c=stripQ(v);return c&&c.toLowerCase()!=='null'&&c.toLowerCase()!=='undefined'?c:'';};
const flush=()=>{
  if(sent||!valid(state.token))return;
  sent=true;if(timer){clearTimeout(timer);timer=null;}
  try{document.title='__SOLIS_AUTH__:'+JSON.stringify({token:state.token,devCode:state.devCode||state.did||'',did:state.did||state.devCode||'',bat:state.bat||'',userId:state.userId||''});}catch(_){}
};
const merge=p=>{
  if(sent||!p)return;
  if(valid(p.token))state.token=stripQ(p.token);
  const dc=nonEmpty(p.devCode),di=nonEmpty(p.did),bt=nonEmpty(p.bat),ui=nonEmpty(p.userId);
  if(dc)state.devCode=dc;if(di)state.did=di;if(bt)state.bat=bt;if(ui)state.userId=ui;
  if(!valid(state.token))return;
  if(state.devCode||state.did){flush();}
  else if(!timer){timer=setTimeout(flush,2500);}
};
const pick=(k,v,a)=>{
  if(!k||typeof v!=='string')return;
  const kl=String(k).toLowerCase();
  if(kl==='token')a.token=v;
  else if(kl==='devcode')a.devCode=v;
  else if(kl==='did')a.did=v;
  else if(kl==='b-at'||kl==='bat')a.bat=v;
};
const inspect=h=>{
  if(!h)return;
  const a={token:'',devCode:'',did:'',bat:'',userId:''};
  if(typeof Headers!=='undefined'&&h instanceof Headers)h.forEach((v,k)=>pick(k,v,a));
  else if(Array.isArray(h))h.forEach(p=>Array.isArray(p)&&p.length>=2&&pick(p[0],p[1],a));
  else if(typeof h==='object')Object.keys(h).forEach(k=>pick(k,h[k],a));
  if(a.token||a.devCode||a.did||a.bat)merge(a);
};
const oFetch=window.fetch;
if(typeof oFetch==='function')window.fetch=function(i,n){try{n&&n.headers&&inspect(n.headers);i&&typeof i==='object'&&i.headers&&inspect(i.headers);}catch(_){}return oFetch.apply(this,arguments);};
const oOpen=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(){try{xhrMap.set(this,{});}catch(_){}return oOpen.apply(this,arguments);};
const oHdr=XMLHttpRequest.prototype.setRequestHeader;
XMLHttpRequest.prototype.setRequestHeader=function(k,v){try{let m=xhrMap.get(this);if(!m){m={};xhrMap.set(this,m);}if(k&&typeof v==='string')m[String(k).toLowerCase()]=v;}catch(_){}return oHdr.apply(this,arguments);};
const oSend=XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.send=function(){try{const m=xhrMap.get(this);if(m)inspect(m);}catch(_){}return oSend.apply(this,arguments);};
const scan=()=>{
  if(sent)return;
  try{
    const ls=window.localStorage;
    let tok=ls.getItem('token')||ls.getItem('kuro_token')||ls.getItem('user_token')||'';
    const dc=ls.getItem('devCode')||ls.getItem('kuro_devCode')||'';
    let di=ls.getItem('did')||ls.getItem('kuro_did')||'';
    const bat=ls.getItem('b-at')||ls.getItem('bat')||'';
    let uid=ls.getItem('userId')||ls.getItem('user_id')||'';
    if(!di){try{const sd=JSON.parse(ls.getItem('sensorsdata2015jssdkcross')||'{}');if(sd&&typeof sd.distinct_id==='string')di=sd.distinct_id;}catch(_){}}
    if(!valid(tok)&&document.cookie){
      for(const seg of document.cookie.split(';')){
        const i=seg.indexOf('=');if(i<=0)continue;
        const k=seg.slice(0,i).trim();if(k!=='token'&&k!=='user_token')continue;
        let v=seg.slice(i+1).trim();try{v=decodeURIComponent(v);}catch(_){}
        if(valid(v)){tok=v;break;}
      }
    }
    if(valid(tok)||dc||di||bat||uid)merge({token:tok,devCode:dc,did:di,bat:bat,userId:uid});
  }catch(_){}
};
setInterval(scan,800);window.addEventListener('load',scan);
})();"#;

#[tauri::command]
pub fn get_kuro_status(state: State<'_, AppState>) -> KuroBbsStatus { KuroBbsConnector.get_status(&state.vault) }

#[tauri::command]
pub fn save_kuro_token(state: State<'_, AppState>, token: String, dev_code: Option<String>, uid: Option<String>) -> KuroBbsStatus {
    KuroBbsConnector.save_token(&state.vault, &token, dev_code.as_deref(), uid.as_deref())
}

#[tauri::command]
pub fn clear_kuro_token(state: State<'_, AppState>) -> KuroBbsStatus { KuroBbsConnector.clear_token(&state.vault) }

async fn close_webview_and_wait(app: &AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.close();
        for _ in 0..30 {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            if app.get_webview_window(label).is_none() { break; }
        }
    }
}

fn sweep_stale_webview_dirs(parent: &Path, keep: Option<&Path>) {
    if let Ok(entries) = fs::read_dir(parent) {
        for e in entries.flatten() {
            let p = e.path();
            if keep.is_some_and(|k| k == p) { continue; }
            let _ = if p.is_dir() { fs::remove_dir_all(&p) } else { fs::remove_file(&p) };
        }
    }
}

async fn run_visible_geetest_window(app: &AppHandle) -> Result<String, String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("无法启动本地安全验证页面：{e}"))?;
    let port = listener.local_addr().map_err(|e| format!("读取本地验证端口失败：{e}"))?.port();
    let gt_url = url::Url::parse(&format!("http://127.0.0.1:{port}/"))
        .map_err(|e| format!("构造验证页面地址失败：{e}"))?;

    let _server_guard = AbortOnDrop(tauri::async_runtime::spawn(async move {
        let html_bytes = KURO_GEETEST_HTML.as_bytes();
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
            html_bytes.len()
        );
        for _ in 0..32 {
            let Ok(Ok((mut stream, _))) = tokio::time::timeout(std::time::Duration::from_secs(180), listener.accept()).await else {
                break;
            };
            let mut buf = [0u8; 1024];
            let n = tokio::time::timeout(std::time::Duration::from_secs(5), stream.read(&mut buf))
                .await.ok().and_then(Result::ok).unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            if req.starts_with("GET /favicon.ico") {
                let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n").await;
            } else {
                let _ = stream.write_all(resp.as_bytes()).await;
                let _ = stream.write_all(html_bytes).await;
            }
            let _ = stream.shutdown().await;
        }
    }));

    close_webview_and_wait(app, "kuro-geetest").await;
    let label = if app.get_webview_window("kuro-geetest").is_none() {
        "kuro-geetest".to_string()
    } else {
        format!("kuro-geetest-{}", WEBVIEW_SEQ.fetch_add(1, Ordering::Relaxed))
    };

    let (tx, rx) = oneshot::channel::<Result<String, String>>();
    let tx_slot = Arc::new(Mutex::new(Some(tx)));
    let (tx_title, tx_close) = (Arc::clone(&tx_slot), Arc::clone(&tx_slot));

    let win = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(gt_url))
        .title("安全验证 · 请手动完成滑块验证")
        .inner_size(460.0, 480.0)
        .center()
        .user_agent(CHROME_UA)
        .additional_browser_args("--no-proxy-server")
        .on_navigation(|u| matches!(u.scheme(), "https" | "http" | "about" | "data"))
        .on_document_title_changed(move |w, title| {
            if let Some(payload) = title.strip_prefix(KURO_GT_PREFIX) {
                let clean = payload.trim();
                if !clean.is_empty() && serde_json::from_str::<serde_json::Value>(clean).is_ok() {
                    if let Some(s) = tx_title.lock().unwrap_or_else(|e| e.into_inner()).take() {
                        let _ = s.send(Ok(clean.to_string()));
                    }
                    let _ = w.close();
                }
            } else if title == KURO_GT_CLOSE {
                if let Some(s) = tx_title.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    let _ = s.send(Err("已取消安全滑块验证。".into()));
                }
                let _ = w.close();
            }
        })
        .build()
        .map_err(|e| format!("无法打开极验安全验证窗口：{e}"))?;

    win.on_window_event(move |ev| {
        if matches!(ev, WindowEvent::Destroyed) {
            if let Some(s) = tx_close.lock().unwrap_or_else(|e| e.into_inner()).take() {
                let _ = s.send(Err("已关闭安全验证窗口，未发送短信验证码。".into()));
            }
        }
    });

    let outcome = match tokio::time::timeout(std::time::Duration::from_secs(180), rx).await {
        Ok(Ok(r)) => r,
        Ok(Err(_)) => Err("安全验证窗口已关闭。".into()),
        Err(_) => Err("安全验证超时（3 分钟），请重新点击获取验证码。".into()),
    };
    if let Some(w) = app.get_webview_window(&label) { let _ = w.close(); }
    outcome
}

#[tauri::command]
pub async fn send_kuro_sms_code(
    app: AppHandle,
    state: State<'_, AppState>,
    mobile: String,
    dev_code: Option<String>,
) -> Result<KuroSmsResult, String> {
    let first = KuroBbsConnector.send_sms_code(&state.http, &mobile, dev_code.as_deref(), None).await;
    if !first.need_gee_test {
        return Ok(first);
    }
    match run_visible_geetest_window(&app).await {
        Ok(gt_json) => Ok(
            KuroBbsConnector
                .send_sms_code(&state.http, &mobile, first.dev_code.as_deref(), Some(&gt_json))
                .await,
        ),
        Err(msg) => Ok(KuroSmsResult {
            success: false,
            need_gee_test: true,
            dev_code: first.dev_code,
            message: msg,
        }),
    }
}

#[tauri::command]
pub async fn login_kuro_sms_code(
    state: State<'_, AppState>,
    mobile: String,
    code: String,
    dev_code: Option<String>,
    uid: Option<String>,
) -> Result<KuroLoginResult, String> {
    Ok(KuroBbsConnector
        .login_with_sms_code(&state.http, &state.vault, &mobile, &code, dev_code.as_deref(), uid.as_deref())
        .await)
}

#[tauri::command]
pub async fn open_kuro_login_window(app: AppHandle, state: State<'_, AppState>, uid: Option<String>) -> Result<KuroLoginResult, String> {
    close_webview_and_wait(&app, "kuro-login").await;
    let label = if app.get_webview_window("kuro-login").is_none() {
        "kuro-login".to_string()
    } else {
        format!("kuro-login-{}", WEBVIEW_SEQ.fetch_add(1, Ordering::Relaxed))
    };

    let webview_root = state.data_dir.join("kuro-auth-webview");
    let seq = WEBVIEW_SEQ.fetch_add(1, Ordering::Relaxed);
    let session_dir = webview_root.join(format!("s_{}_{seq}", chrono::Utc::now().timestamp_millis()));
    let _ = fs::create_dir_all(&session_dir);
    sweep_stale_webview_dirs(&webview_root, Some(&session_dir));

    let target_url = match url::Url::parse(KURO_LOGIN_URL) { Ok(u) => u, Err(e) => return Ok(KuroLoginResult::err(format!("登录地址解析失败：{e}"))) };
    let (tx, rx) = oneshot::channel::<KuroLoginResult>();
    let tx_slot = Arc::new(Mutex::new(Some(tx)));
    let (vault, uid_cb, tx_title, tx_close) = (Arc::clone(&state.vault), uid, Arc::clone(&tx_slot), Arc::clone(&tx_slot));

    let win = match WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(target_url))
        .title("库街区安全登录 · 登录完成后将自动加密提取 Token").inner_size(1080.0, 760.0).center()
        .user_agent(CHROME_UA).additional_browser_args("--no-proxy-server").data_directory(session_dir.clone())
        .initialization_script(KURO_CAPTURE_INIT_SCRIPT)
        .on_navigation(|u| matches!(u.scheme(), "https" | "http" | "about" | "data"))
        .on_document_title_changed(move |w, title| {
            let Some(p) = title.strip_prefix(KURO_TITLE_PREFIX).and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok()) else { return; };
            let token = p["token"].as_str().unwrap_or("").trim();
            if !is_valid_captured_token(token) { return; }
            let pick_str = |k: &str| p[k].as_str().map(str::trim).filter(|s| !s.is_empty());
            let dev_code = pick_str("devCode").or_else(|| pick_str("did"));
            let user_id = pick_str("userId");
            let bat = pick_str("bat");
            if let Some(sender) = tx_title.lock().unwrap_or_else(|e| e.into_inner()).take() {
                let res = match vault.save_kuro_session(token, dev_code, uid_cb.as_deref(), user_id, bat) {
                    Ok(()) => KuroLoginResult {
                        success: true, has_token: Some(true),
                        message: "已自动捕获库街区登录 Token 与设备指纹并通过 Windows DPAPI 加密保存，正在自动同步数据...".into(),
                    },
                    Err(e) => KuroLoginResult::err(format!("捕获 Token 后加密保存失败：{e}")),
                };
                let _ = w.close();
                let _ = sender.send(res);
            }
        }).build()
    {
        Ok(w) => w,
        Err(e) => {
            let _ = fs::remove_dir_all(&session_dir);
            return Ok(KuroLoginResult::err(format!("无法打开库街区登录窗口：{e}")));
        }
    };

    win.on_window_event(move |ev| {
        if matches!(ev, WindowEvent::Destroyed) {
            if let Some(s) = tx_close.lock().unwrap_or_else(|e| e.into_inner()).take() {
                let _ = s.send(KuroLoginResult::err("登录窗口已关闭，未检测到有效库街区 Token（如已登录可重新打开或手动粘贴）。"));
            }
        }
    });
    let outcome = match tokio::time::timeout(std::time::Duration::from_secs(900), rx).await {
        Ok(Ok(r)) => r,
        Ok(Err(_)) => KuroLoginResult::err("登录流程已中止，请重试。"),
        Err(_) => KuroLoginResult::err("库街区登录窗口超时（15 分钟），请重新打开登录。"),
    };
    if let Some(w) = app.get_webview_window(&label) { let _ = w.close(); }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(800)).await;
        let _ = fs::remove_dir_all(&session_dir);
    });
    Ok(outcome)
}

#[tauri::command]
pub async fn fetch_kuro_widget(state: State<'_, AppState>, uid: Option<String>) -> Result<KuroWidgetResponse, String> {
    let mut res = KuroBbsConnector.fetch_widget_summary(&state.http, &state.vault, uid.as_deref()).await;
    if res.success {
        if let Some(ref w) = res.widget {
            let cand = if !w.uid.trim().is_empty() { w.uid.as_str() } else { res.uid.as_deref().or(uid.as_deref()).unwrap_or("") };
            if let Some(resolved) = sanitize_uid_input(cand) {
                let lbl = (!w.role_name.trim().is_empty()).then_some(w.role_name.as_str());
                if let Ok((mut p, created)) = state.store.ensure_profile(&resolved, lbl, ServerRegion::Cn) {
                    p.kuro_widget = Some(w.clone());
                    let _ = state.store.save_profile(p, false, None);
                    state.store.set_active_uid(&resolved);
                    res.uid = Some(resolved);
                    res.profile_created = Some(created);
                }
            }
        }
    }
    Ok(res)
}

#[tauri::command]
pub fn import_kuro_widget_json(state: State<'_, AppState>, uid: String, json_text: String) -> KuroWidgetResponse {
    let payload: serde_json::Value = match serde_json::from_str(strip_bom(&json_text)) {
        Ok(v) => v, Err(e) => return KuroWidgetResponse::err(format!("总览 JSON 解析失败：{e}")),
    };
    let widget = match KuroBbsConnector.parse_widget_payload(&payload, &uid, "kuro-json") {
        Ok(w) => w, Err(e) => return KuroWidgetResponse::err(format!("总览 JSON 解析失败：{e}")),
    };
    let cand = if !widget.uid.trim().is_empty() { widget.uid.clone() } else if !uid.trim().is_empty() { uid } else { state.store.get_active_uid() };
    let resolved = sanitize_uid_input(&cand);
    if let Some(ref r_uid) = resolved {
        let lbl = (!widget.role_name.trim().is_empty()).then_some(widget.role_name.as_str());
        if let Ok((mut p, _)) = state.store.ensure_profile(r_uid, lbl, ServerRegion::Cn) {
            p.kuro_widget = Some(widget.clone());
            let _ = state.store.save_profile(p, false, None);
            state.store.set_active_uid(r_uid);
        }
    }
    KuroWidgetResponse { success: true, uid: resolved, profile_created: None, widget: Some(widget), message: "已解析并保存库街区总览 JSON".into() }
}

#[tauri::command]
pub async fn sync_kuro_resonators(state: State<'_, AppState>, uid: Option<String>) -> Result<KuroSyncResult, String> {
    let mut res = KuroBbsConnector.sync_resonators(&state.http, &state.vault, uid.as_deref()).await;
    let cand = res.uid.clone().or(uid).filter(|s| !s.trim().is_empty()).unwrap_or_else(|| state.store.get_active_uid());
    if res.success {
        if let Some(r_uid) = sanitize_uid_input(&cand) {
            persist_kuro_sync(&state.store, &r_uid, &res, "库街区声骸同步前快照");
            res.uid = Some(r_uid);
        }
    }
    Ok(res)
}

#[tauri::command]
pub fn import_kuro_json_payload(state: State<'_, AppState>, uid: String, json_text: String) -> KuroSyncResult {
    let payload: serde_json::Value = match serde_json::from_str(strip_bom(&json_text)) {
        Ok(v) => v, Err(e) => return KuroSyncResult::err(format!("JSON 解析失败：{e}")),
    };
    let mut res = KuroBbsConnector.parse_kuro_payload(&payload);
    let as_id = |v: &serde_json::Value| v.as_str().map(str::to_string).or_else(|| v.as_i64().map(|n| n.to_string())).or_else(|| v.as_u64().map(|n| n.to_string()));
    let data = parse_json_field(payload.get("data"));
    let p_uid = payload.get("roleId").and_then(as_id).or_else(|| payload.get("uid").and_then(as_id))
        .or_else(|| data.as_ref().and_then(|d| d.get("roleId").and_then(as_id).or_else(|| d.get("uid").and_then(as_id))))
        .unwrap_or_default();
    let cand = if !uid.trim().is_empty() { uid } else if !p_uid.trim().is_empty() { p_uid } else { state.store.get_active_uid() };
    let resolved = sanitize_uid_input(&cand);
    if res.success && resolved.is_none() { return KuroSyncResult::err("该 JSON 不含 UID 信息，请先在左上角新建 UID 档案后再导入。"); }
    if res.success {
        if let Some(r_uid) = resolved {
            persist_kuro_sync(&state.store, &r_uid, &res, "导入库街区/声骸 JSON 前快照");
            res.uid = Some(r_uid);
        }
    }
    res
}

#[tauri::command]
pub async fn ocr_echo_screenshot() -> OcrEchoResult {
    let Some(h) = rfd::AsyncFileDialog::new()
        .set_title("选择声骸属性截图（支持简中 / 国际服英文）")
        .add_filter("图片文件", &["png", "jpg", "jpeg", "webp", "bmp"])
        .pick_file()
        .await
    else {
        return OcrEchoResult::err("已取消选择声骸截图。");
    };
    let path = h.path().to_path_buf();
    tokio::task::spawn_blocking(move || crate::connectors::echo_ocr::ocr_echo_from_image(&path))
        .await
        .unwrap_or_else(|_| OcrEchoResult::err("OCR 后台任务异常中断。"))
}

// --- Resonator Art Cache, GitHub Releases Updater & Shell ---

#[tauri::command]
pub fn get_all_resonator_art(state: State<'_, AppState>) -> ResonatorArtMap { state.art_cache.get_all_art() }

#[tauri::command]
pub async fn import_art_from_pixiv_or_url(state: State<'_, AppState>, resonator_id: String, slot: ArtSlot, input: String) -> Result<ArtResult, String> {
    Ok(state.art_cache.import_from_pixiv_or_url(&state.http, &resonator_id, slot, &input).await)
}

#[tauri::command]
pub async fn pick_local_character_art(state: State<'_, AppState>, resonator_id: String, slot: ArtSlot) -> Result<ArtResult, String> {
    let title = if slot == ArtSlot::Splash { "选择角色全身立绘/美图图片" } else { "选择角色头像图片" };
    let Some(h) = rfd::AsyncFileDialog::new().set_title(title)
        .add_filter("图片文件", &["png", "jpg", "jpeg", "webp"]).pick_file().await else { return Ok(ArtResult::err("已取消选择图片。")); };
    Ok(match state.art_cache.save_local_file(&resonator_id, slot, h.path(), None) {
        Ok(entry) => ArtResult::ok("已成功保存至本机离线立绘缓存！", entry),
        Err(m) => ArtResult::err(m),
    })
}

#[tauri::command]
pub fn clear_resonator_art(state: State<'_, AppState>, resonator_id: String, slot: Option<ArtSlot>) -> ResonatorArtMap {
    state.art_cache.clear_art(&resonator_id, slot)
}

#[tauri::command]
pub async fn check_for_updates(state: State<'_, AppState>) -> Result<GitHubReleaseInfo, String> {
    Ok(GitHubUpdateConnector::new(state.app_version.clone(), state.repo_slug.clone()).check_for_updates(&state.http).await)
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    asset_name: String,
    expected_sha256: Option<String>,
) -> Result<FileResult, String> {
    let updater = GitHubUpdateConnector::new(state.app_version.clone(), state.repo_slug.clone());
    let app_ev = app.clone();
    let res = updater
        .download_and_install_update(
            &state.http,
            &download_url,
            &asset_name,
            expected_sha256.as_deref(),
            &std::env::temp_dir(),
            move |p: UpdateDownloadProgress| {
                let _ = app_ev.emit(EVENT_UPDATER_PROGRESS, p);
            },
        )
        .await;
    if res.success {
        let app_exit = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(450)).await;
            app_exit.exit(0);
        });
    }
    Ok(res)
}

#[tauri::command]
pub fn open_external_url(url: String) -> bool { is_allowed_external_url(&url) && shell_open_wide(url.trim()) }

// --- Encrypted Backup (.solisbak), WebDAV Cloud Sync & Waveplate Toast ---

const MAX_BACKUP_BYTES: u64 = 50 * 1024 * 1024;

#[tauri::command]
pub async fn export_encrypted_backup(state: State<'_, AppState>, passphrase: String) -> Result<BackupSyncResult, String> {
    if passphrase.trim().is_empty() {
        return Ok(BackupSyncResult::err("请先设置备份加密口令。"));
    }
    let default_name = format!("wuwatools-backup-{}.solisbak", chrono::Local::now().format("%Y%m%d"));
    let Some(h) = rfd::AsyncFileDialog::new()
        .set_title("导出全量加密备份 (.solisbak)")
        .set_file_name(&default_name)
        .add_filter("WuWa Tools 加密备份", &["solisbak"])
        .save_file()
        .await
    else {
        return Ok(BackupSyncResult::err("已取消导出加密备份。"));
    };
    let path = h.path().to_path_buf();
    let bundle = state.store.export_all_profiles_bundle();
    let count = bundle["profiles"].as_array().map(Vec::len).unwrap_or(0);
    let encrypted = match tokio::task::spawn_blocking(move || encrypt_backup_bundle(&bundle, &passphrase)).await {
        Ok(Ok(s)) => s,
        Ok(Err(e)) => return Ok(BackupSyncResult::err(e)),
        Err(_) => return Ok(BackupSyncResult::err("加密备份后台任务异常中断。")),
    };
    if let Err(e) = write_bytes_atomic(&path, encrypted.as_bytes()) {
        return Ok(BackupSyncResult::err(format!("写入备份文件失败：{e}")));
    }
    Ok(BackupSyncResult {
        success: true,
        message: format!("已加密导出 {count} 个 UID 档案至本地备份（不含任何登录凭据）。"),
        file_path: Some(path.to_string_lossy().to_string()),
        profile_count: Some(count),
    })
}

#[tauri::command]
pub async fn import_encrypted_backup(state: State<'_, AppState>, passphrase: String) -> Result<BackupSyncResult, String> {
    if passphrase.trim().is_empty() {
        return Ok(BackupSyncResult::err("请输入备份口令后再导入恢复。"));
    }
    let Some(h) = rfd::AsyncFileDialog::new()
        .set_title("选择全量加密备份文件 (.solisbak)")
        .add_filter("WuWa Tools 加密备份", &["solisbak", "json"])
        .pick_file()
        .await
    else {
        return Ok(BackupSyncResult::err("已取消选择备份文件。"));
    };
    let path = h.path().to_path_buf();
    let path_str = path.to_string_lossy().to_string();
    let raw = match tokio::task::spawn_blocking(move || -> Result<String, String> {
        let meta = fs::metadata(&path).map_err(|e| format!("无法读取备份文件信息：{e}"))?;
        if meta.len() > MAX_BACKUP_BYTES { return Err("备份文件超过 50MB 上限，已拒绝读取。".into()); }
        fs::read_to_string(&path).map_err(|e| format!("读取备份文件失败：{e}"))
    }).await {
        Ok(Ok(s)) => s,
        Ok(Err(e)) => return Ok(BackupSyncResult::err(e)),
        Err(_) => return Ok(BackupSyncResult::err("读取备份文件任务异常中断。")),
    };
    let bundle = match tokio::task::spawn_blocking(move || decrypt_backup_bundle(strip_bom(&raw), &passphrase)).await {
        Ok(Ok(v)) => v,
        Ok(Err(e)) => return Ok(BackupSyncResult::err(e)),
        Err(_) => return Ok(BackupSyncResult::err("解密备份后台任务异常中断。")),
    };
    match state.store.import_all_profiles_bundle(&bundle) {
        Ok(count) => Ok(BackupSyncResult {
            success: true,
            message: format!("已成功解密并恢复 {count} 个 UID 档案（覆盖前已自动创建保护快照）。"),
            file_path: Some(path_str),
            profile_count: Some(count),
        }),
        Err(e) => Ok(BackupSyncResult::err(e)),
    }
}

#[tauri::command]
pub fn get_webdav_status(state: State<'_, AppState>) -> WebDavStatus { state.vault.get_webdav_status() }

#[tauri::command]
pub fn save_webdav_config(state: State<'_, AppState>, url: String, username: String, password: String) -> Result<WebDavStatus, String> {
    if url.trim().is_empty() {
        state.vault.clear_webdav_config();
        return Ok(state.vault.get_webdav_status());
    }
    let clean_url = validate_webdav_url(&url)?;
    state.vault.save_webdav_config(&clean_url, &username, &password)
}

#[tauri::command]
pub async fn sync_webdav(state: State<'_, AppState>, direction: String, passphrase: String) -> Result<BackupSyncResult, String> {
    if passphrase.trim().is_empty() {
        return Ok(BackupSyncResult::err("请输入端到端加密口令后再执行 WebDAV 同步。"));
    }
    let Some((raw_url, username, password)) = state.vault.get_webdav_credentials() else {
        return Ok(BackupSyncResult::err("尚未配置 WebDAV 服务器与凭据，请先保存配置。"));
    };
    let clean_url = match validate_webdav_url(&raw_url) {
        Ok(u) => u,
        Err(e) => return Ok(BackupSyncResult::err(e)),
    };
    match direction.trim().to_ascii_lowercase().as_str() {
        "upload" => {
            let bundle = state.store.export_all_profiles_bundle();
            let count = bundle["profiles"].as_array().map(Vec::len).unwrap_or(0);
            let encrypted = match tokio::task::spawn_blocking(move || encrypt_backup_bundle(&bundle, &passphrase)).await {
                Ok(Ok(s)) => s,
                Ok(Err(e)) => return Ok(BackupSyncResult::err(e)),
                Err(_) => return Ok(BackupSyncResult::err("加密备份后台任务异常中断。")),
            };
            match webdav_upload(&state.http, &clean_url, &username, &password, encrypted).await {
                Ok(()) => {
                    state.vault.mark_webdav_synced();
                    Ok(BackupSyncResult {
                        success: true,
                        message: format!("已将 {count} 个档案端到端加密上传至 WebDAV 云端。"),
                        file_path: Some(clean_url),
                        profile_count: Some(count),
                    })
                }
                Err(e) => Ok(BackupSyncResult::err(e)),
            }
        }
        "download" => {
            let raw = match webdav_download(&state.http, &clean_url, &username, &password).await {
                Ok(s) => s,
                Err(e) => return Ok(BackupSyncResult::err(e)),
            };
            let bundle = match tokio::task::spawn_blocking(move || decrypt_backup_bundle(strip_bom(&raw), &passphrase)).await {
                Ok(Ok(v)) => v,
                Ok(Err(e)) => return Ok(BackupSyncResult::err(e)),
                Err(_) => return Ok(BackupSyncResult::err("解密云端备份任务异常中断。")),
            };
            match state.store.import_all_profiles_bundle(&bundle) {
                Ok(count) => {
                    state.vault.mark_webdav_synced();
                    Ok(BackupSyncResult {
                        success: true,
                        message: format!("已从 WebDAV 云端拉取并恢复 {count} 个 UID 档案。"),
                        file_path: Some(clean_url),
                        profile_count: Some(count),
                    })
                }
                Err(e) => Ok(BackupSyncResult::err(e)),
            }
        }
        _ => Ok(BackupSyncResult::err("无效的同步方向，仅支持 upload 或 download。")),
    }
}

#[tauri::command]
pub async fn test_waveplate_notification() -> SimpleActionResult {
    let res = tokio::task::spawn_blocking(|| {
        send_windows_toast(
            "WuWa Tools · 结晶波片提醒测试",
            "桌面溢出提醒已就绪！当结晶波片达到设定阈值时将自动通知您。",
        )
    }).await.unwrap_or_else(|_| Err("通知后台任务异常中断。".into()));
    match res {
        Ok(()) => SimpleActionResult { success: true, message: "已发送测试系统桌面通知！".into() },
        Err(e) => SimpleActionResult { success: false, message: e },
    }
}
