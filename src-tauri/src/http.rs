use reqwest::{Client, Proxy, Response};
use serde_json::Value;
use std::sync::RwLock;
use std::time::Duration;

pub const CHROME_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub fn strip_bom(text: &str) -> &str { text.strip_prefix('\u{feff}').unwrap_or(text) }

/// Parses a JSON value that may already be structured or double-encoded as a JSON string.
pub fn parse_json_field(raw: Option<&Value>) -> Option<Value> {
    let v = raw?;
    if v.is_null() { return None; }
    match v.as_str() {
        Some(s) => {
            let clean = strip_bom(s).trim();
            (!clean.is_empty()).then(|| serde_json::from_str(clean).ok()).flatten()
        }
        None => Some(v.clone()),
    }
}

pub fn is_timeout_error(err: &reqwest::Error) -> bool { err.is_timeout() }
pub fn is_network_error(err: &reqwest::Error) -> bool { err.is_connect() || err.is_request() || err.is_timeout() }

fn normalize_proxy_url(raw: &str) -> String {
    let t = raw.trim();
    if t.contains("://") { t.to_string() } else { format!("http://{t}") }
}

/// Reads active system proxy URL from env (`HTTPS_PROXY`/`HTTP_PROXY`) or Windows Registry Internet Settings.
pub fn detect_system_proxy_url() -> Option<String> {
    for key in ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "HTTP_PROXY", "http_proxy"] {
        if let Ok(val) = std::env::var(key) {
            if !val.trim().is_empty() { return Some(normalize_proxy_url(&val)); }
        }
    }
    #[cfg(windows)]
    { return read_windows_system_proxy(); }
    #[cfg(not(windows))]
    None
}

#[cfg(windows)]
fn read_windows_system_proxy() -> Option<String> {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, REG_DWORD,
        REG_EXPAND_SZ, REG_SZ,
    };
    let w = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, w("Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings").as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return None;
        }
        let mut ty = 0u32;
        let mut enabled = 0u32;
        let mut sz = std::mem::size_of::<u32>() as u32;
        if RegQueryValueExW(hkey, w("ProxyEnable").as_ptr(), std::ptr::null_mut(), &mut ty, (&mut enabled as *mut u32).cast(), &mut sz) != 0
            || ty != REG_DWORD || enabled == 0
        {
            RegCloseKey(hkey);
            return None;
        }
        let srv_name = w("ProxyServer");
        let mut buf_size = 0u32;
        if RegQueryValueExW(hkey, srv_name.as_ptr(), std::ptr::null_mut(), &mut ty, std::ptr::null_mut(), &mut buf_size) != 0
            || (ty != REG_SZ && ty != REG_EXPAND_SZ) || buf_size < 2
        {
            RegCloseKey(hkey);
            return None;
        }
        let n_u16 = (buf_size as usize).div_ceil(2);
        let mut wide = vec![0u16; n_u16];
        let mut cap = (n_u16 * 2) as u32;
        let ok = RegQueryValueExW(hkey, srv_name.as_ptr(), std::ptr::null_mut(), &mut ty, wide.as_mut_ptr().cast(), &mut cap);
        RegCloseKey(hkey);
        if ok != 0 { return None; }
        let slice = &wide[..((cap as usize) / 2).min(wide.len())];
        let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        let raw = String::from_utf16_lossy(&slice[..len]).trim().to_string();
        if raw.is_empty() { return None; }
        if !raw.contains('=') { return Some(normalize_proxy_url(&raw)); }
        let (mut https_v, mut http_v) = (None, None);
        for (k, v) in raw.split(';').filter_map(|p| p.split_once('=')) {
            let vt = v.trim();
            if vt.is_empty() { continue; }
            match k.trim().to_ascii_lowercase().as_str() {
                "https" => https_v = Some(normalize_proxy_url(vt)),
                "http" => http_v = Some(normalize_proxy_url(vt)),
                _ => {}
            }
        }
        https_v.or(http_v)
    }
}

/// Dual-route HTTP hub: `direct_client()` strictly `.no_proxy()` (CN KuroBBS/Gacha);
/// `proxy_client()` respects env & Windows Registry proxy (GitHub/Pixiv/Global Gacha).
pub struct HttpClients {
    direct: Client,
    proxy_cached: RwLock<(Option<String>, Client)>,
}

impl HttpClients {
    pub fn new() -> Self {
        let direct = Client::builder().no_proxy().connect_timeout(Duration::from_secs(10)).timeout(Duration::from_secs(20))
            .build().expect("direct reqwest client");
        let p = detect_system_proxy_url();
        let client = build_proxy_client(p.as_deref());
        Self { direct, proxy_cached: RwLock::new((p, client)) }
    }

    pub fn direct_client(&self) -> Client { self.direct.clone() }

    pub fn proxy_client(&self) -> Client {
        let current = detect_system_proxy_url();
        if let Ok(g) = self.proxy_cached.read() {
            if g.0 == current { return g.1.clone(); }
        }
        let rebuilt = build_proxy_client(current.as_deref());
        if let Ok(mut g) = self.proxy_cached.write() { *g = (current, rebuilt.clone()); }
        rebuilt
    }
}
impl Default for HttpClients { fn default() -> Self { Self::new() } }

fn build_proxy_client(proxy_url: Option<&str>) -> Client {
    let mut b = Client::builder().connect_timeout(Duration::from_secs(12)).timeout(Duration::from_secs(25));
    if let Some(p) = proxy_url.and_then(|u| Proxy::all(u).ok()) { b = b.proxy(p); }
    b.build().unwrap_or_else(|_| Client::new())
}

/// Retries an async HTTP request closure on 429, 5xx, or transient timeout/network errors.
pub async fn send_with_retry<F, Fut>(max_attempts: usize, mut make_req: F) -> Result<Response, reqwest::Error>
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = Result<Response, reqwest::Error>>,
{
    let attempts = max_attempts.max(1);
    let mut last_err = None;
    for attempt in 0..attempts {
        match make_req().await {
            Ok(resp) => {
                let s = resp.status().as_u16();
                if attempt + 1 < attempts && (s == 429 || s >= 500) {
                    tokio::time::sleep(Duration::from_millis(if s == 429 { 900 } else { 600 })).await;
                    continue;
                }
                return Ok(resp);
            }
            Err(err) => {
                let retryable = is_timeout_error(&err) || is_network_error(&err);
                last_err = Some(err);
                if attempt + 1 < attempts && retryable {
                    tokio::time::sleep(Duration::from_millis(600)).await;
                    continue;
                }
                break;
            }
        }
    }
    Err(last_err.expect("send_with_retry exited without error"))
}
