use crate::http::{is_timeout_error, HttpClients};
use crate::models::{FileResult, GitHubReleaseInfo, UpdateDownloadProgress};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;

const DEFAULT_GH_API_BASE: &str = "https://api.github.com";
const DEFAULT_GH_WEB_BASE: &str = "https://github.com";

fn parse_semver(v: &str) -> (Vec<u64>, Vec<String>) {
    let trimmed = v.trim();
    let stripped = trimmed.strip_prefix(['v', 'V']).unwrap_or(trimmed);
    let no_build = stripped.split('+').next().unwrap_or("");
    let (core_s, pre_s) = no_build.split_once('-').unwrap_or((no_build, ""));
    let core = core_s.split('.').map(|s| s.trim().parse::<u64>().unwrap_or(0)).collect();
    let pre = if pre_s.is_empty() { Vec::new() } else { pre_s.split('.').map(str::to_string).collect() };
    (core, pre)
}

fn parse_num_ident(s: &str) -> Option<u128> {
    (!s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse::<u128>().ok()).flatten()
}

/// Full SemVer 2.0.0 strict weak ordering (`latest > current`), including leading-zero numeric equivalence.
pub fn is_newer_version(latest: &str, current: &str) -> bool {
    let ((ac, ap), (bc, bp)) = (parse_semver(latest), parse_semver(current));
    for i in 0..ac.len().max(bc.len()) {
        let (av, bv) = (ac.get(i).copied().unwrap_or(0), bc.get(i).copied().unwrap_or(0));
        if av != bv {
            return av > bv;
        }
    }
    if ap.is_empty() && bp.is_empty() { return false; }
    if ap.is_empty() { return true; }
    if bp.is_empty() { return false; }
    for i in 0..ap.len().max(bp.len()) {
        match (ap.get(i), bp.get(i)) {
            (None, _) => return false,
            (_, None) => return true,
            (Some(a), Some(b)) if a != b => match (parse_num_ident(a), parse_num_ident(b)) {
                (Some(an), Some(bn)) => if an != bn { return an > bn; },
                (Some(_), None) => return false,
                (None, Some(_)) => return true,
                (None, None) => return a > b,
            },
            _ => {}
        }
    }
    false
}

fn is_windows_reserved_stem(stem: &str) -> bool {
    matches!(
        stem.to_ascii_uppercase().as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    )
}

/// Sanitizes an `.exe` filename, rejecting directory traversal, empty stems, and Win32 device names (`CON.exe`).
pub fn sanitize_exe_filename(asset_name: &str) -> Option<String> {
    let raw = asset_name.trim();
    let base = if raw.is_empty() { "WuWaTools-Update.exe" } else { raw.rsplit(['/', '\\']).next().unwrap_or(raw) };
    let clean: String = base
        .chars()
        .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control() { '_' } else { c })
        .collect();
    let stem = clean.split('.').next().unwrap_or("").trim();
    (!clean.is_empty()
        && clean != "."
        && clean != ".."
        && !stem.is_empty()
        && !is_windows_reserved_stem(stem)
        && clean.to_ascii_lowercase().ends_with(".exe"))
    .then_some(clean)
}

/// Validates an HTTPS `.exe` download URL (allows query strings on CDN signed links).
pub fn validate_https_exe_url(raw: &str) -> Option<String> {
    let clean = raw.trim();
    let parsed = url::Url::parse(clean).ok()?;
    if parsed.scheme().eq_ignore_ascii_case("https")
        && parsed.host_str().is_some()
        && parsed.path().to_ascii_lowercase().ends_with(".exe")
    {
        Some(clean.to_string())
    } else {
        None
    }
}

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((hi << 4) | lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Extracts `(relative_href, sanitized_exe_name)` from GitHub's `expanded_assets/<tag>` HTML fragment.
pub(crate) fn extract_exe_from_expanded_assets(
    html: &str,
    repo_slug: &str,
    tag: &str,
) -> Option<(String, String)> {
    let needle = format!(
        "/{}/releases/download/{}/",
        repo_slug.to_ascii_lowercase(),
        tag.to_ascii_lowercase()
    );
    let html_lower = html.to_ascii_lowercase();
    let mut offset = 0usize;
    while let Some(rel_pos) = html_lower[offset..].find(&needle) {
        let start = offset + rel_pos;
        let rest = &html[start..];
        let end = rest
            .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>' | '#'))
            .unwrap_or(rest.len());
        let href = &rest[..end];
        let path_only = href.split('?').next().unwrap_or(href);
        if path_only.to_ascii_lowercase().ends_with(".exe") {
            let raw_name = path_only.rsplit('/').next().unwrap_or("");
            let decoded = percent_decode_utf8(raw_name);
            if let Some(safe_name) = sanitize_exe_filename(&decoded) {
                return Some((href.to_string(), safe_name));
            }
        }
        offset = start + needle.len();
    }
    None
}

/// Normalizes and validates a 64-character hexadecimal SHA-256 digest string.
pub fn normalize_sha256_hex(raw: &str) -> Option<String> {
    let clean = raw.trim();
    (clean.len() == 64 && clean.bytes().all(|b| b.is_ascii_hexdigit()))
        .then(|| clean.to_ascii_lowercase())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LatestManifest {
    #[serde(default)] version: Option<String>,
    #[serde(default, alias = "tag_name")] tag_name: Option<String>,
    #[serde(default, alias = "release_name")] release_name: Option<String>,
    #[serde(default, alias = "release_url")] release_url: Option<String>,
    #[serde(default, alias = "release_notes", alias = "notes")] release_notes: Option<String>,
    #[serde(default, alias = "published_at")] published_at: Option<String>,
    #[serde(default, alias = "asset_name")] asset_name: Option<String>,
    #[serde(default, alias = "download_url")] download_url: Option<String>,
    #[serde(default, alias = "asset_size")] asset_size: Option<u64>,
    #[serde(default)] sha256: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawAsset {
    #[serde(default)] name: Option<String>,
    #[serde(default)] size: Option<u64>,
    #[serde(default)] browser_download_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawRelease {
    #[serde(default)] tag_name: Option<String>,
    #[serde(default)] name: Option<String>,
    #[serde(default)] html_url: Option<String>,
    #[serde(default)] published_at: Option<String>,
    #[serde(default)] body: Option<String>,
    #[serde(default)] draft: Option<bool>,
    #[serde(default)] assets: Option<Vec<RawAsset>>,
}

fn pick_exe(r: &RawRelease) -> Option<&RawAsset> {
    r.assets.as_ref()?.iter().find(|a| a.name.as_deref().map(|n| n.to_ascii_lowercase().ends_with(".exe")).unwrap_or(false))
}

fn emit_err<F: FnMut(UpdateDownloadProgress)>(on_progress: &mut F, transferred: u64, total: u64, message: String) -> FileResult {
    on_progress(UpdateDownloadProgress { percent: 0, transferred, total, status: "error".into(), message: Some(message.clone()) });
    FileResult { success: false, file_path: None, message }
}

pub struct GitHubUpdateConnector {
    current_version: String,
    repo_slug: String,
    web_base: String,
    api_base: String,
}

impl GitHubUpdateConnector {
    pub fn new(current_version: impl Into<String>, repo_slug: impl Into<String>) -> Self {
        Self::with_bases(current_version, repo_slug, DEFAULT_GH_WEB_BASE, DEFAULT_GH_API_BASE)
    }

    pub fn with_api_base(current_version: impl Into<String>, repo_slug: impl Into<String>, api_base: impl Into<String>) -> Self {
        let base = api_base.into();
        Self::with_bases(current_version, repo_slug, base.clone(), base)
    }

    pub fn with_bases(
        current_version: impl Into<String>,
        repo_slug: impl Into<String>,
        web_base: impl Into<String>,
        api_base: impl Into<String>,
    ) -> Self {
        Self {
            current_version: current_version.into(),
            repo_slug: repo_slug.into(),
            web_base: web_base.into(),
            api_base: api_base.into(),
        }
    }

    fn base_fail(&self, error: impl Into<String>) -> GitHubReleaseInfo {
        GitHubReleaseInfo {
            checked: false, has_update: false,
            current_version: self.current_version.clone(), latest_version: self.current_version.clone(),
            release_name: None,
            release_url: (!self.repo_slug.is_empty()).then(|| format!("https://github.com/{}/releases", self.repo_slug)),
            download_url: None, asset_name: None, asset_size: None, sha256: None, published_at: None, notes: None,
            repo_slug: self.repo_slug.clone(), error: Some(error.into()),
        }
    }

    fn to_info(&self, data: &RawRelease) -> GitHubReleaseInfo {
        let raw_tag = data.tag_name.as_deref().filter(|s| !s.is_empty()).unwrap_or(&self.current_version);
        let latest = raw_tag.strip_prefix(['v', 'V']).unwrap_or(raw_tag).to_string();
        let exe = pick_exe(data);
        GitHubReleaseInfo {
            checked: true,
            has_update: is_newer_version(&latest, &self.current_version),
            current_version: self.current_version.clone(),
            latest_version: latest,
            release_name: data.name.clone().or_else(|| data.tag_name.clone()),
            release_url: data.html_url.clone().or_else(|| Some(format!("https://github.com/{}/releases", self.repo_slug))),
            download_url: exe.and_then(|a| a.browser_download_url.clone()).or_else(|| data.html_url.clone()),
            asset_name: exe.and_then(|a| a.name.clone()),
            asset_size: exe.and_then(|a| a.size),
            sha256: None,
            published_at: data.published_at.clone(),
            notes: data.body.as_deref().map(|b| b.chars().take(600).collect()),
            repo_slug: self.repo_slug.clone(),
            error: None,
        }
    }

    async fn fetch_fallback_release(&self, client: &reqwest::Client) -> Option<RawRelease> {
        let url = format!("{}/repos/{}/releases?per_page=5", self.api_base.trim_end_matches('/'), self.repo_slug);
        let resp = client.get(&url).timeout(Duration::from_secs(15))
            .header("Accept", "application/vnd.github+json").header("User-Agent", "WuWaTools-Desktop")
            .send().await.ok()?;
        if !resp.status().is_success() { return None; }
        let pub_list: Vec<RawRelease> = resp.json::<Vec<RawRelease>>().await.ok()?.into_iter().filter(|r| !r.draft.unwrap_or(false)).collect();
        let idx = pub_list.iter().position(|r| pick_exe(r).is_some()).unwrap_or(0);
        pub_list.into_iter().nth(idx)
    }

    /// Tier 1 (zero API rate limit): GitHub Releases CDN `latest.json`.
    async fn fetch_cdn_latest_json(&self, client: &reqwest::Client) -> Option<GitHubReleaseInfo> {
        let url = format!(
            "{}/{}/releases/latest/download/latest.json",
            self.web_base.trim_end_matches('/'),
            self.repo_slug
        );
        let resp = client
            .get(&url)
            .timeout(Duration::from_secs(12))
            .header("Accept", "application/json")
            .header("User-Agent", "WuWaTools-Desktop")
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let m: LatestManifest = resp.json().await.ok()?;
        let raw_ver = m
            .version
            .as_deref()
            .or(m.tag_name.as_deref())
            .map(str::trim)
            .filter(|s| !s.is_empty())?;
        let latest = raw_ver.strip_prefix(['v', 'V']).unwrap_or(raw_ver).to_string();
        let download_url = validate_https_exe_url(m.download_url.as_deref()?)?;
        let raw_asset = m
            .asset_name
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
            .or_else(|| {
                url::Url::parse(&download_url)
                    .ok()
                    .and_then(|u| u.path().rsplit('/').next().map(percent_decode_utf8))
            })?;
        let asset_name = sanitize_exe_filename(&raw_asset)?;
        let tag = m
            .tag_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("v{latest}"));
        let release_url = m
            .release_url
            .filter(|u| u.trim().to_ascii_lowercase().starts_with("https://"))
            .unwrap_or_else(|| format!("https://github.com/{}/releases/tag/{tag}", self.repo_slug));
        Some(GitHubReleaseInfo {
            checked: true,
            has_update: is_newer_version(&latest, &self.current_version),
            current_version: self.current_version.clone(),
            latest_version: latest,
            release_name: m.release_name.or(Some(tag)),
            release_url: Some(release_url),
            download_url: Some(download_url),
            asset_name: Some(asset_name),
            asset_size: m.asset_size,
            sha256: m.sha256.as_deref().and_then(normalize_sha256_hex),
            published_at: m.published_at,
            notes: m.release_notes.as_deref().map(|b| b.chars().take(600).collect()),
            repo_slug: self.repo_slug.clone(),
            error: None,
        })
    }

    /// Tier 2 (zero API rate limit): `releases/latest` redirect -> `expanded_assets/<tag>` HTML scrape.
    async fn fetch_web_release_fallback(&self, client: &reqwest::Client) -> Option<GitHubReleaseInfo> {
        let base = self.web_base.trim_end_matches('/');
        let latest_url = format!("{base}/{}/releases/latest", self.repo_slug);
        let resp = client
            .get(&latest_url)
            .timeout(Duration::from_secs(12))
            .header("Accept", "text/html")
            .header("User-Agent", "WuWaTools-Desktop")
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let raw_tag = resp
            .url()
            .path()
            .split_once("/releases/tag/")
            .map(|(_, t)| t.trim_matches('/').split('/').next().unwrap_or(""))
            .filter(|t| !t.is_empty())?
            .to_string();
        let tag = percent_decode_utf8(&raw_tag);
        let latest = tag.strip_prefix(['v', 'V']).unwrap_or(&tag).to_string();
        let release_url = format!("https://github.com/{}/releases/tag/{tag}", self.repo_slug);

        let assets_url = format!("{base}/{}/releases/expanded_assets/{raw_tag}", self.repo_slug);
        let html = client
            .get(&assets_url)
            .timeout(Duration::from_secs(12))
            .header("Accept", "text/html")
            .header("User-Agent", "WuWaTools-Desktop")
            .send()
            .await
            .ok()
            .filter(|r| r.status().is_success())?
            .text()
            .await
            .ok()?;

        let (href, asset_name) = extract_exe_from_expanded_assets(&html, &self.repo_slug, &tag)
            .or_else(|| extract_exe_from_expanded_assets(&html, &self.repo_slug, &raw_tag))?;
        let download_url = validate_https_exe_url(&format!("https://github.com{href}"))?;

        Some(GitHubReleaseInfo {
            checked: true,
            has_update: is_newer_version(&latest, &self.current_version),
            current_version: self.current_version.clone(),
            latest_version: latest,
            release_name: Some(tag),
            release_url: Some(release_url),
            download_url: Some(download_url),
            asset_name: Some(asset_name),
            asset_size: None,
            sha256: None,
            published_at: None,
            notes: None,
            repo_slug: self.repo_slug.clone(),
            error: None,
        })
    }

    pub async fn check_for_updates(&self, http: &HttpClients) -> GitHubReleaseInfo {
        if !self.repo_slug.contains('/') {
            return self.base_fail("尚未配置 GitHub 仓库地址。");
        }
        let web_client = if self.web_base.starts_with("http://127.0.0.1") { http.direct_client() } else { http.proxy_client() };
        // Tier 1: GitHub Releases CDN `latest.json` (zero 60/hr API rate limit)
        if let Some(info) = self.fetch_cdn_latest_json(&web_client).await {
            return info;
        }
        // Tier 2: Web `releases/latest` redirect -> `expanded_assets/<tag>` (zero 60/hr API rate limit)
        if let Some(info) = self.fetch_web_release_fallback(&web_client).await {
            return info;
        }
        // Tier 3: GitHub REST API fallback
        let client = if self.api_base.starts_with("http://127.0.0.1") { http.direct_client() } else { http.proxy_client() };
        let url = format!("{}/repos/{}/releases/latest", self.api_base.trim_end_matches('/'), self.repo_slug);
        let resp = match client.get(&url).timeout(Duration::from_secs(15))
            .header("Accept", "application/vnd.github+json").header("User-Agent", "WuWaTools-Desktop").send().await
        {
            Ok(r) => r,
            Err(e) => return self.base_fail(if is_timeout_error(&e) {
                "连接 GitHub 超时，请检查网络或代理设置后重试。"
            } else {
                "无法连接 GitHub 服务器，请检查网络或代理设置。"
            }),
        };
        let status = resp.status().as_u16();
        if status == 404 {
            return match self.fetch_fallback_release(&client).await {
                Some(fb) => self.to_info(&fb),
                None => {
                    let mut info = self.base_fail("");
                    info.checked = true;
                    info.error = None;
                    info.notes = Some("仓库尚未发布正式 Release，当前已是最新版本。".into());
                    info
                }
            };
        }
        if status == 403 || status == 429 {
            let limited = status == 429 || resp.headers().get("x-ratelimit-remaining").and_then(|v| v.to_str().ok()) == Some("0");
            return self.base_fail(if limited {
                "GitHub API 访问频率受限，请稍后再试或直接打开发布页查看。".into()
            } else {
                format!("GitHub API 拒绝访问 (HTTP {status})。")
            });
        }
        if !resp.status().is_success() {
            return self.base_fail(format!("GitHub 服务器返回异常 (HTTP {status})，请稍后重试。"));
        }
        let Ok(data) = resp.json::<RawRelease>().await else {
            return self.base_fail("解析 GitHub Release 数据失败，请稍后重试。");
        };
        if pick_exe(&data).is_none() {
            if let Some(fb) = self.fetch_fallback_release(&client).await.filter(|r| pick_exe(r).is_some()) {
                return self.to_info(&fb);
            }
        }
        self.to_info(&data)
    }

    pub async fn download_and_install_update<F: FnMut(UpdateDownloadProgress)>(
        &self,
        http: &HttpClients,
        download_url: &str,
        asset_name: &str,
        expected_sha256: Option<&str>,
        temp_dir: &Path,
        on_progress: F,
    ) -> FileResult {
        self.download_update_inner(http, download_url, asset_name, expected_sha256, temp_dir, true, on_progress).await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn download_update_inner<F: FnMut(UpdateDownloadProgress)>(
        &self,
        http: &HttpClients,
        download_url: &str,
        asset_name: &str,
        expected_sha256: Option<&str>,
        temp_dir: &Path,
        launch: bool,
        on_progress: F,
    ) -> FileResult {
        self.download_update_core(http, download_url, asset_name, expected_sha256, temp_dir, launch, false, on_progress).await
    }

    #[cfg(test)]
    #[allow(clippy::too_many_arguments)]
    pub(crate) async fn download_update_for_test<F: FnMut(UpdateDownloadProgress)>(
        &self,
        http: &HttpClients,
        download_url: &str,
        asset_name: &str,
        expected_sha256: Option<&str>,
        temp_dir: &Path,
        on_progress: F,
    ) -> FileResult {
        self.download_update_core(http, download_url, asset_name, expected_sha256, temp_dir, false, true, on_progress).await
    }

    #[allow(clippy::too_many_arguments)]
    async fn download_update_core<F: FnMut(UpdateDownloadProgress)>(
        &self,
        http: &HttpClients,
        download_url: &str,
        asset_name: &str,
        expected_sha256: Option<&str>,
        temp_dir: &Path,
        launch: bool,
        allow_loopback_http: bool,
        mut on_progress: F,
    ) -> FileResult {
        let clean_url = download_url.trim();
        let is_test_loopback = allow_loopback_http && clean_url.starts_with("http://127.0.0.1:");
        let url_ok = is_test_loopback
            || url::Url::parse(clean_url)
                .map(|u| u.scheme().eq_ignore_ascii_case("https") && u.host_str().is_some())
                .unwrap_or(false);
        if !url_ok {
            return emit_err(&mut on_progress, 0, 0, "无效的更新下载地址（仅支持 HTTPS）。".into());
        }
        let expected_norm = match expected_sha256.map(str::trim).filter(|s| !s.is_empty()) {
            Some(raw) => match normalize_sha256_hex(raw) {
                Some(h) => Some(h),
                None => return emit_err(&mut on_progress, 0, 0, "更新包 SHA-256 完整性校验失败，已自动删除异常文件".into()),
            },
            None => None,
        };
        let Some(safe_name) = sanitize_exe_filename(asset_name) else {
            return emit_err(&mut on_progress, 0, 0, "安装包格式不受支持，请前往 GitHub Releases 页面手动下载。".into());
        };
        let dest_path = temp_dir.join(&safe_name);
        let part_path = temp_dir.join(format!("{safe_name}.part"));
        let _ = std::fs::remove_file(&part_path);
        on_progress(UpdateDownloadProgress { percent: 0, transferred: 0, total: 0, status: "downloading".into(), message: Some("正在连接 GitHub 下载节点...".into()) });

        let client = if is_test_loopback { http.direct_client() } else { http.proxy_client() };
        let mut resp = match client.get(clean_url).timeout(Duration::from_secs(600))
            .header("User-Agent", "WuWaTools-Desktop").header("Accept", "application/octet-stream").send().await
        {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => return emit_err(&mut on_progress, 0, 0, format!("下载更新包失败：下载服务器响应异常 (HTTP {})", r.status().as_u16())),
            Err(e) => return emit_err(&mut on_progress, 0, 0, if is_timeout_error(&e) { "下载更新包超时，请检查网络或代理设置后重试。".into() } else { format!("下载更新包失败：{e}") }),
        };
        if !is_test_loopback && !resp.url().scheme().eq_ignore_ascii_case("https") {
            return emit_err(&mut on_progress, 0, 0, "下载重定向降级为非 HTTPS 链接，已拒绝下载。".into());
        }

        let total = resp.content_length().unwrap_or(0);
        let mut file = match tokio::fs::File::create(&part_path).await {
            Ok(f) => f,
            Err(e) => return emit_err(&mut on_progress, 0, total, format!("下载更新包失败：无法创建临时文件 ({e})")),
        };

        let mut hasher = Sha256::new();
        let (mut transferred, mut last_emit, mut emitted_once) = (0u64, Instant::now(), false);
        loop {
            match resp.chunk().await {
                Ok(Some(chunk)) => {
                    hasher.update(&chunk);
                    if let Err(e) = file.write_all(&chunk).await {
                        drop(file);
                        let _ = std::fs::remove_file(&part_path);
                        return emit_err(&mut on_progress, transferred, total, format!("下载更新包失败：写入磁盘失败 ({e})"));
                    }
                    transferred += chunk.len() as u64;
                    if !emitted_once || last_emit.elapsed() >= Duration::from_millis(120) || (total > 0 && transferred >= total) {
                        emitted_once = true;
                        last_emit = Instant::now();
                        let pct = transferred.saturating_mul(100).checked_div(total).map_or(0, |v| v.min(99) as u8);
                        on_progress(UpdateDownloadProgress {
                            percent: pct, transferred, total, status: "downloading".into(),
                            message: Some(if total > 0 { format!("正在下载更新包 ({pct}%)...") } else { "正在下载更新包...".into() }),
                        });
                    }
                }
                Ok(None) => break,
                Err(e) => {
                    drop(file);
                    let _ = std::fs::remove_file(&part_path);
                    let msg = if is_timeout_error(&e) { "下载更新包超时，请检查网络或代理设置后重试。".into() } else { format!("下载更新包失败：{e}") };
                    return emit_err(&mut on_progress, transferred, total, msg);
                }
            }
        }
        if let Err(e) = file.flush().await {
            drop(file);
            let _ = std::fs::remove_file(&part_path);
            return emit_err(&mut on_progress, transferred, total, format!("下载更新包失败：刷新缓冲区失败 ({e})"));
        }
        drop(file);

        if let Some(expected_hex) = expected_norm {
            let actual_hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
            if !actual_hex.eq_ignore_ascii_case(&expected_hex) {
                let _ = std::fs::remove_file(&part_path);
                let _ = std::fs::remove_file(&dest_path);
                return emit_err(
                    &mut on_progress,
                    transferred,
                    total,
                    "更新包 SHA-256 完整性校验失败，已自动删除异常文件".into(),
                );
            }
        }
        if let Err(e) = std::fs::rename(&part_path, &dest_path) {
            let _ = std::fs::remove_file(&dest_path);
            if let Err(e2) = std::fs::rename(&part_path, &dest_path) {
                let _ = std::fs::remove_file(&part_path);
                return emit_err(&mut on_progress, transferred, total, format!("下载更新包失败：重命名安装文件失败 ({e2}, {e})"));
            }
        }

        on_progress(UpdateDownloadProgress {
            percent: 100, transferred, total: if total > 0 { total } else { transferred },
            status: "launching".into(), message: Some("下载完成，正在启动安装程序...".into()),
        });
        if launch {
            if let Err(e) = spawn_detached_installer(&dest_path) {
                return emit_err(&mut on_progress, transferred, total, format!("下载更新包失败：无法启动安装程序 ({e})"));
            }
        }
        FileResult { success: true, file_path: Some(dest_path.to_string_lossy().into()), message: "已启动新版安装程序，应用即将退出以完成更新。".into() }
    }
}

pub(crate) fn map_shell_execute_code(code: isize) -> std::io::Result<()> {
    if code > 32 {
        Ok(())
    } else if code == 5 {
        Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "用户取消了管理员授权或系统拒绝启动安装程序",
        ))
    } else {
        Err(std::io::Error::other(format!(
            "Win32 ShellExecuteW 启动安装程序失败 (code {code})"
        )))
    }
}

/// Launches the downloaded `.exe` via Win32 `ShellExecuteW("open", ...)` so Windows honors
/// `perMachine` / `requireAdministrator` UAC manifests instead of failing with `ERROR_ELEVATION_REQUIRED` (740 / `EACCES`).
#[cfg(windows)]
fn spawn_detached_installer(exe_path: &Path) -> std::io::Result<()> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let to_wide = |s: &OsStr| -> Vec<u16> { s.encode_wide().chain(Some(0)).collect() };
    let verb = to_wide(OsStr::new("open"));
    let file = to_wide(exe_path.as_os_str());
    let dir_wide = exe_path.parent().map(|p| to_wide(p.as_os_str()));
    let dir_ptr = dir_wide.as_ref().map_or(std::ptr::null(), |v| v.as_ptr());

    let code = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            std::ptr::null(),
            dir_ptr,
            SW_SHOWNORMAL,
        ) as isize
    };
    map_shell_execute_code(code)
}

#[cfg(not(windows))]
fn spawn_detached_installer(_exe_path: &Path) -> std::io::Result<()> {
    Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "当前仅支持在 Windows 平台自动启动 .exe 安装程序",
    ))
}
