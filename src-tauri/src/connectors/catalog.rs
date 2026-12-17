use crate::http::{is_network_error, is_timeout_error, strip_bom, HttpClients};
use crate::models::RemoteCatalogSyncResult;
use futures_util::StreamExt;
use reqwest::header::ACCEPT;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock, RwLock};
use std::time::Duration;

const EMBEDDED_CATALOG_JSON: &str = include_str!("../../../src/shared/data/catalog.json");
pub const DEFAULT_REMOTE_CATALOG_URL: &str =
    "https://raw.githubusercontent.com/cyc20050130/WuWaTools/main/src/shared/data/catalog.json";
const MAX_REMOTE_CATALOG_BYTES: usize = 2 * 1024 * 1024;
const OVERRIDE_FILE_NAME: &str = "catalog-override.json";
const DEFAULT_SONATA_SET: &str = "轻云出月";

static EMBEDDED_ENTRIES: OnceLock<Vec<CatalogEntry>> = OnceLock::new();
static GLOBAL_STORE: OnceLock<RwLock<Option<Arc<CatalogStore>>>> = OnceLock::new();

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogEntry {
    pub id: String,
    pub name: String,
    pub element: String,
    pub default_sonata_set: String,
    pub signature_weapon: Option<String>,
}

struct ValidatedCatalog {
    catalog_version: Option<String>,
    entries: Vec<CatalogEntry>,
    weapon_count: Option<usize>,
    sonata_count: Option<usize>,
}

struct RuntimeCatalog {
    entries: Vec<CatalogEntry>,
    override_json: Option<Value>,
}

/// Normalizes a resonator name or ID by stripping whitespace, punctuation, and case.
pub fn norm_resonator_name(s: &str) -> String {
    s.chars()
        .filter(|c| !c.is_whitespace() && !matches!(c, '·' | '・' | '•' | '(' | ')' | '（' | '）' | '-' | '_'))
        .flat_map(char::to_lowercase)
        .collect()
}

fn is_strict_https_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    match url::Url::parse(trimmed) {
        Ok(u) => u.scheme().eq_ignore_ascii_case("https") && u.host_str().is_some(),
        Err(_) => false,
    }
}

fn parse_and_validate_catalog(val: &Value) -> Result<ValidatedCatalog, String> {
    let obj = val.as_object().ok_or_else(|| "目录 JSON 根节点必须是对象。".to_string())?;
    let schema_ver = obj
        .get("schemaVersion")
        .and_then(Value::as_i64)
        .ok_or_else(|| "缺少有效的 schemaVersion 字段。".to_string())?;
    if schema_ver != 1 {
        return Err(format!("不支持的目录 schemaVersion ({schema_ver})，当前客户端仅支持 schemaVersion=1。"));
    }

    let res_arr = obj
        .get("resonators")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty())
        .ok_or_else(|| "目录缺少非空的 resonators 数组。".to_string())?;

    let mut entries = Vec::with_capacity(res_arr.len());
    for (idx, item) in res_arr.iter().enumerate() {
        let Some(ro) = item.as_object() else {
            return Err(format!("resonators[{idx}] 必须是 JSON 对象。"));
        };
        let id = ro
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| format!("resonators[{idx}] 缺少非空 id。"))?
            .to_string();
        let name = ro
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| format!("resonators[{idx}] ({id}) 缺少非空 name。"))?
            .to_string();
        let element = ro
            .get("element")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("spectro")
            .to_string();
        let default_sonata_set = ro
            .get("defaultSonataSet")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .or_else(|| {
                ro.get("recommendedSets")
                    .and_then(Value::as_array)
                    .and_then(|a| a.first())
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or(DEFAULT_SONATA_SET)
            .to_string();
        let signature_weapon = ro
            .get("signatureWeapon")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        entries.push(CatalogEntry {
            id,
            name,
            element,
            default_sonata_set,
            signature_weapon,
        });
    }

    let weapon_count = match obj.get("weapons") {
        None | Some(Value::Null) => None,
        Some(Value::Array(a)) => Some(a.len()),
        Some(_) => return Err("目录 weapons 字段必须是数组。".to_string()),
    };
    let sonata_count = match obj.get("sonataSets") {
        None | Some(Value::Null) => None,
        Some(Value::Array(a)) => Some(a.len()),
        Some(_) => return Err("目录 sonataSets 字段必须是数组。".to_string()),
    };
    if let Some(v) = obj.get("versions") {
        if !v.is_null() && !v.is_array() {
            return Err("目录 versions 字段必须是数组。".to_string());
        }
    }

    let catalog_version = obj
        .get("catalogVersion")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    Ok(ValidatedCatalog {
        catalog_version,
        entries,
        weapon_count,
        sonata_count,
    })
}

fn embedded_entries() -> &'static Vec<CatalogEntry> {
    EMBEDDED_ENTRIES.get_or_init(|| {
        let val: Value = serde_json::from_str(strip_bom(EMBEDDED_CATALOG_JSON))
            .expect("embedded src/shared/data/catalog.json must be valid JSON");
        parse_and_validate_catalog(&val)
            .expect("embedded src/shared/data/catalog.json must satisfy schemaVersion=1")
            .entries
    })
}

fn merge_entries(base: &[CatalogEntry], overlay: &[CatalogEntry]) -> Vec<CatalogEntry> {
    let mut merged = base.to_vec();
    let mut idx_by_id: HashMap<String, usize> = merged
        .iter()
        .enumerate()
        .map(|(i, e)| (e.id.clone(), i))
        .collect();
    for entry in overlay {
        if let Some(&idx) = idx_by_id.get(&entry.id) {
            merged[idx] = entry.clone();
        } else {
            idx_by_id.insert(entry.id.clone(), merged.len());
            merged.push(entry.clone());
        }
    }
    merged
}

fn match_in_entries(entries: &[CatalogEntry], role_name: &str) -> Option<CatalogEntry> {
    let trimmed = role_name.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(exact) = entries.iter().find(|r| r.name == trimmed) {
        return Some(exact.clone());
    }
    let norm = norm_resonator_name(trimmed);
    if norm.is_empty() {
        return None;
    }
    entries
        .iter()
        .find(|r| norm_resonator_name(&r.name) == norm || norm_resonator_name(&r.id) == norm)
        .cloned()
}

fn atomic_write_file(dest: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dest.with_extension(format!("json.{}.{}.tmp", std::process::id(), seq));
    fs::write(&tmp, bytes)?;
    if let Err(err) = fs::rename(&tmp, dest) {
        let _ = fs::remove_file(dest);
        if let Err(err2) = fs::rename(&tmp, dest) {
            let _ = fs::remove_file(&tmp);
            return Err(if err2.kind() == std::io::ErrorKind::NotFound { err } else { err2 });
        }
    }
    Ok(())
}

/// Runtime catalog store backed by compile-time embedded `catalog.json` + optional hot-reloaded `catalog-override.json`.
pub struct CatalogStore {
    data_dir: PathBuf,
    runtime: RwLock<RuntimeCatalog>,
}

impl CatalogStore {
    pub fn new(data_dir: PathBuf) -> Self {
        let base = embedded_entries();
        let override_path = data_dir.join(OVERRIDE_FILE_NAME);
        let (entries, override_json) = fs::read_to_string(&override_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(strip_bom(&raw)).ok())
            .and_then(|val| {
                parse_and_validate_catalog(&val)
                    .ok()
                    .map(|valid| (merge_entries(base, &valid.entries), Some(val)))
            })
            .unwrap_or_else(|| (base.clone(), None));

        Self {
            data_dir,
            runtime: RwLock::new(RuntimeCatalog {
                entries,
                override_json,
            }),
        }
    }

    /// Registers this `CatalogStore` as the process-wide runtime catalog used by `match_resonator_global`.
    pub fn register_global(store: &Arc<CatalogStore>) {
        let lock = GLOBAL_STORE.get_or_init(|| RwLock::new(None));
        let mut guard = lock.write().unwrap_or_else(|e| e.into_inner());
        *guard = Some(Arc::clone(store));
    }

    pub fn get_override_json(&self) -> Option<Value> {
        self.runtime
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .override_json
            .clone()
    }

    pub fn match_resonator(&self, role_name: &str) -> Option<CatalogEntry> {
        let guard = self.runtime.read().unwrap_or_else(|e| e.into_inner());
        match_in_entries(&guard.entries, role_name)
    }

    pub fn resonator_count(&self) -> usize {
        self.runtime
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .entries
            .len()
    }

    pub async fn sync_remote(&self, http: &HttpClients, custom_url: Option<&str>) -> RemoteCatalogSyncResult {
        let url = custom_url
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_REMOTE_CATALOG_URL);
        if !is_strict_https_url(url) {
            return RemoteCatalogSyncResult::err("仅允许通过 HTTPS 安全链接拉取远程数据目录。");
        }
        self.sync_remote_from_url_unchecked(http, url).await
    }

    /// Fetches, validates, atomically persists, and hot-reloads a catalog JSON from `url`.
    /// Intended for `sync_remote` (after HTTPS enforcement) and deterministic local HTTP mock tests.
    pub async fn sync_remote_from_url_unchecked(&self, http: &HttpClients, url: &str) -> RemoteCatalogSyncResult {
        let is_loopback = url.starts_with("http://127.0.0.1") || url.starts_with("http://localhost");
        let client = if is_loopback {
            http.direct_client()
        } else {
            http.proxy_client()
        };
        let resp = match client
            .get(url)
            .timeout(Duration::from_secs(15))
            .header(ACCEPT, "application/json")
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                let msg = if is_timeout_error(&e) {
                    "拉取远程目录超时，请检查网络或代理设置后重试。"
                } else if is_network_error(&e) {
                    "无法连接远程目录地址，请检查网络连接后重试。"
                } else {
                    "拉取远程目录失败，请稍后重试。"
                };
                return RemoteCatalogSyncResult::err(msg);
            }
        };

        if !is_loopback && !resp.url().scheme().eq_ignore_ascii_case("https") {
            return RemoteCatalogSyncResult::err("远程目录重定向降级为非 HTTPS 链接，已拒绝加载。");
        }

        if !resp.status().is_success() {
            return RemoteCatalogSyncResult::err(format!(
                "远程目录服务器返回 HTTP {}，未修改本地目录。",
                resp.status().as_u16()
            ));
        }
        if let Some(len) = resp.content_length() {
            if len > MAX_REMOTE_CATALOG_BYTES as u64 {
                return RemoteCatalogSyncResult::err("远程目录体积超过 2MB 安全上限，已拒绝加载。");
            }
        }

        let mut buf: Vec<u8> = Vec::with_capacity(64 * 1024);
        let mut stream = resp.bytes_stream();
        while let Some(chunk_res) = stream.next().await {
            let chunk = match chunk_res {
                Ok(c) => c,
                Err(_) => return RemoteCatalogSyncResult::err("读取远程目录数据流中断，已保持原有目录不变。"),
            };
            if buf.len().saturating_add(chunk.len()) > MAX_REMOTE_CATALOG_BYTES {
                return RemoteCatalogSyncResult::err("远程目录体积超过 2MB 安全上限，已拒绝加载。");
            }
            buf.extend_from_slice(&chunk);
        }

        let text = match std::str::from_utf8(&buf) {
            Ok(s) => s,
            Err(_) => return RemoteCatalogSyncResult::err("远程目录不是有效的 UTF-8 文本，已拒绝加载。"),
        };
        let val: Value = match serde_json::from_str(strip_bom(text)) {
            Ok(v) => v,
            Err(e) => return RemoteCatalogSyncResult::err(format!("远程目录 JSON 解析失败：{e}")),
        };
        let validated = match parse_and_validate_catalog(&val) {
            Ok(v) => v,
            Err(e) => return RemoteCatalogSyncResult::err(format!("远程目录校验未通过：{e}")),
        };

        let pretty = match serde_json::to_vec_pretty(&val) {
            Ok(b) => b,
            Err(e) => return RemoteCatalogSyncResult::err(format!("序列化目录缓存失败：{e}")),
        };
        let dest = self.data_dir.join(OVERRIDE_FILE_NAME);
        if let Err(e) = atomic_write_file(&dest, &pretty) {
            return RemoteCatalogSyncResult::err(format!("保存本地目录缓存失败：{e}"));
        }

        let merged = merge_entries(embedded_entries(), &validated.entries);
        let merged_count = merged.len();
        {
            let mut guard = self.runtime.write().unwrap_or_else(|e| e.into_inner());
            guard.entries = merged;
            guard.override_json = Some(val.clone());
        }

        let ver_label = validated
            .catalog_version
            .as_deref()
            .unwrap_or("latest");
        RemoteCatalogSyncResult {
            success: true,
            message: format!("已热更新数据目录至 {ver_label}（共 {merged_count} 位共鸣者）"),
            catalog_version: validated.catalog_version,
            resonator_count: Some(merged_count),
            weapon_count: validated.weapon_count,
            sonata_count: validated.sonata_count,
            bundle: Some(val),
        }
    }
}

/// Matches a resonator name/ID against the registered global `CatalogStore` (or the embedded `catalog.json` if unregistered).
pub fn match_resonator_global(role_name: &str) -> Option<CatalogEntry> {
    if let Some(lock) = GLOBAL_STORE.get() {
        if let Some(store) = lock.read().unwrap_or_else(|e| e.into_inner()).as_ref() {
            return store.match_resonator(role_name);
        }
    }
    match_in_entries(embedded_entries(), role_name)
}
