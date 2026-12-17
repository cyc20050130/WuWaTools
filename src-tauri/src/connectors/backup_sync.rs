use crate::http::{is_network_error, is_timeout_error, strip_bom, HttpClients};
use aes_gcm::aead::{rand_core::RngCore, Aead, KeyInit, OsRng, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use futures_util::StreamExt;
use pbkdf2::pbkdf2_hmac;
use reqwest::header::CONTENT_TYPE;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::Sha256;
use std::time::Duration;

const BACKUP_FORMAT: &str = "solis-encrypted-backup";
const BACKUP_VERSION: u32 = 1;
const BACKUP_KDF: &str = "pbkdf2-hmac-sha256";
const BACKUP_AAD: &[u8] = b"solis-backup-v1";
pub const DEFAULT_PBKDF2_ITERS: u32 = 120_000;
const MIN_PBKDF2_ITERS: u32 = 10_000;
const MAX_PBKDF2_ITERS: u32 = 1_000_000;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const MAX_WEBDAV_BODY_BYTES: usize = 25 * 1024 * 1024;
const MAX_ENCRYPTED_BACKUP_BYTES: usize = 35 * 1024 * 1024;
const DEFAULT_BACKUP_FILE_NAME: &str = "wuwatools-backup.solisbak";
const DECRYPT_ERR_MSG: &str = "备份口令错误或文件已损坏，解密失败";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EncryptedBackupEnvelope {
    format: String,
    version: u32,
    kdf: String,
    iterations: u32,
    salt_b64: String,
    nonce_b64: String,
    ciphertext_b64: String,
}

fn is_forbidden_secret_key(key: &str) -> bool {
    let norm: String = key
        .chars()
        .filter(|c| *c != '_' && *c != '-')
        .flat_map(char::to_lowercase)
        .collect();
    matches!(
        norm.as_str(),
        "kurobbstoken"
            | "kurobbsbat"
            | "kurobbsdevcode"
            | "kurobbsuserid"
            | "webdavpassword"
            | "webdavurl"
            | "webdavusername"
    )
}

/// Recursively strips any accidental credential/token fields before backup serialization.
fn strip_secret_fields(val: &Value) -> Value {
    match val {
        Value::Object(map) => {
            let mut clean = Map::with_capacity(map.len());
            for (k, v) in map {
                if is_forbidden_secret_key(k) {
                    continue;
                }
                clean.insert(k.clone(), strip_secret_fields(v));
            }
            Value::Object(clean)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(strip_secret_fields).collect()),
        other => other.clone(),
    }
}

/// Encrypts a JSON backup bundle with AES-256-GCM + PBKDF2-HMAC-SHA256 (120,000 iters, fresh `OsRng` salt & nonce).
/// Automatically strips any accidental credential/token fields before encryption.
pub fn encrypt_backup_bundle(bundle: &Value, passphrase: &str) -> Result<String, String> {
    encrypt_backup_bundle_with_iters(bundle, passphrase, DEFAULT_PBKDF2_ITERS)
}

pub(crate) fn encrypt_backup_bundle_with_iters(
    bundle: &Value,
    passphrase: &str,
    iterations: u32,
) -> Result<String, String> {
    if passphrase.trim().is_empty() {
        return Err("请先输入非空加密备份口令。".into());
    }
    if !(MIN_PBKDF2_ITERS..=MAX_PBKDF2_ITERS).contains(&iterations) {
        return Err("无效的 KDF 迭代次数配置。".into());
    }

    let sanitized = strip_secret_fields(bundle);
    let plaintext = serde_json::to_vec(&sanitized).map_err(|e| format!("序列化备份数据失败：{e}"))?;

    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut salt);
    OsRng.fill_bytes(&mut nonce_bytes);

    let mut key = [0u8; KEY_LEN];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, iterations, &mut key);

    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "初始化 AES-256-GCM 加密器失败。".to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            nonce,
            Payload {
                msg: &plaintext,
                aad: BACKUP_AAD,
            },
        )
        .map_err(|_| "加密备份数据失败。".to_string())?;

    let b64 = base64::engine::general_purpose::STANDARD;
    let envelope = EncryptedBackupEnvelope {
        format: BACKUP_FORMAT.into(),
        version: BACKUP_VERSION,
        kdf: BACKUP_KDF.into(),
        iterations,
        salt_b64: b64.encode(salt),
        nonce_b64: b64.encode(nonce_bytes),
        ciphertext_b64: b64.encode(ciphertext),
    };
    serde_json::to_string(&envelope).map_err(|e| format!("封装加密备份文件失败：{e}"))
}

/// Validates and decrypts a `.solisbak` AES-256-GCM + PBKDF2-HMAC-SHA256 encrypted backup envelope.
pub fn decrypt_backup_bundle(raw_text: &str, passphrase: &str) -> Result<Value, String> {
    if passphrase.trim().is_empty() {
        return Err("请输入备份口令后再解密。".into());
    }
    if raw_text.len() > MAX_ENCRYPTED_BACKUP_BYTES {
        return Err(DECRYPT_ERR_MSG.to_string());
    }
    let env: EncryptedBackupEnvelope = serde_json::from_str(strip_bom(raw_text).trim())
        .map_err(|_| DECRYPT_ERR_MSG.to_string())?;

    if env.format != BACKUP_FORMAT
        || env.version != BACKUP_VERSION
        || env.kdf != BACKUP_KDF
        || !(MIN_PBKDF2_ITERS..=MAX_PBKDF2_ITERS).contains(&env.iterations)
    {
        return Err(DECRYPT_ERR_MSG.to_string());
    }

    // Bound base64 field lengths before allocation to prevent DoS from crafted envelopes.
    let (salt_s, nonce_s, ct_s) = (env.salt_b64.trim(), env.nonce_b64.trim(), env.ciphertext_b64.trim());
    if salt_s.len() > 32 || nonce_s.len() > 24 || ct_s.is_empty() || ct_s.len() > MAX_ENCRYPTED_BACKUP_BYTES {
        return Err(DECRYPT_ERR_MSG.to_string());
    }
    let b64 = base64::engine::general_purpose::STANDARD;
    let salt = b64.decode(salt_s).map_err(|_| DECRYPT_ERR_MSG.to_string())?;
    let nonce_bytes = b64.decode(nonce_s).map_err(|_| DECRYPT_ERR_MSG.to_string())?;
    let ciphertext = b64.decode(ct_s).map_err(|_| DECRYPT_ERR_MSG.to_string())?;
    if salt.len() != SALT_LEN || nonce_bytes.len() != NONCE_LEN || ciphertext.is_empty() {
        return Err(DECRYPT_ERR_MSG.to_string());
    }

    let mut key = [0u8; KEY_LEN];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, env.iterations, &mut key);

    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| DECRYPT_ERR_MSG.to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plaintext = cipher
        .decrypt(
            nonce,
            Payload {
                msg: &ciphertext,
                aad: BACKUP_AAD,
            },
        )
        .map_err(|_| DECRYPT_ERR_MSG.to_string())?;

    let val: Value = serde_json::from_slice(&plaintext).map_err(|_| DECRYPT_ERR_MSG.to_string())?;
    Ok(strip_secret_fields(&val))
}

/// Strictly validates a WebDAV endpoint URL (`https://` only, non-empty host, no embedded credentials).
pub fn validate_webdav_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("请输入 WebDAV 服务器 HTTPS 地址。".into());
    }
    let parsed = url::Url::parse(trimmed).map_err(|_| "WebDAV 地址格式无效，请输入完整的 https:// 链接。".to_string())?;
    if !parsed.scheme().eq_ignore_ascii_case("https") {
        return Err("WebDAV 同步仅允许使用 https:// 加密连接。".into());
    }
    if parsed.host_str().is_none() {
        return Err("WebDAV 地址缺少有效主机名。".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("请勿在 WebDAV URL 中内嵌账号密码，请在下方表单单独填写。".into());
    }
    Ok(trimmed.to_string())
}

fn resolve_webdav_target_url(url: &str) -> String {
    if url.ends_with('/') {
        format!("{url}{DEFAULT_BACKUP_FILE_NAME}")
    } else {
        url.to_string()
    }
}

fn build_webdav_client(http: &HttpClients, target_url: &str) -> reqwest::Client {
    let is_loopback = target_url.starts_with("http://127.0.0.1") || target_url.starts_with("http://localhost");
    let origin = url::Url::parse(target_url)
        .ok()
        .map(|u| (u.scheme().to_ascii_lowercase(), u.host_str().unwrap_or("").to_ascii_lowercase(), u.port_or_known_default()));
    // Prevent Basic Auth credential leakage across hosts or HTTPS->HTTP downgrade on redirects.
    let policy = reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("WebDAV 重定向次数过多");
        }
        let next = attempt.url();
        let next_origin = (
            next.scheme().to_ascii_lowercase(),
            next.host_str().unwrap_or("").to_ascii_lowercase(),
            next.port_or_known_default(),
        );
        if !is_loopback && next_origin.0 != "https" {
            return attempt.error("WebDAV 重定向降级为非 HTTPS 协议，已拒绝");
        }
        if origin.as_ref() != Some(&next_origin) {
            return attempt.error("WebDAV 拒绝跨主机重定向以防止凭据泄露");
        }
        attempt.follow()
    });
    let mut builder = reqwest::Client::builder()
        .redirect(policy)
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(30));
    if is_loopback {
        builder = builder.no_proxy();
    }
    builder.build().unwrap_or_else(|_| {
        if is_loopback { http.direct_client() } else { http.proxy_client() }
    })
}

fn classify_webdav_http_status(status: u16, is_download: bool) -> String {
    match status {
        401 | 403 => "WebDAV 认证失败（401/403），请检查用户名与应用密码（如坚果云需使用应用专用密码）。".into(),
        404 if is_download => "云端尚未找到备份文件（404），请先执行一次「上传云端」。".into(),
        404 | 409 => "WebDAV 目标目录不存在（404/409），请先在网盘中创建对应文件夹后重试。".into(),
        405 => "WebDAV 服务器拒绝该操作（405），请检查服务器地址是否指向正确目录或文件路径。".into(),
        500..=599 => format!("WebDAV 服务器暂时不可用（HTTP {status}），请稍后重试。"),
        _ => format!("WebDAV 请求失败（HTTP {status}），请检查配置后重试。"),
    }
}

fn classify_webdav_net_err(e: &reqwest::Error, action: &str) -> String {
    if is_timeout_error(e) {
        format!("WebDAV {action}超时，请检查网络连接或代理设置后重试。")
    } else if is_network_error(e) {
        format!("无法连接 WebDAV 服务器，{action}失败，请检查网络与 HTTPS 证书。")
    } else {
        format!("WebDAV {action}失败，请稍后重试。")
    }
}

/// Uploads an encrypted `.solisbak` payload to a strictly validated HTTPS WebDAV server via HTTP PUT + Basic Auth.
pub async fn webdav_upload(
    http: &HttpClients,
    url: &str,
    username: &str,
    password: &str,
    encrypted_body: String,
) -> Result<(), String> {
    let valid = validate_webdav_url(url)?;
    webdav_upload_unchecked(http, &valid, username, password, encrypted_body).await
}

pub(crate) async fn webdav_upload_unchecked(
    http: &HttpClients,
    url: &str,
    username: &str,
    password: &str,
    encrypted_body: String,
) -> Result<(), String> {
    let target = resolve_webdav_target_url(url);
    let client = build_webdav_client(http, &target);
    let resp = client
        .put(&target)
        .timeout(Duration::from_secs(30))
        .basic_auth(username, Some(password))
        .header(CONTENT_TYPE, "application/json; charset=utf-8")
        .body(encrypted_body)
        .send()
        .await
        .map_err(|e| classify_webdav_net_err(&e, "上传"))?;

    let status = resp.status().as_u16();
    if !resp.status().is_success() {
        return Err(classify_webdav_http_status(status, false));
    }
    Ok(())
}

/// Downloads an encrypted `.solisbak` payload from a strictly validated HTTPS WebDAV server (25 MiB cap).
pub async fn webdav_download(
    http: &HttpClients,
    url: &str,
    username: &str,
    password: &str,
) -> Result<String, String> {
    let valid = validate_webdav_url(url)?;
    webdav_download_unchecked(http, &valid, username, password).await
}

pub(crate) async fn webdav_download_unchecked(
    http: &HttpClients,
    url: &str,
    username: &str,
    password: &str,
) -> Result<String, String> {
    let target = resolve_webdav_target_url(url);
    let client = build_webdav_client(http, &target);
    let resp = client
        .get(&target)
        .timeout(Duration::from_secs(30))
        .basic_auth(username, Some(password))
        .send()
        .await
        .map_err(|e| classify_webdav_net_err(&e, "下载"))?;

    let status = resp.status().as_u16();
    if !resp.status().is_success() {
        return Err(classify_webdav_http_status(status, true));
    }
    if let Some(len) = resp.content_length() {
        if len > MAX_WEBDAV_BODY_BYTES as u64 {
            return Err("云端备份文件超过 25MB 安全上限，已拒绝下载。".into());
        }
    }

    let mut buf: Vec<u8> = Vec::with_capacity(64 * 1024);
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|_| "WebDAV 下载数据流中断，请重试。".to_string())?;
        if buf.len().saturating_add(chunk.len()) > MAX_WEBDAV_BODY_BYTES {
            return Err("云端备份文件超过 25MB 安全上限，已中止下载。".into());
        }
        buf.extend_from_slice(&chunk);
    }
    String::from_utf8(buf).map_err(|_| "云端备份文件不是有效的 UTF-8 加密封包。".to_string())
}

#[cfg(windows)]
const WINRT_TOAST_PS_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$title = [System.Security.SecurityElement]::Escape($env:SOLIS_TOAST_TITLE)
$body = [System.Security.SecurityElement]::Escape($env:SOLIS_TOAST_BODY)
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$xmlStr = "<toast><visual><binding template='ToastGeneric'><text>$title</text><text>$body</text></binding></visual></toast>"
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml($xmlStr)
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
"#;

/// Fires a native Windows desktop Toast notification via hidden WinRT invocation (zero shell/XML injection).
#[cfg(windows)]
pub fn send_windows_toast(title: &str, body: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::Instant;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const TOAST_TIMEOUT: Duration = Duration::from_secs(10);

    let utf16_bytes: Vec<u8> = WINRT_TOAST_PS_SCRIPT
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
        .env("SOLIS_TOAST_TITLE", title)
        .env("SOLIS_TOAST_BODY", body)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("无法发送桌面通知：{e}"))?;

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st,
            Ok(None) => {
                if started.elapsed() >= TOAST_TIMEOUT {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("发送 Windows 桌面通知超时。".into());
                }
                std::thread::sleep(Duration::from_millis(30));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("桌面通知状态异常：{e}"));
            }
        }
    };

    if !status.success() {
        return Err("发送 Windows 桌面通知失败，请确认系统未禁用通知权限。".into());
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn send_windows_toast(_title: &str, _body: &str) -> Result<(), String> {
    Err("当前系统不支持 Windows 原生桌面通知。".into())
}
