use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ServerRegion { #[default] Cn, Global }
impl ServerRegion {
    pub fn as_str(&self) -> &'static str { match self { Self::Cn => "cn", Self::Global => "global" } }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ExportFormat {
    #[serde(rename = "json")] Json,
    #[serde(rename = "wwgf")] Wwgf,
    #[serde(rename = "uigf_v4")] UigfV4,
    #[serde(rename = "csv")] Csv,
}
impl ExportFormat {
    pub fn as_str(&self) -> &'static str {
        match self { Self::Json => "json", Self::Wwgf => "wwgf", Self::UigfV4 => "uigf_v4", Self::Csv => "csv" }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArtSlot { Avatar, Splash }
impl ArtSlot {
    pub fn as_str(&self) -> &'static str { match self { Self::Avatar => "avatar", Self::Splash => "splash" } }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GachaRecord {
    pub id: String, pub card_pool_type: String, pub resource_id: i64, pub quality_level: u8,
    pub resource_type: String, pub name: String, pub count: u32, pub time: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EchoSubstat { pub key: String, pub value: f64 }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EchoItem {
    pub id: String, pub name: String, pub cost: u8, pub level: u32,
    pub sonata_set: String, pub main_stat_key: String, pub main_stat_value: f64,
    #[serde(default)] pub substats: Vec<EchoSubstat>,
    #[serde(skip_serializing_if = "Option::is_none")] pub equipped_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub slot_index: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub locked: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")] pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResonatorBuild {
    pub resonator_id: String, pub level: u32, pub resonance_chain: u32,
    pub weapon_name: String, pub weapon_level: u32, pub weapon_rank: u32,
    #[serde(skip_serializing_if = "Option::is_none")] pub weapon_crit_rate_bonus: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub weapon_crit_dmg_bonus: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub weapon_er_bonus: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub set_crit_rate_bonus: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub custom_weights: Option<HashMap<String, f64>>,
    #[serde(default)] pub equipped_echo_ids: Vec<Option<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedResonatorSummary { pub id: String, pub name: String, pub level: u32, pub chain: u32, pub element: String }

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroWidgetSummary {
    pub uid: String, pub role_name: String, pub server_name: String,
    pub union_level: u32, pub data_bank_level: u32,
    pub waveplates_current: u32, pub waveplates_max: u32,
    #[serde(skip_serializing_if = "Option::is_none")] pub waveplates_refresh_at: Option<String>,
    pub crystal_solvent_current: u32, pub crystal_solvent_max: u32,
    pub daily_activity: u32, pub daily_activity_max: u32,
    pub tower_stars: u32, pub tower_stars_max: u32,
    pub source: String, pub synced_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UidProfile {
    pub uid: String, pub label: String, pub region: ServerRegion,
    #[serde(skip_serializing_if = "Option::is_none")] pub is_demo: Option<bool>,
    pub created_at: String, pub updated_at: String,
    #[serde(default)] pub records: Vec<GachaRecord>,
    #[serde(default)] pub echo_inventory: Vec<EchoItem>,
    #[serde(default)] pub builds: HashMap<String, ResonatorBuild>,
    #[serde(skip_serializing_if = "Option::is_none")] pub planner_draft: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")] pub kuro_widget: Option<KuroWidgetSummary>,
    #[serde(skip_serializing_if = "Option::is_none")] pub synced_resonators: Option<Vec<SyncedResonatorSummary>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSummary {
    pub uid: String, pub label: String, pub region: ServerRegion,
    #[serde(skip_serializing_if = "Option::is_none")] pub is_demo: Option<bool>,
    pub total_pulls: usize, pub five_star_count: usize, pub echo_count: usize, pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotMeta {
    pub id: String, pub uid: String, pub created_at: String, pub reason: String,
    pub record_count: usize, pub echo_count: usize, pub size_bytes: u64,
}

fn def_theme() -> String { "solis-obsidian".into() }
fn def_corner() -> String { "rounded".into() }
fn def_opacity() -> f64 { 0.44 }
fn def_blur() -> f64 { 24.0 }
fn def_motion() -> String { "ultra".into() }
fn def_webgl() -> Option<bool> { Some(true) }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    #[serde(default = "def_theme")] pub theme_id: String,
    #[serde(default)] pub sync_system_theme: bool,
    #[serde(default = "def_corner")] pub corner_style: String,
    #[serde(default)] pub custom_accent: Option<String>,
    #[serde(default)] pub wallpaper_data_url: Option<String>,
    #[serde(default = "def_opacity")] pub glass_opacity: f64,
    #[serde(default = "def_blur")] pub glass_blur: f64,
    #[serde(default = "def_motion")] pub motion_quality: String,
    #[serde(default)] pub mask_uid_by_default: bool,
    #[serde(rename = "useWebGLShader", default = "def_webgl", skip_serializing_if = "Option::is_none")]
    pub use_webgl_shader: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub language: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub minimize_to_tray: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub waveplate_notify: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub waveplate_threshold: Option<u32>,
}
impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            theme_id: def_theme(), sync_system_theme: false, corner_style: def_corner(),
            custom_accent: None, wallpaper_data_url: None, glass_opacity: def_opacity(),
            glass_blur: def_blur(), motion_quality: def_motion(), mask_uid_by_default: false,
            use_webgl_shader: Some(true), language: Some("zh-CN".into()),
            minimize_to_tray: Some(false), waveplate_notify: Some(false), waveplate_threshold: Some(220),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionWindow { pub version: String, pub title: String, pub start: String, pub end: String, pub featured: Vec<String> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotRulesBundle {
    pub rules_version: String, pub updated_at: String, pub versions: Vec<VersionWindow>,
    #[serde(default)] pub custom_weights_override: HashMap<String, HashMap<String, f64>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteCatalogSyncResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub catalog_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub resonator_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub weapon_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub sonata_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub bundle: Option<Value>,
}
impl RemoteCatalogSyncResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self {
            success: false, message: message.into(), catalog_version: None,
            resonator_count: None, weapon_count: None, sonata_count: None, bundle: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrEchoResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub raw_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub echo: Option<EchoItem>,
    #[serde(skip_serializing_if = "Option::is_none")] pub confidence: Option<f64>,
}
impl OcrEchoResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self { success: false, message: message.into(), raw_text: None, echo: None, confidence: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameGraphicsSettings {
    #[serde(skip_serializing_if = "Option::is_none")] pub resolution_x: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")] pub resolution_y: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")] pub fullscreen_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub frame_rate_limit: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub vsync: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")] pub dlss_enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")] pub shadow_quality: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub raw_ini_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameScreenshotItem {
    pub file_name: String, pub file_path: String, pub created_at: String, pub size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")] pub thumbnail_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameEnvironmentSnapshot {
    pub install_path: String, pub region: ServerRegion, pub log_path: String, pub log_size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")] pub log_updated_at: Option<String>,
    pub has_gacha_url: bool, pub graphics: Option<GameGraphicsSettings>,
    pub screenshot_dir: String, pub screenshot_count: usize, pub recent_screenshots: Vec<GameScreenshotItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInstallInfo {
    pub found: bool, pub region: ServerRegion, pub install_path: String, pub log_path: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub log_updated_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub detected_gacha_url: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroBbsStatus {
    pub has_token: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub bound_uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub last_sync_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub token_mode: Option<String>,
    pub endpoint: String, pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroSmsResult {
    pub success: bool, pub need_gee_test: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub dev_code: Option<String>,
    pub message: String,
}
impl KuroSmsResult {
    pub fn err(message: impl Into<String>, dev_code: Option<String>) -> Self {
        Self { success: false, need_gee_test: false, dev_code, message: message.into() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgressEvent {
    pub stage: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub banner_name: Option<String>,
    pub fetched_count: usize, pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub uid: Option<String>,
    pub added_count: usize, pub total_count: usize,
    #[serde(skip_serializing_if = "Option::is_none")] pub snapshot_id: Option<String>,
    pub message: String,
}
impl ImportResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self { success: false, uid: None, added_count: 0, total_count: 0, snapshot_id: None, message: message.into() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResonatorArtEntry {
    pub resonator_id: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub avatar_data_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub splash_data_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub pixiv_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub source_url: Option<String>,
    pub updated_at: String,
}
pub type ResonatorArtMap = HashMap<String, ResonatorArtEntry>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorDescriptor {
    pub id: String, pub kind: String, pub name: String, pub description: String,
    pub regions: Vec<ServerRegion>, pub read_only: bool, pub capabilities: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroSyncResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub role_name: Option<String>,
    #[serde(default)] pub imported_echoes: Vec<EchoItem>,
    #[serde(default)] pub imported_builds: HashMap<String, ResonatorBuild>,
    #[serde(skip_serializing_if = "Option::is_none")] pub synced_resonators: Option<Vec<SyncedResonatorSummary>>,
    #[serde(skip_serializing_if = "Option::is_none")] pub raw_role_count: Option<usize>,
}
impl KuroSyncResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self {
            success: false, message: message.into(), uid: None, role_name: None,
            imported_echoes: Vec::new(), imported_builds: HashMap::new(), synced_resonators: None, raw_role_count: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubReleaseInfo {
    pub checked: bool, pub has_update: bool, pub current_version: String, pub latest_version: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub release_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub release_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub download_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub asset_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub asset_size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub published_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub notes: Option<String>,
    pub repo_slug: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub percent: u8, pub transferred: u64, pub total: u64, pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub file_path: Option<String>,
    pub message: String,
}
impl FileResult {
    pub fn err(message: impl Into<String>) -> Self { Self { success: false, file_path: None, message: message.into() } }
    pub fn ok(file_path: String, message: String) -> Self { Self { success: true, file_path: Some(file_path), message } }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub entry: Option<ResonatorArtEntry>,
}
impl ArtResult {
    pub fn err(message: impl Into<String>) -> Self { Self { success: false, message: message.into(), entry: None } }
    pub fn ok(message: impl Into<String>, entry: ResonatorArtEntry) -> Self {
        Self { success: true, message: message.into(), entry: Some(entry) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListProfilesResponse { pub active_uid: String, pub profiles: Vec<ProfileSummary> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProfileResponse { pub profile: Option<UidProfile>, pub snapshot: Option<SnapshotMeta> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteProfileResponse { pub ok: bool, pub active_uid: String }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClearDemoProfilesResponse { pub removed: usize, pub active_uid: String, pub profiles: Vec<ProfileSummary> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardUrlEvent { pub raw_url: String, pub uid: String, pub region: ServerRegion }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroWidgetResponse {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub profile_created: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")] pub widget: Option<KuroWidgetSummary>,
}
impl KuroWidgetResponse {
    pub fn err(message: impl Into<String>) -> Self {
        Self { success: false, message: message.into(), uid: None, profile_created: None, widget: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KuroLoginResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub has_token: Option<bool>,
}
impl KuroLoginResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self { success: false, message: message.into(), has_token: Some(false) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavStatus {
    pub configured: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub last_sync_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSyncResult {
    pub success: bool, pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")] pub file_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub profile_count: Option<usize>,
}
impl BackupSyncResult {
    pub fn err(message: impl Into<String>) -> Self {
        Self { success: false, message: message.into(), file_path: None, profile_count: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimpleActionResult { pub success: bool, pub message: String }

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultCredentials {
    #[serde(skip_serializing_if = "Option::is_none")] pub kuro_bbs_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub kuro_bbs_dev_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub kuro_bbs_uid: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub kuro_bbs_user_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub kuro_bbs_bat: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub kuro_bbs_source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pub last_sync_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub webdav_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub webdav_username: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub webdav_password: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub webdav_last_sync_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct MergeRecordsResult { pub profile: UidProfile, pub added_count: usize, pub snapshot_id: Option<String> }
