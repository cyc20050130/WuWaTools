use crate::http::{HttpClients, CHROME_UA};
use crate::models::{
    AppearanceSettings, ArtResult, ArtSlot, GachaRecord, HotRulesBundle, MergeRecordsResult,
    ProfileSummary, ResonatorArtEntry, ResonatorArtMap, ServerRegion, SnapshotMeta, UidProfile,
    VaultCredentials, VersionWindow, WebDavStatus,
};
use base64::Engine;
use chrono::{SecondsFormat, Utc};
use futures_util::StreamExt;
use rand::RngCore;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};

const MAX_SNAPSHOTS: usize = 12;
const MAX_IMAGE_BYTES: usize = 12 * 1024 * 1024;
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
static SNAP_SEQ: AtomicU64 = AtomicU64::new(0);

pub fn now_iso() -> String { Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true) }

pub fn random_hex_20() -> String {
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn is_windows_reserved_device_name(name: &str) -> bool {
    matches!(
        name.to_ascii_uppercase().as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    )
}

/// Strictly validates UID/snapshot IDs against path traversal (`..`, `/`, `\`, NUL) and Windows reserved device names.
pub fn sanitize_id_strict(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() || t == "." || t == ".." || t.contains("..") || t.contains('/') || t.contains('\\') || t.contains('\0')
        || is_windows_reserved_device_name(t)
        || !t.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return None;
    }
    Some(t.to_string())
}

pub fn sanitize_uid_input(raw: &str) -> Option<String> { sanitize_id_strict(raw) }

fn resolve_contained_path(base_dir: &Path, single_segment: &str) -> Result<PathBuf, String> {
    let mut comps = Path::new(single_segment).components();
    if !matches!((comps.next(), comps.next()), (Some(Component::Normal(_)), None)) {
        return Err("非法路径段：拒绝越界访问".into());
    }
    fs::create_dir_all(base_dir).map_err(|e| format!("无法创建目录: {e}"))?;
    let canon_base = fs::canonicalize(base_dir).map_err(|e| format!("路径规范化失败: {e}"))?;
    let candidate = canon_base.join(single_segment);
    if candidate.exists() {
        let canon = fs::canonicalize(&candidate).map_err(|e| format!("路径校验失败: {e}"))?;
        if !canon.starts_with(&canon_base) { return Err("检测到符号链接越界，已拒绝访问".into()); }
        return Ok(canon);
    }
    if !candidate.starts_with(&canon_base) { return Err("路径超出沙箱目录，已拒绝访问".into()); }
    Ok(candidate)
}

pub fn write_bytes_atomic(file_path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(p) = file_path.parent() { fs::create_dir_all(p).map_err(|e| format!("创建父目录失败: {e}"))?; }
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let name = file_path.file_name().and_then(|n| n.to_str()).unwrap_or("data");
    let tmp = file_path.with_file_name(format!("{name}.{}.{seq}.tmp", std::process::id()));
    fs::write(&tmp, bytes).map_err(|e| format!("写入临时文件失败: {e}"))?;
    for attempt in 0..3 {
        match fs::rename(&tmp, file_path) {
            Ok(()) => return Ok(()),
            Err(e) if attempt < 2 && e.kind() == std::io::ErrorKind::PermissionDenied => {
                std::thread::sleep(std::time::Duration::from_millis(8));
            }
            Err(e) => { let _ = fs::remove_file(&tmp); return Err(format!("原子替换文件失败: {e}")); }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err("原子替换文件失败".into())
}

fn write_json_atomic<T: Serialize>(file_path: &Path, data: &T) -> Result<(), String> {
    write_bytes_atomic(file_path, &serde_json::to_vec(data).map_err(|e| format!("序列化 JSON 失败: {e}"))?)
}

fn read_json_safe<T: for<'de> Deserialize<'de>>(file_path: &Path) -> Option<T> {
    let raw = fs::read(file_path).ok()?;
    serde_json::from_slice(raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(&raw)).ok()
}

pub fn default_version_windows() -> Vec<VersionWindow> {
    [
        ("1.0", "鸣潮公测 · 启程", "2024-05-22", "2024-06-27", &["忌炎", "吟霖"][..]),
        ("1.1", "往岁乘霄醒惊蛰", "2024-06-28", "2024-08-14", &["今汐", "长离"]),
        ("1.2", "天上月华人如愿", "2024-08-15", "2024-09-28", &["折枝", "相里要"]),
        ("1.3", "行至海岸尽头", "2024-09-29", "2024-11-13", &["守岸人"]),
        ("1.4", "暗夜叩响白昼之门", "2024-11-14", "2025-01-01", &["椿"]),
        ("2.0", "致缄默以欢歌", "2025-01-02", "2025-02-12", &["珂莱塔", "洛可可"]),
        ("2.1", "飞鸟轻鸣，浪涛欢唱", "2025-02-13", "2025-03-26", &["菲比", "布兰特"]),
        ("2.2", "真伪倒悬于高塔", "2025-03-27", "2025-04-28", &["坎特蕾拉"]),
        ("2.3", "焰行夏曲庆“团”圆", "2025-04-29", "2025-06-11", &["赞妮", "夏空"]),
        ("2.4+", "轻掷欢呼之冕及后续", "2025-06-12", "2027-12-31", &["卡提希娅"]),
    ].into_iter().map(|(v, t, s, e, f)| VersionWindow {
        version: v.into(), title: t.into(), start: s.into(), end: e.into(),
        featured: f.iter().map(|&x| x.into()).collect(),
    }).collect()
}

pub fn default_hot_rules() -> HotRulesBundle {
    HotRulesBundle {
        rules_version: "2026.12.01".into(), updated_at: now_iso(),
        versions: default_version_windows(), custom_weights_override: HashMap::new(),
    }
}

fn to_summary(p: &UidProfile) -> ProfileSummary {
    ProfileSummary {
        uid: p.uid.clone(), label: p.label.clone(), region: p.region, is_demo: p.is_demo,
        total_pulls: p.records.len(),
        five_star_count: p.records.iter().filter(|r| r.quality_level == 5).count(),
        echo_count: p.echo_inventory.len(), updated_at: p.updated_at.clone(),
    }
}

fn blank_profile(uid: &str, label: Option<&str>, region: ServerRegion) -> UidProfile {
    let now = now_iso();
    let lbl = label.map(str::trim).filter(|s| !s.is_empty())
        .map(str::to_string).unwrap_or_else(|| format!("漂泊者 {uid}"));
    UidProfile {
        uid: uid.into(), label: lbl, region, is_demo: Some(false), created_at: now.clone(), updated_at: now,
        records: Vec::new(), echo_inventory: Vec::new(), builds: HashMap::new(),
        planner_draft: None, kuro_widget: None, synced_resonators: None,
    }
}

fn record_sig(r: &GachaRecord) -> String {
    format!("{}|{}|{}|{}|{}", r.card_pool_type, r.time, r.name, r.quality_level, r.resource_type)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppStateFile {
    #[serde(skip_serializing_if = "Option::is_none")] active_uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] demo_dismissed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotPayloadMeta { id: String, uid: String, created_at: String, reason: String, record_count: usize, echo_count: usize }

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SnapshotFile { meta: SnapshotPayloadMeta, profile: UidProfile }

struct StoreInner {
    profiles: HashMap<String, Arc<UidProfile>>,
    active_uid: Option<String>,
    appearance: Option<AppearanceSettings>,
    rules: Option<HotRulesBundle>,
}

pub struct ProfileStore {
    profiles_dir: PathBuf,
    settings_path: PathBuf,
    rules_path: PathBuf,
    state_path: PathBuf,
    write_lock: Mutex<()>,
    inner: RwLock<StoreInner>,
}

impl ProfileStore {
    pub fn new(base_dir: PathBuf) -> Self { Self::new_with_migration(base_dir, false) }

    pub fn new_with_migration(base_dir: PathBuf, migrate_legacy_electron: bool) -> Self {
        let profiles_dir = base_dir.join("profiles");
        let settings_path = base_dir.join("appearance.json");
        let rules_path = base_dir.join("rules").join("echo-rules.json");
        let state_path = base_dir.join("app-state.json");
        let _ = fs::create_dir_all(&profiles_dir);
        if let Some(p) = rules_path.parent() { let _ = fs::create_dir_all(p); }
        if migrate_legacy_electron { migrate_from_electron_if_empty(&base_dir); }

        let (mut profiles, mut demos) = (HashMap::new(), Vec::new());
        if let Ok(entries) = fs::read_dir(&profiles_dir) {
            for e in entries.flatten().filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false)) {
                if let Some(p) = read_json_safe::<UidProfile>(&e.path().join("profile.json")) {
                    if let Some(uid) = sanitize_id_strict(&p.uid) {
                        if p.is_demo == Some(true) { demos.push(uid); } else { profiles.insert(uid, Arc::new(p)); }
                    }
                }
            }
        }
        for uid in demos { if let Ok(d) = resolve_contained_path(&profiles_dir, &uid) { let _ = fs::remove_dir_all(d); } }
        if !settings_path.exists() { let _ = write_json_atomic(&settings_path, &AppearanceSettings::default()); }
        if !rules_path.exists() { let _ = write_json_atomic(&rules_path, &default_hot_rules()); }

        Self {
            profiles_dir, settings_path, rules_path, state_path, write_lock: Mutex::new(()),
            inner: RwLock::new(StoreInner { profiles, active_uid: None, appearance: None, rules: None }),
        }
    }

    fn read_inner(&self) -> std::sync::RwLockReadGuard<'_, StoreInner> { self.inner.read().unwrap_or_else(|e| e.into_inner()) }
    fn write_inner(&self) -> std::sync::RwLockWriteGuard<'_, StoreInner> { self.inner.write().unwrap_or_else(|e| e.into_inner()) }
    fn lock_writes(&self) -> std::sync::MutexGuard<'_, ()> { self.write_lock.lock().unwrap_or_else(|e| e.into_inner()) }

    fn profile_dir(&self, uid: &str) -> Result<PathBuf, String> {
        let safe = sanitize_id_strict(uid).ok_or_else(|| "无效的 UID（为空或包含非法路径字符）".to_string())?;
        resolve_contained_path(&self.profiles_dir, &safe)
    }
    fn profile_file(&self, uid: &str) -> Result<PathBuf, String> { Ok(self.profile_dir(uid)?.join("profile.json")) }
    fn snapshots_dir(&self, uid: &str) -> Result<PathBuf, String> { Ok(self.profile_dir(uid)?.join("snapshots")) }

    pub fn seed_demo_profile(&self) {
        let mut demo = blank_profile("999000001", Some("演示档案"), ServerRegion::Cn);
        demo.is_demo = Some(true);
        demo.records.push(GachaRecord {
            id: "demo_1".into(), card_pool_type: "1".into(), resource_id: 1, quality_level: 5,
            resource_type: "角色".into(), name: "今汐".into(), count: 1, time: "2026-01-01 12:00:00".into(),
        });
        let _ = self.save_profile(demo, false, None);
        self.set_active_uid("999000001");
    }

    pub fn list_profiles(&self) -> Vec<ProfileSummary> {
        let mut out: Vec<_> = self.read_inner().profiles.values().map(|p| to_summary(p)).collect();
        out.sort_by(|a, b| b.total_pulls.cmp(&a.total_pulls).then_with(|| a.uid.cmp(&b.uid)));
        out
    }

    pub fn get_active_uid(&self) -> String {
        let summaries = self.list_profiles();
        if let Some(c) = self.read_inner().active_uid.as_ref().filter(|u| summaries.iter().any(|p| p.uid == **u)) {
            return c.clone();
        }
        let resolved = read_json_safe::<AppStateFile>(&self.state_path)
            .and_then(|s| s.active_uid).filter(|u| summaries.iter().any(|p| p.uid == *u))
            .or_else(|| summaries.first().map(|p| p.uid.clone())).unwrap_or_default();
        self.write_inner().active_uid = Some(resolved.clone());
        resolved
    }

    fn set_active_uid_locked(&self, uid: &str) {
        let mut st = read_json_safe::<AppStateFile>(&self.state_path).unwrap_or_default();
        st.active_uid = Some(uid.into());
        let _ = write_json_atomic(&self.state_path, &st);
        self.write_inner().active_uid = Some(uid.into());
    }
    pub fn set_active_uid(&self, uid: &str) { let _w = self.lock_writes(); self.set_active_uid_locked(uid); }

    fn mark_demo_dismissed_locked(&self) {
        let mut st = read_json_safe::<AppStateFile>(&self.state_path).unwrap_or_default();
        st.demo_dismissed = Some(true);
        let _ = write_json_atomic(&self.state_path, &st);
    }
    pub fn mark_demo_dismissed(&self) { let _w = self.lock_writes(); self.mark_demo_dismissed_locked(); }

    fn clear_demo_profiles_locked(&self) -> usize {
        self.mark_demo_dismissed_locked();
        let uids: Vec<_> = self.list_profiles().into_iter().filter(|p| p.is_demo == Some(true)).map(|p| p.uid).collect();
        uids.into_iter().filter(|u| self.delete_profile_locked(u)).count()
    }
    pub fn clear_demo_profiles(&self) -> usize { let _w = self.lock_writes(); self.clear_demo_profiles_locked() }

    /// Zero-copy RAM-cached profile read (`O(1)` atomic refcount bump, zero `GachaRecord` clones).
    pub fn get_profile_arc(&self, uid: &str) -> Option<Arc<UidProfile>> {
        let safe = sanitize_id_strict(uid)?;
        if let Some(c) = self.read_inner().profiles.get(&safe).cloned() { return Some(c); }
        let loaded = Arc::new(read_json_safe::<UidProfile>(&self.profile_file(&safe).ok()?)?);
        self.write_inner().profiles.insert(safe, Arc::clone(&loaded));
        Some(loaded)
    }

    pub fn get_profile(&self, uid: &str) -> Option<UidProfile> { self.get_profile_arc(uid).map(|a| (*a).clone()) }

    pub fn ensure_profile(&self, uid: &str, label: Option<&str>, region: ServerRegion) -> Result<(UidProfile, bool), String> {
        let _w = self.lock_writes();
        let clean = sanitize_uid_input(uid).ok_or_else(|| "无效的 UID（为空或包含非法字符）".to_string())?;
        if let Some(mut existing) = self.get_profile(&clean) {
            let trimmed = label.map(str::trim).unwrap_or("");
            if !trimmed.is_empty() && existing.label == format!("漂泊者 {clean}") {
                existing.label = trimmed.into();
                let (saved, _) = self.save_profile_locked(existing, false, None)?;
                return Ok((saved, false));
            }
            return Ok((existing, false));
        }
        self.clear_demo_profiles_locked();
        let (saved, _) = self.save_profile_locked(blank_profile(&clean, label, region), false, None)?;
        self.set_active_uid_locked(&clean);
        Ok((saved, true))
    }

    fn save_profile_locked(&self, mut profile: UidProfile, create_snapshot: bool, reason: Option<&str>) -> Result<(UidProfile, Option<SnapshotMeta>), String> {
        let safe = sanitize_id_strict(&profile.uid).ok_or_else(|| "无效的 UID（为空或包含非法路径字符）".to_string())?;
        let snap = create_snapshot.then(|| self.create_snapshot_locked(&safe, reason.unwrap_or("自动保护快照"))).flatten();
        profile.uid = safe.clone();
        profile.updated_at = now_iso();
        write_json_atomic(&self.profile_file(&safe)?, &profile)?;
        self.write_inner().profiles.insert(safe, Arc::new(profile.clone()));
        Ok((profile, snap))
    }

    pub fn save_profile(&self, profile: UidProfile, create_snapshot: bool, reason: Option<&str>) -> Result<(UidProfile, Option<SnapshotMeta>), String> {
        let _w = self.lock_writes();
        self.save_profile_locked(profile, create_snapshot, reason)
    }

    pub fn merge_records(
        &self, uid: &str, incoming: &[GachaRecord], region: Option<ServerRegion>, label: Option<&str>, reason: Option<&str>,
    ) -> Result<MergeRecordsResult, String> {
        let _w = self.lock_writes();
        let clean = sanitize_uid_input(uid).ok_or_else(|| "无效的 UID（为空或包含非法字符）".to_string())?;
        let existing = self.get_profile(&clean);
        let snapshot_id = existing.as_ref().and_then(|_| self.create_snapshot_locked(&clean, reason.unwrap_or("导入抽卡记录前自动快照")).map(|m| m.id));
        let mut base = existing.unwrap_or_else(|| blank_profile(&clean, label, region.unwrap_or(ServerRegion::Cn)));

        let mut base_counts: HashMap<String, usize> = HashMap::with_capacity(base.records.len());
        for r in &base.records { *base_counts.entry(record_sig(r)).or_insert(0) += 1; }
        let mut batch_counts: HashMap<String, usize> = HashMap::with_capacity(incoming.len());
        let mut to_append = Vec::new();
        for r in incoming {
            let s = record_sig(r);
            let cnt = { let e = batch_counts.entry(s.clone()).or_insert(0); *e += 1; *e };
            if cnt > base_counts.get(&s).copied().unwrap_or(0) { to_append.push(r.clone()); }
        }
        let added_count = to_append.len();
        if added_count > 0 { base.records.extend(to_append); }
        base.updated_at = now_iso();
        write_json_atomic(&self.profile_file(&clean)?, &base)?;
        self.write_inner().profiles.insert(clean, Arc::new(base.clone()));
        Ok(MergeRecordsResult { profile: base, added_count, snapshot_id })
    }

    fn create_snapshot_locked(&self, uid: &str, reason: &str) -> Option<SnapshotMeta> {
        let safe = sanitize_id_strict(uid)?;
        let current = self.get_profile(&safe)?;
        let snap_dir = self.snapshots_dir(&safe).ok()?;
        fs::create_dir_all(&snap_dir).ok()?;

        let now = Utc::now();
        let id = format!("snap_{}_{:06}", now.timestamp_millis(), SNAP_SEQ.fetch_add(1, Ordering::Relaxed));
        let file = resolve_contained_path(&snap_dir, &format!("{id}.json")).ok()?;
        let meta = SnapshotPayloadMeta {
            id: id.clone(), uid: safe.clone(), created_at: now.to_rfc3339_opts(SecondsFormat::Millis, true),
            reason: reason.into(), record_count: current.records.len(), echo_count: current.echo_inventory.len(),
        };
        write_json_atomic(&file, &SnapshotFile { meta: meta.clone(), profile: current }).ok()?;
        let size_bytes = fs::metadata(&file).map(|m| m.len()).unwrap_or(0);

        for old in self.list_snapshots(&safe).iter().skip(MAX_SNAPSHOTS) {
            if let Some(c) = sanitize_id_strict(&old.id) {
                if let Ok(p) = resolve_contained_path(&snap_dir, &format!("{c}.json")) { let _ = fs::remove_file(p); }
            }
        }
        Some(SnapshotMeta {
            id: meta.id, uid: meta.uid, created_at: meta.created_at, reason: meta.reason,
            record_count: meta.record_count, echo_count: meta.echo_count, size_bytes,
        })
    }

    pub fn create_snapshot(&self, uid: &str, reason: &str) -> Option<SnapshotMeta> {
        let _w = self.lock_writes();
        self.create_snapshot_locked(uid, reason)
    }

    pub fn list_snapshots(&self, uid: &str) -> Vec<SnapshotMeta> {
        let Some(safe) = sanitize_id_strict(uid) else { return Vec::new(); };
        let Ok(entries) = self.snapshots_dir(&safe).ok().and_then(|d| fs::read_dir(d).ok()).ok_or(()) else { return Vec::new(); };
        let mut metas: Vec<_> = entries.flatten().filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") { return None; }
            let m = read_json_safe::<SnapshotFile>(&p)?.meta;
            let size_bytes = fs::metadata(&p).map(|x| x.len()).unwrap_or(0);
            Some(SnapshotMeta { id: m.id, uid: m.uid, created_at: m.created_at, reason: m.reason, record_count: m.record_count, echo_count: m.echo_count, size_bytes })
        }).collect();
        metas.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| b.id.cmp(&a.id)));
        metas
    }

    pub fn restore_snapshot(&self, uid: &str, snapshot_id: &str) -> Option<UidProfile> {
        let _w = self.lock_writes();
        let (clean_uid, clean_snap) = (sanitize_id_strict(uid)?, sanitize_id_strict(snapshot_id)?);
        if clean_snap != snapshot_id.trim() { return None; }
        let snap_file = resolve_contained_path(&self.snapshots_dir(&clean_uid).ok()?, &format!("{clean_snap}.json")).ok()?;
        let mut restored = read_json_safe::<SnapshotFile>(&snap_file)?.profile;
        let _ = self.create_snapshot_locked(&clean_uid, &format!("回滚至 {clean_snap} 前的自动保护"));
        restored.uid = clean_uid.clone();
        restored.updated_at = now_iso();
        write_json_atomic(&self.profile_file(&clean_uid).ok()?, &restored).ok()?;
        self.write_inner().profiles.insert(clean_uid, Arc::new(restored.clone()));
        Some(restored)
    }

    fn delete_profile_locked(&self, uid: &str) -> bool {
        let Some(safe) = sanitize_id_strict(uid) else { return false; };
        if self.get_profile_arc(&safe).and_then(|p| p.is_demo).unwrap_or(false) { self.mark_demo_dismissed_locked(); }
        let Ok(dir) = self.profile_dir(&safe) else { return false; };
        if !dir.exists() { self.write_inner().profiles.remove(&safe); return false; }
        if fs::remove_dir_all(&dir).is_err() { return false; }
        let next_active = {
            let mut g = self.write_inner();
            g.profiles.remove(&safe);
            let was_active = g.active_uid.as_deref() == Some(safe.as_str());
            if was_active { g.active_uid = None; }
            let disk_was_active = read_json_safe::<AppStateFile>(&self.state_path)
                .and_then(|s| s.active_uid).as_deref() == Some(safe.as_str());
            if was_active || disk_was_active {
                Some(g.profiles.keys().min().cloned())
            } else {
                None
            }
        };
        if let Some(next_opt) = next_active {
            let mut st = read_json_safe::<AppStateFile>(&self.state_path).unwrap_or_default();
            st.active_uid = next_opt.clone();
            let _ = write_json_atomic(&self.state_path, &st);
            self.write_inner().active_uid = next_opt;
        }
        true
    }
    pub fn delete_profile(&self, uid: &str) -> bool { let _w = self.lock_writes(); self.delete_profile_locked(uid) }

    pub fn get_appearance(&self) -> AppearanceSettings {
        if let Some(c) = self.read_inner().appearance.clone() { return c; }
        let v: AppearanceSettings = read_json_safe(&self.settings_path).unwrap_or_default();
        self.write_inner().appearance = Some(v.clone());
        v
    }
    pub fn save_appearance(&self, settings: AppearanceSettings) -> AppearanceSettings {
        let _w = self.lock_writes();
        if write_json_atomic(&self.settings_path, &settings).is_ok() {
            self.write_inner().appearance = Some(settings.clone());
        }
        settings
    }

    pub fn get_hot_rules(&self) -> HotRulesBundle {
        if let Some(c) = self.read_inner().rules.clone() { return c; }
        let v = read_json_safe(&self.rules_path).unwrap_or_else(default_hot_rules);
        self.write_inner().rules = Some(v.clone());
        v
    }
    pub fn save_hot_rules(&self, mut bundle: HotRulesBundle) -> HotRulesBundle {
        let _w = self.lock_writes();
        bundle.updated_at = now_iso();
        if write_json_atomic(&self.rules_path, &bundle).is_ok() {
            self.write_inner().rules = Some(bundle.clone());
        }
        bundle
    }

    /// Exports all non-demo profiles, appearance, and hot rules for encrypted backup (strictly excludes credentials).
    pub fn export_all_profiles_bundle(&self) -> serde_json::Value {
        let mut profiles: Vec<UidProfile> = self.read_inner().profiles.values()
            .filter(|p| p.is_demo != Some(true))
            .map(|p| (**p).clone())
            .collect();
        profiles.sort_by(|a, b| a.uid.cmp(&b.uid));
        serde_json::json!({
            "schemaVersion": 1,
            "exportedAt": now_iso(),
            "activeUid": self.get_active_uid(),
            "profiles": profiles,
            "appearance": self.get_appearance(),
            "hotRules": self.get_hot_rules(),
        })
    }

    /// Validates and restores a decrypted profile backup bundle, snapshotting any existing UIDs before overwrite.
    pub fn import_all_profiles_bundle(&self, bundle: &serde_json::Value) -> Result<usize, String> {
        let arr = bundle.get("profiles").and_then(|v| v.as_array())
            .ok_or_else(|| "备份包缺少有效的 profiles 数据。".to_string())?;
        let mut dedup: HashMap<String, UidProfile> = HashMap::with_capacity(arr.len());
        let mut order: Vec<String> = Vec::with_capacity(arr.len());
        for item in arr {
            let mut p: UidProfile = serde_json::from_value(item.clone())
                .map_err(|e| format!("备份中的档案格式无效：{e}"))?;
            let Some(clean_uid) = sanitize_id_strict(&p.uid) else {
                return Err("备份包含非法 UID，已拒绝导入。".into());
            };
            p.uid = clean_uid.clone();
            if p.is_demo != Some(true) {
                if !dedup.contains_key(&clean_uid) { order.push(clean_uid.clone()); }
                dedup.insert(clean_uid, p);
            }
        }
        let _w = self.lock_writes();
        let mut imported = 0usize;
        for uid in order {
            if let Some(p) = dedup.remove(&uid) {
                let has_existing = self.read_inner().profiles.contains_key(&p.uid);
                self.save_profile_locked(p, has_existing, Some("加密备份恢复前自动保护快照"))?;
                imported += 1;
            }
        }
        if imported > 0 { self.clear_demo_profiles_locked(); }
        if let Some(app_val) = bundle.get("appearance") {
            if let Ok(settings) = serde_json::from_value::<AppearanceSettings>(app_val.clone()) {
                if write_json_atomic(&self.settings_path, &settings).is_ok() {
                    self.write_inner().appearance = Some(settings);
                }
            }
        }
        if let Some(rules_val) = bundle.get("hotRules") {
            if let Ok(mut rules) = serde_json::from_value::<HotRulesBundle>(rules_val.clone()) {
                rules.updated_at = now_iso();
                if write_json_atomic(&self.rules_path, &rules).is_ok() {
                    self.write_inner().rules = Some(rules);
                }
            }
        }
        let preferred_active = bundle.get("activeUid").and_then(|v| v.as_str()).and_then(sanitize_id_strict);
        let next_active = {
            let g = self.read_inner();
            preferred_active.filter(|u| g.profiles.contains_key(u))
                .or_else(|| g.profiles.keys().min().cloned())
        };
        if let Some(uid) = next_active { self.set_active_uid_locked(&uid); }
        Ok(imported)
    }
}

fn migrate_from_electron_if_empty(target_dir: &Path) {
    let dst_profiles = target_dir.join("profiles");
    if fs::read_dir(&dst_profiles).map(|mut d| d.next().is_some()).unwrap_or(false) { return; }
    let Ok(appdata) = std::env::var("APPDATA") else { return; };
    let base = PathBuf::from(appdata);
    for legacy in [
        base.join("WuWa Tools").join("SolisTerminalData"),
        base.join("wuwa-tools").join("SolisTerminalData"),
        base.join("WuWa Tools").join("solis-data"),
        base.join("wuwatools").join("solis-data"),
    ] {
        let lp = legacy.join("profiles");
        if !fs::read_dir(&lp).map(|mut d| d.next().is_some()).unwrap_or(false) { continue; }
        let _ = copy_dir_recursive(&lp, &dst_profiles);
        for f in ["appearance.json", "app-state.json"] {
            let (s, d) = (legacy.join(f), target_dir.join(f));
            if s.exists() && !d.exists() { let _ = fs::copy(s, d); }
        }
        for sub in ["rules", "art-cache"] {
            if legacy.join(sub).is_dir() { let _ = copy_dir_recursive(&legacy.join(sub), &target_dir.join(sub)); }
        }
        break;
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for e in fs::read_dir(src)? {
        let e = e?;
        let d = dst.join(e.file_name());
        if e.file_type()?.is_dir() { copy_dir_recursive(&e.path(), &d)?; }
        else if e.file_type()?.is_file() && !d.exists() { fs::copy(e.path(), d)?; }
    }
    Ok(())
}

// --- Native Windows DPAPI Credential Vault ---

#[cfg(windows)]
fn dpapi_op(input: &[u8], encrypt: bool) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    if input.is_empty() { return Ok(Vec::new()); }
    unsafe {
        let mut buf = input.to_vec();
        let in_blob = CRYPT_INTEGER_BLOB { cbData: buf.len() as u32, pbData: buf.as_mut_ptr() };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        let ok = if encrypt {
            CryptProtectData(&in_blob, std::ptr::null(), std::ptr::null(), std::ptr::null_mut(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        } else {
            CryptUnprotectData(&in_blob, std::ptr::null_mut(), std::ptr::null(), std::ptr::null_mut(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        };
        if ok == 0 { return Err(if encrypt { "Windows DPAPI 加密失败" } else { "Windows DPAPI 解密失败" }.into()); }
        let res = if out.cbData == 0 || out.pbData.is_null() { Vec::new() } else { std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec() };
        if !out.pbData.is_null() { LocalFree(out.pbData as _); }
        Ok(res)
    }
}

#[cfg(windows)]
pub fn dpapi_encrypt(plaintext: &[u8]) -> Result<Vec<u8>, String> { dpapi_op(plaintext, true) }
#[cfg(windows)]
pub fn dpapi_decrypt(ciphertext: &[u8]) -> Result<Vec<u8>, String> { dpapi_op(ciphertext, false) }
#[cfg(not(windows))]
pub fn dpapi_encrypt(plaintext: &[u8]) -> Result<Vec<u8>, String> { Ok(plaintext.to_vec()) }
#[cfg(not(windows))]
pub fn dpapi_decrypt(ciphertext: &[u8]) -> Result<Vec<u8>, String> { Ok(ciphertext.to_vec()) }

pub struct CredentialVault { vault_file: PathBuf, lock: RwLock<()> }

impl CredentialVault {
    pub fn new(base_dir: PathBuf) -> Self { Self { vault_file: base_dir.join("kuro_vault.dpapi"), lock: RwLock::new(()) } }

    fn read_unlocked(&self) -> VaultCredentials {
        fs::read(&self.vault_file).ok().and_then(|r| dpapi_decrypt(&r).ok())
            .and_then(|p| serde_json::from_slice(&p).ok()).unwrap_or_default()
    }
    fn write_unlocked(&self, data: &VaultCredentials) -> Result<(), String> {
        let plain = serde_json::to_vec(data).map_err(|e| format!("凭据序列化失败: {e}"))?;
        write_bytes_atomic(&self.vault_file, &dpapi_encrypt(&plain)?)
    }

    pub fn save_kuro_credentials(&self, token: &str, dev_code: Option<&str>, uid: Option<&str>) -> Result<(), String> {
        self.save_kuro_session_with_source(token, dev_code, uid, None, None, None)
    }

    pub fn save_kuro_session(
        &self, token: &str, dev_code: Option<&str>, uid: Option<&str>, user_id: Option<&str>, bat: Option<&str>,
    ) -> Result<(), String> {
        self.save_kuro_session_with_source(token, dev_code, uid, user_id, bat, Some("h5"))
    }

    pub fn save_kuro_session_with_source(
        &self, token: &str, dev_code: Option<&str>, uid: Option<&str>,
        user_id: Option<&str>, bat: Option<&str>, source: Option<&str>,
    ) -> Result<(), String> {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        let clean_tok = token.trim().to_string();
        let token_changed = cur.kuro_bbs_token.as_deref() != Some(clean_tok.as_str());
        let valid_dc = |s: &str| !s.trim().is_empty() && !s.trim().to_ascii_uppercase().starts_with("SOLIS");
        cur.kuro_bbs_token = Some(clean_tok);
        cur.kuro_bbs_dev_code = Some(
            dev_code.map(str::trim).filter(|s| valid_dc(s)).map(str::to_string)
                .or_else(|| cur.kuro_bbs_dev_code.clone().filter(|s| valid_dc(s)))
                .unwrap_or_else(random_hex_20),
        );
        if let Some(u) = uid.map(str::trim).filter(|s| !s.is_empty()) { cur.kuro_bbs_uid = Some(u.into()); }
        let clean_opt = |v: Option<&str>| v.map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
        if let Some(id) = clean_opt(user_id) { cur.kuro_bbs_user_id = Some(id); } else if token_changed { cur.kuro_bbs_user_id = None; }
        if let Some(b) = clean_opt(bat) { cur.kuro_bbs_bat = Some(b); } else if token_changed { cur.kuro_bbs_bat = None; }
        if let Some(src) = clean_opt(source) { cur.kuro_bbs_source = Some(src.to_ascii_lowercase()); }
        else if token_changed { cur.kuro_bbs_source = None; }
        self.write_unlocked(&cur)
    }

    pub fn get_kuro_credentials(&self) -> VaultCredentials {
        let _g = self.lock.read().unwrap_or_else(|e| e.into_inner());
        self.read_unlocked()
    }

    pub fn mark_synced(&self, uid: Option<&str>) {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        if let Some(u) = uid.map(str::trim).filter(|s| !s.is_empty()) { cur.kuro_bbs_uid = Some(u.into()); }
        cur.last_sync_at = Some(now_iso());
        let _ = self.write_unlocked(&cur);
    }

    fn is_empty_vault(v: &VaultCredentials) -> bool {
        v.kuro_bbs_token.is_none() && v.kuro_bbs_dev_code.is_none() && v.kuro_bbs_uid.is_none()
            && v.kuro_bbs_user_id.is_none() && v.kuro_bbs_bat.is_none()
            && v.kuro_bbs_source.is_none() && v.last_sync_at.is_none()
            && v.webdav_url.is_none() && v.webdav_username.is_none()
            && v.webdav_password.is_none() && v.webdav_last_sync_at.is_none()
    }

    fn webdav_status_from(cur: &VaultCredentials) -> WebDavStatus {
        let configured = cur.webdav_url.as_deref().is_some_and(|s| !s.is_empty())
            && cur.webdav_username.as_deref().is_some_and(|s| !s.is_empty())
            && cur.webdav_password.as_deref().is_some_and(|s| !s.is_empty());
        WebDavStatus {
            configured,
            url: cur.webdav_url.clone(),
            username: cur.webdav_username.clone(),
            last_sync_at: cur.webdav_last_sync_at.clone(),
        }
    }

    pub fn clear_kuro_credentials(&self) {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        cur.kuro_bbs_token = None;
        cur.kuro_bbs_dev_code = None;
        cur.kuro_bbs_uid = None;
        cur.kuro_bbs_user_id = None;
        cur.kuro_bbs_bat = None;
        cur.kuro_bbs_source = None;
        cur.last_sync_at = None;
        if Self::is_empty_vault(&cur) { let _ = fs::remove_file(&self.vault_file); }
        else { let _ = self.write_unlocked(&cur); }
    }

    pub fn save_webdav_config(&self, url: &str, username: &str, password: &str) -> Result<WebDavStatus, String> {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        let (u, user, pass) = (url.trim(), username.trim(), password.trim());
        if u.is_empty() {
            cur.webdav_url = None; cur.webdav_username = None;
            cur.webdav_password = None; cur.webdav_last_sync_at = None;
            if Self::is_empty_vault(&cur) { let _ = fs::remove_file(&self.vault_file); }
            else { self.write_unlocked(&cur)?; }
            return Ok(Self::webdav_status_from(&cur));
        }
        if user.is_empty() { return Err("请输入 WebDAV 用户名。".into()); }
        let next_pass = if !pass.is_empty() { Some(pass.to_string()) } else { cur.webdav_password.clone() };
        let Some(final_pass) = next_pass.filter(|s| !s.is_empty()) else {
            return Err("请输入 WebDAV 应用密码。".into());
        };
        cur.webdav_url = Some(u.to_string());
        cur.webdav_username = Some(user.to_string());
        cur.webdav_password = Some(final_pass);
        self.write_unlocked(&cur)?;
        Ok(Self::webdav_status_from(&cur))
    }

    pub fn clear_webdav_config(&self) {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        cur.webdav_url = None; cur.webdav_username = None;
        cur.webdav_password = None; cur.webdav_last_sync_at = None;
        if Self::is_empty_vault(&cur) { let _ = fs::remove_file(&self.vault_file); }
        else { let _ = self.write_unlocked(&cur); }
    }

    pub fn get_webdav_status(&self) -> WebDavStatus {
        let _g = self.lock.read().unwrap_or_else(|e| e.into_inner());
        Self::webdav_status_from(&self.read_unlocked())
    }

    pub fn get_webdav_credentials(&self) -> Option<(String, String, String)> {
        let _g = self.lock.read().unwrap_or_else(|e| e.into_inner());
        let cur = self.read_unlocked();
        let u = cur.webdav_url.filter(|s| !s.is_empty())?;
        let user = cur.webdav_username.filter(|s| !s.is_empty())?;
        let pass = cur.webdav_password.filter(|s| !s.is_empty())?;
        Some((u, user, pass))
    }

    pub fn mark_webdav_synced(&self) {
        let _g = self.lock.write().unwrap_or_else(|e| e.into_inner());
        let mut cur = self.read_unlocked();
        cur.webdav_last_sync_at = Some(now_iso());
        let _ = self.write_unlocked(&cur);
    }
}

// --- Offline Resonator Art Cache & Pixiv/URL Importer ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredArtManifestEntry {
    resonator_id: String,
    #[serde(skip_serializing_if = "Option::is_none")] avatar_file: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] splash_file: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] pixiv_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")] source_url: Option<String>,
    updated_at: String,
}

fn mime_by_ext(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() { "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", "gif" => "image/gif", _ => "image/png" }
}
fn ext_from_mime(m: &str) -> &'static str {
    let l = m.to_ascii_lowercase();
    if l.contains("jpeg") || l.contains("jpg") { "jpg" } else if l.contains("webp") { "webp" } else if l.contains("gif") { "gif" } else { "png" }
}

pub fn parse_pixiv_input(input: &str) -> (Option<String>, Option<String>) {
    static RE_NUM: OnceLock<Regex> = OnceLock::new();
    static RE_ART: OnceLock<Regex> = OnceLock::new();
    static RE_ILL: OnceLock<Regex> = OnceLock::new();
    let s = input.trim();
    if RE_NUM.get_or_init(|| Regex::new(r"^\d{6,12}$").unwrap()).is_match(s) { return (Some(s.into()), None); }
    if let Some(c) = RE_ART.get_or_init(|| Regex::new(r"(?i)pixiv\.net/(?:[a-z]{2}/)?artworks/(\d+)").unwrap()).captures(s) {
        return (c.get(1).map(|m| m.as_str().into()), None);
    }
    if let Some(c) = RE_ILL.get_or_init(|| Regex::new(r"(?i)illust_id=(\d+)").unwrap()).captures(s) {
        return (c.get(1).map(|m| m.as_str().into()), None);
    }
    let l = s.to_ascii_lowercase();
    if l.starts_with("https://") || l.starts_with("http://") { (None, Some(s.into())) } else { (None, None) }
}

pub struct ArtCache { cache_dir: PathBuf, manifest_path: PathBuf, write_lock: Mutex<()>, cache: RwLock<Option<ResonatorArtMap>> }

impl ArtCache {
    pub fn new(base_dir: PathBuf) -> Self {
        let cache_dir = base_dir.join("art-cache");
        let _ = fs::create_dir_all(&cache_dir);
        Self { manifest_path: cache_dir.join("manifest.json"), cache_dir, write_lock: Mutex::new(()), cache: RwLock::new(None) }
    }

    fn read_manifest(&self) -> HashMap<String, StoredArtManifestEntry> { read_json_safe(&self.manifest_path).unwrap_or_default() }
    fn write_manifest(&self, m: &HashMap<String, StoredArtManifestEntry>) -> Result<(), String> {
        write_json_atomic(&self.manifest_path, m)?;
        *self.cache.write().unwrap_or_else(|e| e.into_inner()) = None;
        Ok(())
    }

    fn file_to_data_url(&self, file_name: Option<&str>) -> Option<String> {
        let full = resolve_contained_path(&self.cache_dir, file_name?).ok()?;
        let bytes = fs::read(&full).ok()?;
        let ext = full.extension().and_then(|e| e.to_str()).unwrap_or("png");
        Some(format!("data:{};base64,{}", mime_by_ext(ext), base64::engine::general_purpose::STANDARD.encode(bytes)))
    }

    fn to_art_entry(&self, id: &str, e: &StoredArtManifestEntry) -> ResonatorArtEntry {
        ResonatorArtEntry {
            resonator_id: id.into(), avatar_data_url: self.file_to_data_url(e.avatar_file.as_deref()),
            splash_data_url: self.file_to_data_url(e.splash_file.as_deref()),
            artist: e.artist.clone(), pixiv_id: e.pixiv_id.clone(), source_url: e.source_url.clone(), updated_at: e.updated_at.clone(),
        }
    }

    pub fn get_all_art(&self) -> ResonatorArtMap {
        if let Some(c) = self.cache.read().unwrap_or_else(|e| e.into_inner()).clone() { return c; }
        let out: ResonatorArtMap = self.read_manifest().iter().map(|(id, e)| (id.clone(), self.to_art_entry(id, e))).collect();
        *self.cache.write().unwrap_or_else(|e| e.into_inner()) = Some(out.clone());
        out
    }

    pub fn save_local_file(&self, resonator_id: &str, slot: ArtSlot, source_path: &Path, artist: Option<&str>) -> Result<ResonatorArtEntry, String> {
        let meta = fs::metadata(source_path).map_err(|e| format!("无法读取本地图片信息: {e}"))?;
        if meta.len() > MAX_IMAGE_BYTES as u64 { return Err("图片体积超过 12MB 上限，请压缩后再导入。".into()); }
        let bytes = fs::read(source_path).map_err(|e| format!("读取本地图片失败: {e}"))?;
        if bytes.len() > MAX_IMAGE_BYTES { return Err("图片体积超过 12MB 上限，请压缩后再导入。".into()); }
        let ext = source_path.extension().and_then(|e| e.to_str()).unwrap_or("png").to_ascii_lowercase();
        let src = source_path.to_string_lossy().to_string();
        self.store_buffer(resonator_id, slot, &bytes, &ext, Some(artist.unwrap_or("本地图库")), None, Some(&src))
    }

    pub async fn import_from_pixiv_or_url(&self, http: &HttpClients, resonator_id: &str, slot: ArtSlot, input: &str) -> ArtResult {
        let (pixiv_id, direct_url) = parse_pixiv_input(input);
        if pixiv_id.is_none() && direct_url.is_none() { return ArtResult::err("请输入有效的 Pixiv 作品链接 / ID 或直链图片 URL。"); }
        let client = http.proxy_client();
        let (mut img_url, mut artist, mut src_url) = (direct_url.unwrap_or_default(), None, input.trim().to_string());

        if let Some(ref pid) = pixiv_id {
            let resp = match client.get(format!("https://www.pixiv.net/ajax/illust/{pid}"))
                .header("Referer", "https://www.pixiv.net/").header("User-Agent", CHROME_UA).send().await
            {
                Ok(r) if r.status().is_success() => r,
                Ok(r) => return ArtResult::err(format!("Pixiv 请求失败 (HTTP {})，可改用本地导入。", r.status().as_u16())),
                Err(e) => return ArtResult::err(format!("Pixiv 请求失败（{e}），可开启代理或改用本地导入。")),
            };
            let Ok(meta) = resp.json::<serde_json::Value>().await else { return ArtResult::err("Pixiv 元数据解析失败。"); };
            if meta["error"].as_bool().unwrap_or(false) || meta["body"]["urls"].is_null() {
                return ArtResult::err(meta["message"].as_str().filter(|s| !s.is_empty()).unwrap_or("未找到该 Pixiv 作品（可能需登录或已删除）。"));
            }
            artist = meta["body"]["userName"].as_str().map(str::to_string);
            let u = &meta["body"]["urls"];
            img_url = match slot {
                ArtSlot::Splash => u["regular"].as_str().or_else(|| u["original"].as_str()),
                ArtSlot::Avatar => u["small"].as_str().or_else(|| u["regular"].as_str()),
            }.unwrap_or("").into();
            src_url = format!("https://www.pixiv.net/artworks/{pid}");
        }
        if img_url.is_empty() { return ArtResult::err("未能解析出可下载的图片地址。"); }

        let is_pixiv = img_url.contains("pximg.net") || img_url.contains("pixiv.net");
        let mut req = client.get(&img_url).header("User-Agent", CHROME_UA);
        if is_pixiv { req = req.header("Referer", "https://www.pixiv.net/"); }
        let img_resp = match req.send().await {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => return ArtResult::err(format!("图片下载失败 (HTTP {})。", r.status().as_u16())),
            Err(e) => return ArtResult::err(format!("图片下载失败：{e}")),
        };
        let ct = img_resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("image/png").to_string();
        if !ct.to_ascii_lowercase().starts_with("image/") { return ArtResult::err("目标链接不是有效图片。"); }
        if img_resp.content_length().is_some_and(|n| n > MAX_IMAGE_BYTES as u64) {
            return ArtResult::err("远端图片超过 12MB 限制。");
        }
        let mut bytes = Vec::new();
        let mut stream = img_resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = match chunk { Ok(c) => c, Err(e) => return ArtResult::err(format!("读取图片数据失败：{e}")) };
            if bytes.len().saturating_add(chunk.len()) > MAX_IMAGE_BYTES {
                return ArtResult::err("远端图片超过 12MB 限制。");
            }
            bytes.extend_from_slice(&chunk);
        }

        let label = artist.as_deref().unwrap_or(if is_pixiv { "Pixiv 画师" } else { "网络美图" });
        match self.store_buffer(resonator_id, slot, &bytes, ext_from_mime(&ct), Some(label), pixiv_id.as_deref(), Some(&src_url)) {
            Ok(entry) => ArtResult::ok(
                format!("已缓存{}{}", if slot == ArtSlot::Splash { "全身立绘" } else { "头像" },
                    artist.as_deref().map(|a| format!("（{a}）！")).unwrap_or_else(|| "！".into())),
                entry,
            ),
            Err(e) => ArtResult::err(e),
        }
    }

    pub fn clear_art(&self, resonator_id: &str, slot: Option<ArtSlot>) -> ResonatorArtMap {
        let Some(safe) = sanitize_id_strict(resonator_id) else { return self.get_all_art(); };
        let _w = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut manifest = self.read_manifest();
        let Some(mut entry) = manifest.get(&safe).cloned() else { return self.get_all_art(); };
        let rm = |f: &Option<String>| {
            if let Some(n) = f { if let Ok(p) = resolve_contained_path(&self.cache_dir, n) { let _ = fs::remove_file(p); } }
        };
        if slot.is_none() || slot == Some(ArtSlot::Avatar) { rm(&entry.avatar_file); entry.avatar_file = None; }
        if slot.is_none() || slot == Some(ArtSlot::Splash) { rm(&entry.splash_file); entry.splash_file = None; }
        if entry.avatar_file.is_none() && entry.splash_file.is_none() { manifest.remove(&safe); } else { manifest.insert(safe, entry); }
        let _ = self.write_manifest(&manifest);
        drop(_w);
        self.get_all_art()
    }

    #[allow(clippy::too_many_arguments)]
    fn store_buffer(
        &self, resonator_id: &str, slot: ArtSlot, bytes: &[u8], ext: &str,
        artist: Option<&str>, pixiv_id: Option<&str>, source_url: Option<&str>,
    ) -> Result<ResonatorArtEntry, String> {
        let safe_id = sanitize_id_strict(resonator_id).ok_or_else(|| "无效的角色 ID".to_string())?;
        let safe_ext = match ext.to_ascii_lowercase().as_str() { "jpg" | "jpeg" => "jpg", "webp" => "webp", "gif" => "gif", _ => "png" };
        let file_name = format!("{safe_id}_{}.{safe_ext}", slot.as_str());
        let _w = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        write_bytes_atomic(&resolve_contained_path(&self.cache_dir, &file_name)?, bytes)?;

        let mut manifest = self.read_manifest();
        let prev = manifest.get(&safe_id).cloned().unwrap_or_else(|| StoredArtManifestEntry {
            resonator_id: safe_id.clone(), avatar_file: None, splash_file: None,
            artist: None, pixiv_id: None, source_url: None, updated_at: now_iso(),
        });
        let next = StoredArtManifestEntry {
            resonator_id: safe_id.clone(),
            avatar_file: if slot == ArtSlot::Avatar { Some(file_name.clone()) } else { prev.avatar_file },
            splash_file: if slot == ArtSlot::Splash { Some(file_name) } else { prev.splash_file },
            artist: artist.map(str::to_string).or(prev.artist),
            pixiv_id: pixiv_id.map(str::to_string).or(prev.pixiv_id),
            source_url: source_url.map(str::to_string).or(prev.source_url),
            updated_at: now_iso(),
        };
        let entry_out = self.to_art_entry(&safe_id, &next);
        manifest.insert(safe_id, next);
        self.write_manifest(&manifest)?;
        Ok(entry_out)
    }
}
