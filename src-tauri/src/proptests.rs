//! Zero-external-dependency deterministic SplitMix64 property-based test suite
//! with counterexample shrinking + native Rust microbenchmarks for WuWa Tools (Tauri v2).

use crate::commands::is_allowed_external_url;
use crate::connectors::game_gacha::{
    decode_buffer_safe, extract_latest_gacha_url_from_log, normalize_banner_type,
    parse_gacha_record_url, GachaApiConnector, LocalGameConnector, UniversalIOConnector,
};
use crate::connectors::kuro_bbs::{
    apply_kuro_sync_to_profile, is_valid_captured_token, KuroBbsConnector, KuroSource,
};
use crate::connectors::list_connector_descriptors;
use crate::connectors::updater::{
    is_newer_version, map_shell_execute_code, sanitize_exe_filename, GitHubUpdateConnector,
};
use crate::http::HttpClients;
use crate::models::{
    EchoItem, EchoSubstat, ExportFormat, GachaRecord, ResonatorBuild, ServerRegion, UidProfile,
};
use crate::storage::{
    dpapi_decrypt, dpapi_encrypt, sanitize_id_strict, sanitize_uid_input, CredentialVault,
    ProfileStore,
};
use chrono::DateTime;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fmt::Debug;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

// ============================================================================
// Deterministic SplitMix64 PRNG + Counterexample Shrinking Harness
// ============================================================================

#[derive(Clone)]
struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        Self {
            state: if seed == 0 {
                0x9E37_79B9_7F4A_7C15
            } else {
                seed
            },
        }
    }

    fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn next_f64(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / ((1u64 << 53) as f64)
    }

    fn bool_p(&mut self, p: f64) -> bool {
        self.next_f64() < p
    }

    fn range_usize(&mut self, min: usize, max_inclusive: usize) -> usize {
        if min >= max_inclusive {
            return min;
        }
        let span = (max_inclusive - min) as u64 + 1;
        min + (self.next_u64() % span) as usize
    }

    fn range_u64(&mut self, min: u64, max_inclusive: u64) -> u64 {
        if min >= max_inclusive {
            return min;
        }
        let span = max_inclusive - min + 1;
        min + (self.next_u64() % span)
    }

    fn pick<'a, T>(&mut self, slice: &'a [T]) -> &'a T {
        let idx = (self.next_u64() as usize) % slice.len();
        &slice[idx]
    }

    fn gen_string(&mut self, alphabet: &[char], min_len: usize, max_len: usize) -> String {
        let len = self.range_usize(min_len, max_len);
        let mut s = String::with_capacity(len);
        for _ in 0..len {
            s.push(*self.pick(alphabet));
        }
        s
    }
}

fn for_all<T, G, P, S>(
    name: &str,
    trials: usize,
    seed: u64,
    mut gen: G,
    mut prop: P,
    shrink: S,
) where
    T: Clone + Debug,
    G: FnMut(&mut SplitMix64, usize) -> T,
    P: FnMut(&T, usize) -> Result<(), String>,
    S: Fn(&T) -> Vec<T>,
{
    let mut rng = SplitMix64::new(seed);
    for trial in 0..trials {
        let sample = gen(&mut rng, trial);
        if let Err(err) = prop(&sample, trial) {
            let mut minimal = sample;
            let mut min_err = err;
            for _ in 0..40 {
                let mut improved = false;
                for cand in shrink(&minimal) {
                    if let Err(e2) = prop(&cand, trial) {
                        minimal = cand;
                        min_err = e2;
                        improved = true;
                        break;
                    }
                }
                if !improved {
                    break;
                }
            }
            panic!(
                "[Property \"{name}\" FAILED on trial {trial}/{trials} (seed={seed})]\nMinimal counterexample: {minimal:?}\nReason: {min_err}"
            );
        }
    }
}

#[allow(clippy::ptr_arg)]
fn shrink_string(s: &String) -> Vec<String> {
    let chars: Vec<char> = s.chars().collect();
    if chars.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    out.push(String::new());
    if chars.len() > 1 {
        let half = chars.len() / 2;
        out.push(chars[..half].iter().collect());
        out.push(chars[half..].iter().collect());
        out.push(chars[1..].iter().collect());
        out.push(chars[..chars.len() - 1].iter().collect());
    }
    out
}

fn no_shrink<T>(_: &T) -> Vec<T> {
    Vec::new()
}

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn new(prefix: &str) -> Self {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "wuwa_rust_prop_{prefix}_{}_{}",
            std::process::id(),
            id
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("failed to create temp test dir");
        Self { path: dir }
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

// ============================================================================
// Minimal Local Async HTTP/1.1 Mock Server (Zero External Crates)
// ============================================================================

#[derive(Debug, Clone)]
struct MockHttpRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: String,
}

#[derive(Debug, Clone)]
struct MockHttpResponse {
    status: u16,
    content_type: String,
    extra_headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl MockHttpResponse {
    fn json(status: u16, val: &Value) -> Self {
        Self {
            status,
            content_type: "application/json; charset=utf-8".into(),
            extra_headers: Vec::new(),
            body: serde_json::to_vec(val).unwrap_or_default(),
        }
    }

    fn html(status: u16, html: &str) -> Self {
        Self {
            status,
            content_type: "text/html; charset=utf-8".into(),
            extra_headers: Vec::new(),
            body: html.as_bytes().to_vec(),
        }
    }
}

async fn spawn_mock_server<F>(handler: F) -> (String, tokio::task::JoinHandle<()>)
where
    F: Fn(MockHttpRequest) -> MockHttpResponse + Send + Sync + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind local mock server");
    let addr = listener.local_addr().unwrap();
    let base_url = format!("http://127.0.0.1:{}", addr.port());
    let handler = Arc::new(handler);

    let handle = tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let h = Arc::clone(&handler);
            tokio::spawn(async move {
                let mut buf = Vec::with_capacity(4096);
                let mut tmp = [0u8; 2048];
                let header_end = loop {
                    match stream.read(&mut tmp).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => {
                            buf.extend_from_slice(&tmp[..n]);
                            if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                                break pos;
                            }
                            if buf.len() > 256 * 1024 {
                                return;
                            }
                        }
                    }
                };
                let head_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
                let mut lines = head_str.lines();
                let req_line = lines.next().unwrap_or("");
                let mut parts = req_line.split_whitespace();
                let method = parts.next().unwrap_or("GET").to_string();
                let path = parts.next().unwrap_or("/").to_string();
                let mut headers = HashMap::new();
                let mut content_len = 0usize;
                for line in lines {
                    if let Some((k, v)) = line.split_once(':') {
                        let kl = k.trim().to_ascii_lowercase();
                        let vt = v.trim().to_string();
                        if kl == "content-length" {
                            content_len = vt.parse::<usize>().unwrap_or(0);
                        }
                        headers.insert(kl, vt);
                    }
                }
                let body_start = header_end + 4;
                while buf.len() < body_start + content_len {
                    match stream.read(&mut tmp).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => buf.extend_from_slice(&tmp[..n]),
                    }
                }
                let body_end = (body_start + content_len).min(buf.len());
                let body = String::from_utf8_lossy(&buf[body_start..body_end]).to_string();

                let resp = h(MockHttpRequest {
                    method,
                    path,
                    headers,
                    body,
                });
                let reason = match resp.status {
                    200 => "OK",
                    302 => "Found",
                    403 => "Forbidden",
                    404 => "Not Found",
                    429 => "Too Many Requests",
                    500 => "Internal Server Error",
                    _ => "Status",
                };
                let mut out = format!(
                    "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n",
                    resp.status,
                    reason,
                    resp.content_type,
                    resp.body.len()
                );
                for (k, v) in resp.extra_headers {
                    out.push_str(&format!("{k}: {v}\r\n"));
                }
                out.push_str("\r\n");
                let _ = stream.write_all(out.as_bytes()).await;
                let _ = stream.write_all(&resp.body).await;
                let _ = stream.shutdown().await;
            });
        }
    });
    (base_url, handle)
}

// ============================================================================
// Synthetic Generators
// ============================================================================

const BANNERS: &[&str] = &["1", "2", "3", "4", "5", "6", "7"];

fn gen_gacha_record(rng: &mut SplitMix64, idx: usize, fixed_time: Option<&str>) -> GachaRecord {
    let banner = *rng.pick(BANNERS);
    let q: u8 = *rng.pick(&[3, 3, 3, 4, 5]);
    let is_char = if q == 5 {
        banner == "1" || banner == "3"
    } else if q == 4 {
        rng.bool_p(0.5)
    } else {
        false
    };
    let names5c = ["卡提希娅", "今汐", "椿", "维里奈", "安可", "Verina", "Calcharo"];
    let names5w = ["不屈命定之冠", "裁春", "时和岁稔", "千古洑流"];
    let names4 = ["散华", "莫特斐", "奇幻变奏", "丹瑾"];
    let names3 = ["源能迅刀·测肆", "远行者长刃·洞察"];
    let name = match q {
        5 => {
            if is_char {
                *rng.pick(&names5c)
            } else {
                *rng.pick(&names5w)
            }
        }
        4 => *rng.pick(&names4),
        _ => *rng.pick(&names3),
    };
    let time = match fixed_time {
        Some(t) => t.to_string(),
        None => format!(
            "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
            rng.range_u64(2024, 2026),
            rng.range_u64(1, 12),
            rng.range_u64(1, 28),
            rng.range_u64(0, 23),
            rng.range_u64(0, 59),
            rng.range_u64(0, 59)
        ),
    };
    GachaRecord {
        id: format!("prop_{idx}_{}", rng.range_u64(1, 99_999)),
        card_pool_type: banner.to_string(),
        resource_id: rng.range_u64(1000, 99_999) as i64,
        quality_level: q,
        resource_type: if is_char { "角色" } else { "武器" }.to_string(),
        name: name.to_string(),
        count: 1,
        time,
    }
}

fn gen_echo(rng: &mut SplitMix64, id: String, equipped_by: Option<String>) -> EchoItem {
    let cost: u8 = *rng.pick(&[4, 3, 1]);
    EchoItem {
        id,
        name: format!("Echo_{}", rng.range_u64(1, 999)),
        cost,
        level: rng.range_u64(0, 25) as u32,
        sonata_set: (*rng.pick(&["愿戴荣光之旅", "浮星祛暗", "沉日劫明", "轻云出月"])).into(),
        main_stat_key: (*rng.pick(&["crit_rate", "crit_dmg", "atk_pct", "aero_dmg"])).into(),
        main_stat_value: 22.0,
        substats: vec![EchoSubstat {
            key: "crit_rate".into(),
            value: 8.7,
        }],
        equipped_by,
        slot_index: Some(rng.range_usize(0, 4)),
        locked: None,
        note: None,
    }
}

fn sig_of(r: &GachaRecord) -> String {
    format!(
        "{}|{}|{}|{}|{}",
        r.card_pool_type, r.time, r.name, r.quality_level, r.resource_type
    )
}

// ============================================================================
// Suite 1: ProfileStore Safety, Idempotency, Demo Purge & Merge Semilattice
// ============================================================================

#[test]
fn prop_1_profile_store_sandbox_isolation() {
    let tmp = TempDirGuard::new("store_sandbox");
    let store = ProfileStore::new(tmp.path().to_path_buf());
    let (mut safe, created) = store
        .ensure_profile("108001234", Some("SafeUser"), ServerRegion::Cn)
        .expect("ensure safe profile");
    assert!(created);
    let mut seed_rng = SplitMix64::new(1);
    safe.records.push(gen_gacha_record(&mut seed_rng, 1, None));
    store
        .save_profile(safe, true, Some("init"))
        .expect("save safe profile");

    let malicious: &[&str] = &[
        "",
        "   ",
        ".",
        "..",
        "../..",
        "../../etc/passwd",
        "..\\..\\profiles",
        "/",
        "\\",
        "///",
        "....",
        ".:*?<>|",
        "\0\n\t",
        "   ...///   ",
        "../108001234/../../",
        "CON",
        "PRN",
        "AUX",
        "NUL",
        "COM1",
        "LPT9",
        "con",
        "aux",
    ];
    let bad_chars: Vec<char> = " ./\\:*?\"<>|!@#$%^&*()~`\0".chars().collect();
    let profiles_root = tmp.path().join("profiles");

    for_all(
        "ProfileStore path-traversal & reserved-name sandbox isolation",
        300,
        1001,
        |rng, t| {
            if t < malicious.len() {
                malicious[t].to_string()
            } else {
                rng.gen_string(&bad_chars, 0, 20)
            }
        },
        |bad_uid, _| {
            if sanitize_id_strict(bad_uid).is_none() {
                if store.delete_profile(bad_uid) {
                    return Err(format!("delete_profile unexpectedly returned true for {bad_uid:?}"));
                }
                if store.get_profile(bad_uid).is_some() {
                    return Err(format!("get_profile unexpectedly returned Some for {bad_uid:?}"));
                }
            }
            if sanitize_uid_input(bad_uid).is_none() && store.ensure_profile(bad_uid, None, ServerRegion::Cn).is_ok() {
                return Err(format!("ensure_profile unexpectedly succeeded for {bad_uid:?}"));
            }
            let bad_snap = format!("../../{}/profile", if bad_uid.is_empty() { "108001234" } else { bad_uid });
            if store.restore_snapshot("108001234", &bad_snap).is_some() {
                return Err(format!("restore_snapshot escaped sandbox with {bad_snap:?}"));
            }
            if !profiles_root.exists() {
                return Err("profiles root was deleted".into());
            }
            let intact = store.get_profile("108001234");
            if intact.map(|p| p.records.len()) != Some(1) {
                return Err("safe profile was corrupted".into());
            }
            Ok(())
        },
        shrink_string,
    );
}

#[test]
fn prop_1b_profile_store_idempotent_create_and_demo_purge() {
    let tmp = TempDirGuard::new("store_idem");
    let store = ProfileStore::new(tmp.path().to_path_buf());
    let label_chars: Vec<char> = "abcXYZ测试漂泊者012".chars().collect();

    for_all(
        "ensure_profile non-destructive idempotency & zero isDemo leaks",
        200,
        1002,
        |rng, _| {
            (
                rng.range_u64(100_000_000, 999_999_999).to_string(),
                rng.range_usize(1, 5),
                rng.gen_string(&label_chars, 1, 8),
            )
        },
        |(uid, rec_count, new_label), trial| {
            let mut rng = SplitMix64::new(5000 + trial as u64);
            let recs: Vec<GachaRecord> = (0..*rec_count)
                .map(|i| gen_gacha_record(&mut rng, i, None))
                .collect();
            if trial % 15 == 0 {
                store.seed_demo_profile();
            }
            let (mut first, _) = store
                .ensure_profile(uid, None, ServerRegion::Cn)
                .map_err(|e| format!("first ensure failed: {e}"))?;
            first.records = recs;
            store
                .save_profile(first, false, None)
                .map_err(|e| format!("save failed: {e}"))?;

            let (second, created_again) = store
                .ensure_profile(uid, Some(new_label), ServerRegion::Global)
                .map_err(|e| format!("second ensure failed: {e}"))?;
            if created_again {
                return Err("ensure_profile reported created=true for existing UID".into());
            }
            if second.records.len() != *rec_count {
                return Err(format!(
                    "records overwritten: expected {}, got {}",
                    rec_count,
                    second.records.len()
                ));
            }
            if store.list_profiles().iter().any(|p| p.is_demo == Some(true)) {
                return Err("demo profile leaked after creating real UID".into());
            }
            Ok(())
        },
        no_shrink,
    );

    // Reloading a fresh ProfileStore MUST auto-purge any disk isDemo profiles
    store.seed_demo_profile();
    let reloaded = ProfileStore::new(tmp.path().to_path_buf());
    assert!(
        !reloaded
            .list_profiles()
            .iter()
            .any(|p| p.is_demo == Some(true) || p.uid == "999000001")
    );
}

#[test]
fn prop_1c_merge_records_semilattice_laws() {
    let tmp = TempDirGuard::new("store_merge");
    let store = ProfileStore::new(tmp.path().to_path_buf());

    for_all(
        "merge_records idempotency, commutativity & 10-pull same-second multiplicity",
        250,
        2001,
        |rng, t| {
            let dup_ts = "2025-06-01 12:00:00";
            let shared: Vec<GachaRecord> = (0..rng.range_usize(1, 6))
                .map(|i| {
                    gen_gacha_record(rng, i, if i == 0 { Some(dup_ts) } else { None })
                })
                .collect();
            let only_a: Vec<GachaRecord> = (0..rng.range_usize(0, 6))
                .map(|i| gen_gacha_record(rng, 100 + i, None))
                .collect();
            let only_b: Vec<GachaRecord> = (0..rng.range_usize(0, 6))
                .map(|i| gen_gacha_record(rng, 200 + i, None))
                .collect();
            let mut batch_a = shared.clone();
            batch_a.extend(only_a);
            // Also occasionally duplicate a record inside batch_a to verify same-second 10-pull multiplicity
            if rng.bool_p(0.35) && !shared.is_empty() {
                batch_a.push(shared[0].clone());
            }
            let mut batch_b = shared;
            batch_b.extend(only_b);
            (format!("ab_{t}"), format!("ba_{t}"), batch_a, batch_b)
        },
        |(uid_a, uid_b, batch_a, batch_b), _| {
            let m1 = store.merge_records(uid_a, batch_a, None, None, None)?;
            if m1.profile.uid != *uid_a {
                return Err("UID mismatch".into());
            }
            let m1b = store.merge_records(uid_a, batch_b, None, None, None)?;
            let idem = store.merge_records(uid_a, batch_a, None, None, None)?;
            if idem.added_count != 0 || idem.profile.records.len() != m1b.profile.records.len() {
                return Err(format!(
                    "merge_records violated idempotency: added={}",
                    idem.added_count
                ));
            }

            store.merge_records(uid_b, batch_b, None, None, None)?;
            let m2a = store.merge_records(uid_b, batch_a, None, None, None)?;

            let mut sigs_ab: Vec<String> = m1b.profile.records.iter().map(sig_of).collect();
            let mut sigs_ba: Vec<String> = m2a.profile.records.iter().map(sig_of).collect();
            sigs_ab.sort();
            sigs_ba.sort();
            if sigs_ab != sigs_ba {
                return Err("merge_records violated commutativity".into());
            }
            Ok(())
        },
        no_shrink,
    );
}

// ============================================================================
// Suite 2: Native Windows DPAPI & CredentialVault Roundtrip
// ============================================================================

/// RCE-13 regression: rapid same-millisecond snapshots (`snap_{ms}_{:06}`) must prune oldest 1..N
/// and strictly preserve the newest 12 in exact reverse-chronological order (even across `seq=9 -> 10`).
#[test]
fn prop_1d_snapshot_same_ms_pruning_order() {
    let tmp = TempDirGuard::new("snap_prune");
    let store = ProfileStore::new(tmp.path().to_path_buf());
    for_all(
        "RCE-13 same-ms snapshot pruning preserves newest 12",
        12,
        1013,
        |rng, t| (format!("10877{:04}", t), rng.range_usize(13, 24)),
        |(uid, total_snaps), _| {
            store.ensure_profile(uid, Some("SnapUser"), ServerRegion::Cn)?;
            let mut created_ids = Vec::with_capacity(*total_snaps);
            for i in 0..*total_snaps {
                let meta = store
                    .create_snapshot(uid, &format!("snap #{i}"))
                    .ok_or("create_snapshot returned None")?;
                // Verify zero-padded 6-digit sequence suffix
                let seq_part = meta.id.rsplit('_').next().unwrap_or("");
                if seq_part.len() < 6 || !seq_part.bytes().all(|b| b.is_ascii_digit()) {
                    return Err(format!("snapshot id not zero-padded: {}", meta.id));
                }
                created_ids.push(meta.id);
            }
            let listed = store.list_snapshots(uid);
            if listed.len() != 12 {
                return Err(format!("expected 12 rolling snapshots, got {}", listed.len()));
            }
            let expected_newest: Vec<String> = created_ids.into_iter().rev().take(12).collect();
            let got_ids: Vec<String> = listed.iter().map(|m| m.id.clone()).collect();
            if got_ids != expected_newest {
                return Err(format!(
                    "pruning order mismatch:\n  expected={expected_newest:?}\n  got={got_ids:?}"
                ));
            }
            Ok(())
        },
        no_shrink,
    );
}

#[test]
fn prop_2_dpapi_encrypt_decrypt_roundtrip() {
    let unicode_chars: Vec<char> =
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-+/=鸣潮库街区声骸✨🎉\n\t"
            .chars()
            .collect();

    // Explicit empty-slice check
    let enc_empty = dpapi_encrypt(b"").expect("dpapi_encrypt empty slice");
    let dec_empty = dpapi_decrypt(&enc_empty).expect("dpapi_decrypt empty slice");
    assert!(dec_empty.is_empty());

    for_all(
        "Windows DPAPI CryptProtectData/CryptUnprotectData roundtrip",
        250,
        2101,
        |rng, t| match t % 4 {
            0 => rng.gen_string(&unicode_chars, 1, 64),
            1 => rng.gen_string(&unicode_chars, 256, 2048),
            2 => format!("Bearer {}", rng.gen_string(&unicode_chars, 32, 128)),
            _ => rng.gen_string(&unicode_chars, 1, 16),
        },
        |token, _| {
            let pt = token.as_bytes();
            let ct = dpapi_encrypt(pt)?;
            #[cfg(windows)]
            if ct == pt {
                return Err("DPAPI ciphertext unexpectedly equals plaintext!".into());
            }
            let rt = dpapi_decrypt(&ct)?;
            if rt != pt {
                return Err("DPAPI roundtrip bytes mismatch".into());
            }
            Ok(())
        },
        shrink_string,
    );

    // CredentialVault integration: never plaintext on disk, never SOLIS devCode
    let tmp = TempDirGuard::new("vault_dpapi");
    let vault = CredentialVault::new(tmp.path().to_path_buf());
    let token = "eyJhbGciOiJIUzI1NiJ9.super_secret_kuro_token_987654321";
    vault
        .save_kuro_credentials(token, Some("SOLIS-LEGACY-123"), Some("108123456"))
        .expect("vault save");
    let raw_disk = fs::read(tmp.path().join("kuro_vault.dpapi")).expect("vault file exists");
    assert!(
        !String::from_utf8_lossy(&raw_disk).contains("super_secret_kuro_token"),
        "Plaintext token leaked to disk!"
    );
    let loaded = vault.get_kuro_credentials();
    assert_eq!(loaded.kuro_bbs_token.as_deref(), Some(token));
    assert_eq!(loaded.kuro_bbs_uid.as_deref(), Some("108123456"));
    let dc = loaded.kuro_bbs_dev_code.expect("devCode generated");
    assert_eq!(dc.len(), 40);
    assert!(!dc.to_ascii_uppercase().starts_with("SOLIS"));
    vault.clear_kuro_credentials();
    assert!(vault.get_kuro_credentials().kuro_bbs_token.is_none());
}

// ============================================================================
// Suite 3: UniversalIO (JSON/WWGF/UIGF v4/CSV) & GachaApiConnector
// ============================================================================

#[test]
fn prop_3_universal_io_roundtrip_and_multilingual_csv() {
    let io = UniversalIOConnector;
    let tricky_names = [
        "忌炎",
        "卡提希娅,限定",
        "武器\"特殊\"版",
        "Verina, 5★",
        "共鸣者·测试",
    ];
    let formats = [
        ExportFormat::Json,
        ExportFormat::Wwgf,
        ExportFormat::UigfV4,
        ExportFormat::Csv,
    ];

    for_all(
        "UniversalIO multi-format roundtrip with double BOM & RFC-4180 quotes",
        300,
        3001,
        |rng, _| {
            let count = rng.range_usize(1, 14);
            let records: Vec<GachaRecord> = (0..count)
                .map(|i| {
                    let mut r = gen_gacha_record(rng, i, None);
                    r.id = if rng.bool_p(0.35) {
                        format!("id,{i},\"q\"")
                    } else {
                        format!("rec_{i}_{}", rng.range_u64(1, 999))
                    };
                    r.name = (*rng.pick(&tricky_names)).to_string();
                    r
                })
                .collect();
            let fmt = *rng.pick(&formats);
            let add_extra_bom = rng.bool_p(0.5);
            (records, fmt, add_extra_bom)
        },
        |(records, fmt, add_extra_bom), _| {
            let profile = UidProfile {
                uid: "108888888".into(),
                label: "PropTest".into(),
                region: ServerRegion::Cn,
                is_demo: Some(false),
                created_at: "2026-01-01T00:00:00Z".into(),
                updated_at: "2026-01-01T00:00:00Z".into(),
                records: records.clone(),
                echo_inventory: Vec::new(),
                builds: HashMap::new(),
                planner_draft: None,
                kuro_widget: None,
                synced_resonators: None,
            };
            let (content, ext) = io.serialize_export(&profile, *fmt);
            let input = if *add_extra_bom {
                format!("\u{feff}{content}")
            } else {
                content
            };
            let parsed = io.parse_import_text(&input, Some(&format!("prop.{ext}")))?;
            if parsed.records.len() != records.len() {
                return Err(format!(
                    "len mismatch for {fmt:?}: expected {}, got {}",
                    records.len(),
                    parsed.records.len()
                ));
            }
            for (orig, got) in records.iter().zip(parsed.records.iter()) {
                if got.name != orig.name
                    || got.card_pool_type != orig.card_pool_type
                    || got.quality_level != orig.quality_level
                    || got.resource_type != orig.resource_type
                    || got.time != orig.time
                {
                    return Err(format!("field mismatch for {fmt:?}: orig={orig:?}, got={got:?}"));
                }
                if *fmt != ExportFormat::Wwgf && got.id != orig.id {
                    return Err(format!(
                        "id mismatch for {fmt:?}: orig={:?}, got={:?}",
                        orig.id, got.id
                    ));
                }
            }
            Ok(())
        },
        no_shrink,
    );

    // Multilingual resourceType + EN/CN banner normalization + O(1) HashSet explicit-ID dedup
    let char_types = ["角色", "Resonator", "Character", "resonator", "共鳴者", "共鸣者"];
    let weap_types = ["武器", "Weapon", "weapon", "Sword", ""];
    let banner_cases: &[(&str, &str)] = &[
        ("角色活动唤取", "1"),
        ("Featured Resonator Convene", "1"),
        ("武器活动唤取", "2"),
        ("Featured Weapon Convene", "2"),
        ("角色常驻唤取", "3"),
        ("Standard Resonator", "3"),
        ("武器常驻唤取", "4"),
        ("Standard Weapon", "4"),
        ("新手唤取", "5"),
        ("Novice Convene", "5"),
        ("新手自选唤取", "6"),
        ("Beginner's Choice Convene", "6"),
        ("感恩定向唤取", "7"),
        ("Giveback Custom Convene", "7"),
    ];

    for_all(
        "CSV multilingual resourceType, banner normalization & explicit-ID dedup",
        250,
        3002,
        |rng, _| {
            let is_char = rng.bool_p(0.5);
            let raw_type = if is_char {
                *rng.pick(&char_types)
            } else {
                *rng.pick(&weap_types)
            };
            let (raw_banner, expected_banner) = *rng.pick(banner_cases);
            (is_char, raw_type.to_string(), raw_banner.to_string(), expected_banner.to_string())
        },
        |(is_char, raw_type, raw_banner, expected_banner), _| {
            if normalize_banner_type(raw_banner) != *expected_banner {
                return Err(format!("banner mismatch for {raw_banner}"));
            }
            let csv = format!(
                "\u{feff}id,cardPoolType,name,resourceType,qualityLevel,count,time\n\
                 \"dup,id\",\"{raw_banner}\",\"今汐\",{raw_type},5,1,\"2025-06-01 12:00:00\"\n\
                 \"dup,id\",\"{raw_banner}\",\"今汐\",{raw_type},5,1,\"2025-06-01 12:00:00\""
            );
            let parsed = io.parse_import_text(&csv, Some("jp.csv"))?;
            if parsed.records.len() != 1 {
                return Err(format!("explicit ID dedup failed: got {} rows", parsed.records.len()));
            }
            let rec = &parsed.records[0];
            let expected_type = if *is_char { "角色" } else { "武器" };
            if rec.resource_type != expected_type || rec.card_pool_type != *expected_banner {
                return Err(format!("unexpected record: {rec:?}"));
            }
            Ok(())
        },
        no_shrink,
    );
}

#[tokio::test]
async fn prop_3b_gacha_api_7_banners_retry_and_classification() {
    let http = HttpClients::new();
    let mut rng = SplitMix64::new(3101);
    let char_types = ["角色", "Resonator", "Character", "共鳴者", "共鸣者"];
    let weap_types = ["武器", "Weapon", "Armament"];

    for trial in 0..16 {
        let is_global = rng.bool_p(0.5);
        let inject_500 = trial % 4 == 0;
        type MockBannerItem = (bool, String, i64, String, String);
        let per_banner: Vec<Vec<MockBannerItem>> = (0..7)
            .map(|_| {
                let n = rng.range_usize(0, 4);
                (0..n)
                    .map(|idx| {
                        let is_char = rng.bool_p(0.5);
                        let raw_type = if is_char {
                            *rng.pick(&char_types)
                        } else {
                            *rng.pick(&weap_types)
                        };
                        let q = *rng.pick(&[3i64, 4, 5, 99]);
                        (
                            is_char,
                            raw_type.to_string(),
                            q,
                            format!("Item_{idx}_{}", rng.range_u64(1, 999)),
                            format!("2025-06-{:02} 12:00:00", 20 - idx),
                        )
                    })
                    .collect()
            })
            .collect();

        let data_for_srv = Arc::new(per_banner.clone());
        let failed_once = Arc::new(AtomicU64::new(0));
        let (base_url, handle) = spawn_mock_server(move |req| {
            assert_eq!(req.method, "POST");
            let body: Value = serde_json::from_str(&req.body).unwrap_or(Value::Null);
            let pool = body["cardPoolType"].as_u64().unwrap_or(1) as usize;
            if inject_500 && pool == 1 && failed_once.fetch_add(1, Ordering::SeqCst) == 0 {
                return MockHttpResponse::json(500, &json!({ "code": 500 }));
            }
            let items = data_for_srv.get(pool.saturating_sub(1)).cloned().unwrap_or_default();
            let arr: Vec<Value> = items
                .iter()
                .enumerate()
                .map(|(i, (_, rt, q, name, time))| {
                    json!({
                        "cardPoolType": pool.to_string(),
                        "resourceId": 100 + i,
                        "qualityLevel": q,
                        "resourceType": rt,
                        "name": name,
                        "count": 1,
                        "time": time
                    })
                })
                .collect();
            MockHttpResponse::json(200, &json!({ "code": 0, "data": arr }))
        })
        .await;

        let url = if is_global {
            "https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?svr_id=10cd7254&player_id=701234567&lang=en&record_id=rec1&resources_id=res1"
        } else {
            "https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=101234567&lang=zh-Hans&record_id=rec1&resources_id=res1"
        };

        let mut progress_events = 0usize;
        let (uid, region, records) = GachaApiConnector
            .fetch_by_url_with_override(&http, url, Some(&base_url), 0, |_| {
                progress_events += 1;
            })
            .await
            .expect("gacha fetch must succeed");
        handle.abort();

        assert_eq!(progress_events, 8); // 7 banners + merging
        assert_eq!(region, if is_global { ServerRegion::Global } else { ServerRegion::Cn });
        assert_eq!(uid, if is_global { "701234567" } else { "101234567" });

        let mut offset = 0usize;
        for (b_idx, items) in per_banner.iter().enumerate() {
            for (is_char, _, _, name, _) in items.iter().rev() {
                let got = &records[offset];
                offset += 1;
                assert_eq!(got.card_pool_type, (b_idx + 1).to_string());
                assert_eq!(got.resource_type, if *is_char { "角色" } else { "武器" });
                assert!(matches!(got.quality_level, 3..=5));
                assert_eq!(got.name, *name);
            }
        }
        assert_eq!(offset, records.len());
    }
}

// ============================================================================
// Suite 4: KuroBbsConnector (Headers, Payload, 10901/WAF Fallbacks, Tokens)
// ============================================================================

#[test]
fn prop_4_kuro_headers_payload_idempotent_sync_and_tokens() {
    let hex_chars: Vec<char> = "0123456789abcdef".chars().collect();
    let sources = [KuroSource::Ios, KuroSource::Android, KuroSource::H5];

    // 4a. Header purity & realistic devCode
    for_all(
        "KuroBBS header isolation & never SOLIS devCode",
        300,
        4001,
        |rng, _| {
            let token = rng.gen_string(&hex_chars, 16, 40);
            let dev_choice = rng.range_usize(0, 5);
            let dev_code = match dev_choice {
                0 => None,
                1 => Some(String::new()),
                2 => Some("SOLIS-WIN".into()),
                3 => Some("solis-legacy-123".into()),
                4 => Some("Solis_Old".into()),
                _ => Some(rng.gen_string(&hex_chars, 32, 40)),
            };
            let bat = if rng.bool_p(0.5) {
                Some(rng.gen_string(&hex_chars, 10, 24))
            } else {
                None
            };
            let src = *rng.pick(&sources);
            (token, dev_code, bat, src)
        },
        |(token, dev_code, bat, src), _| {
            let hdrs = KuroBbsConnector.build_headers(
                token,
                dev_code.as_deref(),
                bat.as_deref(),
                *src,
            );
            let dc = hdrs
                .get("devcode")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("");
            let did = hdrs.get("did").and_then(|v| v.to_str().ok()).unwrap_or("");
            if dc.is_empty() || dc.to_ascii_uppercase().starts_with("SOLIS") || dc != did {
                return Err(format!("bad devCode/did: dc={dc:?}, did={did:?}"));
            }
            if hdrs.get("token").and_then(|v| v.to_str().ok()) != Some(token.as_str()) {
                return Err("token header mismatch".into());
            }
            if bat.is_some() != hdrs.contains_key("b-at") {
                return Err("b-at presence mismatch".into());
            }
            match src {
                KuroSource::Ios | KuroSource::Android => {
                    if hdrs.contains_key("origin") || hdrs.contains_key("referer") {
                        return Err(format!("mobile source {src:?} leaked Origin/Referer"));
                    }
                }
                KuroSource::H5 => {
                    if hdrs.get("origin").and_then(|v| v.to_str().ok())
                        != Some("https://www.kurobbs.com")
                        || hdrs.get("referer").and_then(|v| v.to_str().ok())
                            != Some("https://www.kurobbs.com/")
                    {
                        return Err("h5 missing Origin/Referer".into());
                    }
                }
            }
            Ok(())
        },
        no_shrink,
    );

    // 4b. Payload parsing: stringified data, null echo slots, punctuation matching, uncataloged preservation
    let known_pairs: &[(&str, &str)] = &[
        ("jinhsi", "今汐"),
        ("camellya", "椿"),
        ("carlotta", "珂莱塔"),
        ("shorekeeper", "守岸人"),
        ("changli", "长离"),
        ("zani", "赞妮"),
        ("phoebe", "菲比"),
        ("jiyan", "忌炎"),
        ("yinlin", "吟霖"),
        ("xiangliyao", "相里要"),
        ("verina", "维里奈"),
        ("sanhua", "散华"),
    ];
    let seps = [" ", "·", "・", "  ", ""];
    let alnum: Vec<char> = "XYZ0123456789".chars().collect();

    for_all(
        "KuroBBS payload parsing, null echo slots & uncataloged preservation",
        300,
        4002,
        |rng, _| {
            let (known_id, known_name) = *rng.pick(known_pairs);
            let sep = *rng.pick(&seps);
            let noisy_name: String = known_name
                .chars()
                .map(|c| c.to_string())
                .collect::<Vec<_>>()
                .join(sep);
            let unknown_name = format!("未知角色_{}", rng.gen_string(&alnum, 4, 8));
            let null_mask: Vec<bool> = (0..5).map(|_| rng.bool_p(0.45)).collect();
            let mode = rng.range_usize(0, 2); // 0=obj, 1=rootStr, 2=dataStr
            (
                known_id.to_string(),
                noisy_name,
                unknown_name,
                null_mask,
                mode,
            )
        },
        |(known_id, noisy_name, unknown_name, null_mask, mode), _| {
            let equip_list: Vec<Value> = null_mask
                .iter()
                .enumerate()
                .map(|(idx, &is_null)| {
                    if is_null {
                        Value::Null
                    } else {
                        json!({
                            "phantomProp": { "name": format!("Echo_{idx}"), "cost": if idx == 0 { 4 } else { 3 } },
                            "level": 25,
                            "fetterDetail": { "name": "浮星祛暗" },
                            "mainProps": [{ "attributeName": "暴击", "attributeValue": "22%" }],
                            "subProps": [
                                { "attributeName": "暴击", "attributeValue": "8.7%" },
                                { "attributeName": "攻击", "attributeValue": "9.4%" },
                                { "attributeName": "攻击", "attributeValue": "50" }
                            ]
                        })
                    }
                })
                .collect();
            let raw = json!({
                "roleList": [
                    { "roleName": unknown_name, "level": 80, "echoes": [] },
                    {
                        "role": { "roleName": noisy_name, "level": 90, "chainUnlockNum": 3 },
                        "phantomData": { "equipPhantomList": equip_list }
                    }
                ]
            });
            let payload = match mode {
                1 => Value::String(raw.to_string()),
                2 => json!({ "data": raw.to_string() }),
                _ => raw,
            };
            let parsed = KuroBbsConnector.parse_kuro_payload(&payload);
            if !parsed.success {
                return Err(format!("parse failed: {}", parsed.message));
            }
            if parsed.imported_builds.contains_key("cartethyia") {
                return Err("uncataloged resonator polluted cartethyia!".into());
            }
            let Some(build) = parsed.imported_builds.get(known_id) else {
                return Err(format!("known resonator {known_id} ({noisy_name}) failed to match"));
            };
            let non_null = null_mask.iter().filter(|&&b| !b).count();
            if parsed.imported_echoes.len() != non_null {
                return Err("echo count mismatch".into());
            }
            for (slot, &is_null) in null_mask.iter().enumerate() {
                let got = build.equipped_echo_ids.get(slot).and_then(|x| x.as_deref());
                if is_null && got.is_some() {
                    return Err(format!("slot {slot} should be None"));
                }
                if !is_null && !got.map(|s| s.starts_with(&format!("kuro_{known_id}_"))).unwrap_or(false) {
                    return Err(format!("slot {slot} missing kuro_ prefix: {got:?}"));
                }
            }
            // Verify % vs flat attack disambiguation
            for echo in &parsed.imported_echoes {
                let keys: Vec<&str> = echo.substats.iter().map(|s| s.key.as_str()).collect();
                if keys != vec!["crit_rate", "atk_pct", "atk_flat"] {
                    return Err(format!("substat disambiguation wrong: {keys:?}"));
                }
            }
            let has_unknown = parsed
                .synced_resonators
                .as_ref()
                .map(|v| {
                    v.iter()
                        .any(|r| r.name == *unknown_name && r.id.starts_with("kuro_unknown_"))
                })
                .unwrap_or(false);
            if !has_unknown {
                return Err("uncataloged resonator lost from synced_resonators".into());
            }
            Ok(())
        },
        no_shrink,
    );

    // 4c. Extreme refreshTimeStamp clamping
    let extreme_ts: &[Value] = &[
        json!(0),
        json!(-100),
        json!(1_800_000_000i64),
        json!(1_800_000_000_000i64),
        json!(9e16f64),
        json!(1e30f64),
        json!("NaN"),
        json!("Infinity"),
        json!("8640000000000001"),
        Value::Null,
    ];
    for_all(
        "KuroBBS widget extreme timestamp safety",
        250,
        4003,
        |rng, _| {
            (
                rng.range_u64(100_000_000, 199_999_999).to_string(),
                rng.range_u64(0, 240) as u32,
                rng.pick(extreme_ts).clone(),
            )
        },
        |(uid, energy, ts), _| {
            let payload = json!({
                "data": json!({
                    "roleId": uid,
                    "level": 80,
                    "energyData": { "cur": energy, "total": 240, "refreshTimeStamp": ts }
                }).to_string()
            });
            let w = KuroBbsConnector.parse_widget_payload(&payload, uid, "kuro-json")?;
            let refresh = w
                .waveplates_refresh_at
                .as_deref()
                .ok_or("missing waveplatesRefreshAt")?;
            DateTime::parse_from_rfc3339(refresh)
                .map_err(|e| format!("invalid RFC3339 timestamp {refresh:?}: {e}"))?;
            Ok(())
        },
        no_shrink,
    );

    // 4d. Idempotent kuro_* echo replacement
    for_all(
        "apply_kuro_sync_to_profile idempotent kuro_* replacement",
        250,
        4004,
        |rng, _| (rng.range_usize(0, 6), rng.range_usize(1, 5), rng.range_usize(0, 3)),
        |(manual_n, kuro_n, other_kuro_n), trial| {
            let mut rng = SplitMix64::new(9000 + trial as u64);
            let mut inv = Vec::new();
            for i in 0..*manual_n {
                inv.push(gen_echo(&mut rng, format!("manual_{i}"), Some("jinhsi".into())));
            }
            for i in 0..*other_kuro_n {
                inv.push(gen_echo(
                    &mut rng,
                    format!("kuro_changli_old_{i}"),
                    Some("changli".into()),
                ));
            }
            let profile = UidProfile {
                uid: "108000001".into(),
                label: "Test".into(),
                region: ServerRegion::Cn,
                is_demo: Some(false),
                created_at: "2026-01-01T00:00:00Z".into(),
                updated_at: "2026-01-01T00:00:00Z".into(),
                records: Vec::new(),
                echo_inventory: inv,
                builds: HashMap::new(),
                planner_draft: None,
                kuro_widget: None,
                synced_resonators: None,
            };
            let make_sync = |batch_idx: usize, rng: &mut SplitMix64| {
                let echoes: Vec<EchoItem> = (0..*kuro_n)
                    .map(|i| {
                        gen_echo(
                            rng,
                            format!("kuro_jinhsi_{batch_idx}_{i}"),
                            Some("jinhsi".into()),
                        )
                    })
                    .collect();
                let mut builds = HashMap::new();
                builds.insert(
                    "jinhsi".into(),
                    ResonatorBuild {
                        resonator_id: "jinhsi".into(),
                        level: 90,
                        resonance_chain: 0,
                        weapon_name: "时和岁稔".into(),
                        weapon_level: 90,
                        weapon_rank: 1,
                        weapon_crit_rate_bonus: None,
                        weapon_crit_dmg_bonus: None,
                        weapon_er_bonus: None,
                        set_crit_rate_bonus: None,
                        custom_weights: None,
                        equipped_echo_ids: vec![None; 5],
                    },
                );
                crate::models::KuroSyncResult {
                    success: true,
                    message: "ok".into(),
                    uid: Some("108000001".into()),
                    role_name: None,
                    imported_echoes: echoes,
                    imported_builds: builds,
                    synced_resonators: None,
                    raw_role_count: Some(1),
                }
            };
            let after1 = apply_kuro_sync_to_profile(&profile, &make_sync(1, &mut rng));
            let after2 = apply_kuro_sync_to_profile(&after1, &make_sync(2, &mut rng));
            let expected_total = *manual_n + *other_kuro_n + *kuro_n;
            if after1.echo_inventory.len() != expected_total
                || after2.echo_inventory.len() != expected_total
            {
                return Err(format!(
                    "expected {expected_total}, got after1={}, after2={}",
                    after1.echo_inventory.len(),
                    after2.echo_inventory.len()
                ));
            }
            if after2
                .echo_inventory
                .iter()
                .filter(|e| e.id.starts_with("manual_"))
                .count()
                != *manual_n
            {
                return Err("manual echoes were lost".into());
            }
            if after2
                .echo_inventory
                .iter()
                .filter(|e| e.id.starts_with("kuro_changli_"))
                .count()
                != *other_kuro_n
            {
                return Err("unsynced resonator kuro echoes were lost".into());
            }
            Ok(())
        },
        no_shrink,
    );

    // 4e. Captured token validator
    let tok_chars: Vec<char> = "abcdefghijklmnopqrstuvwxyz0123456789._-".chars().collect();
    let short_chars: Vec<char> = "abc123".chars().collect();
    let sentinels = [
        "",
        "   ",
        "null",
        "undefined",
        "NULL",
        "请先登录库街",
        "Bearer null 0000000000",
        "bearer undefined token_long_enough",
        "  BEARER NULL 1234567890  ",
    ];
    for_all(
        "is_valid_captured_token sentinel & length checks",
        300,
        4005,
        |rng, t| {
            if t < sentinels.len() {
                sentinels[t].to_string()
            } else {
                match rng.range_usize(0, 2) {
                    0 => rng.gen_string(&short_chars, 0, 15),
                    1 => format!("   {}   ", rng.gen_string(&short_chars, 1, 10)),
                    _ => rng.gen_string(&tok_chars, 16, 48),
                }
            }
        },
        |raw, _| {
            let ok = is_valid_captured_token(raw);
            let t = raw.trim();
            let l = t.to_ascii_lowercase();
            let should_reject = t.chars().count() < 16
                || l == "null"
                || l == "undefined"
                || l.starts_with("bearer null")
                || l.starts_with("bearer undefined");
            if ok == should_reject {
                return Err(format!("token {raw:?}: expected valid={}, got {ok}", !should_reject));
            }
            Ok(())
        },
        shrink_string,
    );
}

#[tokio::test]
async fn prop_4b_kuro_live_10901_and_waf_html_fallbacks() {
    let tmp = TempDirGuard::new("kuro_fallback");
    let vault = CredentialVault::new(tmp.path().to_path_buf());
    vault
        .save_kuro_credentials("valid-kuro-jwt-token-1234567890", None, None)
        .expect("save cred");
    let http = HttpClients::new();
    let mut rng = SplitMix64::new(4101);

    for trial in 0..24 {
        let uid = rng.range_u64(100_000_000, 199_999_999).to_string();
        let energy = rng.range_u64(0, 240) as u32;
        let level = rng.range_u64(1, 80) as u32;
        let mode = trial % 3; // 0=10901->baseData, 1=WAF_on_ios->android_ok, 2=WAF_all_widget->baseData
        let raw_ts: Value = match trial % 5 {
            0 => json!(0),
            1 => json!(-100),
            2 => json!(1_800_000_000i64),
            3 => json!(9e16f64),
            _ => json!("NaN"),
        };

        let uid_c = uid.clone();
        let ts_c = raw_ts.clone();
        let widget_hits = Arc::new(AtomicU64::new(0));
        let leaked_mobile_origin = Arc::new(AtomicU64::new(0));
        let leaked_c = Arc::clone(&leaked_mobile_origin);

        let (base_url, handle) = spawn_mock_server(move |req| {
            assert_eq!(req.method, "POST");
            let src = req.headers.get("source").map(String::as_str).unwrap_or("");
            if (src == "ios" || src == "android")
                && (req.headers.contains_key("origin") || req.headers.contains_key("referer"))
            {
                leaked_c.fetch_add(1, Ordering::SeqCst);
            }
            if req.path.contains("/user/role/findRoleList") {
                return MockHttpResponse::json(
                    200,
                    &json!({
                        "code": 200,
                        "data": [{ "gameId": 3, "roleId": uid_c, "serverId": "76402e5b20be2c39f095a152090afddc", "roleName": "漂泊者测试" }]
                    }),
                );
            }
            if req.path.contains("/gamer/widget/game3/getData") {
                let hit = widget_hits.fetch_add(1, Ordering::SeqCst);
                if mode == 0 {
                    return MockHttpResponse::json(200, &json!({ "code": 10901, "msg": "禁止访问" }));
                }
                if mode == 1 {
                    if hit == 0 {
                        return MockHttpResponse::html(200, "<html><body>WAF Block</body></html>");
                    }
                    return MockHttpResponse::json(
                        200,
                        &json!({
                            "code": 200,
                            "data": json!({
                                "roleId": uid_c,
                                "level": level,
                                "energyData": { "cur": energy, "total": 240, "refreshTimeStamp": ts_c }
                            }).to_string()
                        }),
                    );
                }
                return MockHttpResponse::html(200, "<html>WAF Block All</html>");
            }
            if req.path.contains("/aki/roleBox/requestToken") {
                return MockHttpResponse::json(
                    200,
                    &json!({ "code": 200, "data": { "accessToken": "bat-secret-ok" } }),
                );
            }
            if req.path.contains("/aki/roleBox/akiBox/baseData") {
                return MockHttpResponse::json(
                    200,
                    &json!({
                        "code": 200,
                        "data": json!({
                            "roleId": uid_c,
                            "name": "漂泊者测试",
                            "level": level,
                            "energy": energy,
                            "maxEnergy": 240,
                            "energyRefreshTimeStamp": ts_c
                        }).to_string()
                    }),
                );
            }
            MockHttpResponse::json(404, &json!({}))
        })
        .await;

        let res = KuroBbsConnector
            .fetch_widget_summary_with_base(&http, &vault, None, &base_url)
            .await;
        handle.abort();

        assert_eq!(leaked_mobile_origin.load(Ordering::SeqCst), 0);
        assert!(res.success, "trial {trial} mode {mode} failed: {}", res.message);
        assert_eq!(res.uid.as_deref(), Some(uid.as_str()));
        let w = res.widget.expect("widget present");
        assert_eq!(w.waveplates_current, energy);
        assert_eq!(w.union_level, level);
        assert!(DateTime::parse_from_rfc3339(w.waveplates_refresh_at.as_deref().unwrap()).is_ok());
    }
}

#[tokio::test]
async fn prop_4c_kuro_rolebox_userid_origin_and_diagnostics() {
    // 1. Verify endpoint-aware H5 Origin/Referer & app version 2.5.0
    let h5_rolebox = KuroBbsConnector.build_headers_for_endpoint(
        "tok_1234567890abcdef",
        None,
        Some("bat_val"),
        KuroSource::H5,
        "/aki/roleBox/akiBox/baseData",
    );
    assert_eq!(
        h5_rolebox.get("origin").and_then(|v| v.to_str().ok()),
        Some("https://web-static.kurobbs.com")
    );
    assert_eq!(
        h5_rolebox.get("referer").and_then(|v| v.to_str().ok()),
        Some("https://web-static.kurobbs.com/")
    );
    let h5_user = KuroBbsConnector.build_headers_for_endpoint(
        "tok_1234567890abcdef",
        None,
        None,
        KuroSource::H5,
        "/user/role/findRoleList",
    );
    assert_eq!(
        h5_user.get("origin").and_then(|v| v.to_str().ok()),
        Some("https://www.kurobbs.com")
    );
    let ios_hdrs = KuroBbsConnector.build_headers_for_endpoint(
        "tok_1234567890abcdef",
        None,
        None,
        KuroSource::Ios,
        "/aki/roleBox/akiBox/baseData",
    );
    assert_eq!(ios_hdrs.get("version").and_then(|v| v.to_str().ok()), Some("3.5.0"));
    assert!(!ios_hdrs.contains_key("origin") && !ios_hdrs.contains_key("referer"));

    let http = HttpClients::new();
    let tmp = TempDirGuard::new("kuro_rolebox_diag");
    let vault = CredentialVault::new(tmp.path().to_path_buf());
    vault
        .save_kuro_credentials("valid-kuro-jwt-token-1234567890", None, None)
        .expect("save cred");

    // 2. Verify userId from findRoleList is forwarded to requestToken, baseData, refreshData, roleData, getRoleDetail
    //    AND all /aki/roleBox/* H5 calls send Origin: https://web-static.kurobbs.com
    let seen_endpoints = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let seen_c = Arc::clone(&seen_endpoints);
    let (base_url, handle) = spawn_mock_server(move |req| {
        let params: HashMap<String, String> = url::form_urlencoded::parse(req.body.as_bytes())
            .into_owned()
            .collect();
        if req.path.starts_with("/aki/roleBox/") {
            assert_eq!(
                params.get("userId").map(String::as_str),
                Some("98765432"),
                "missing userId on {}",
                req.path
            );
            if req.headers.get("source").map(String::as_str) == Some("h5") {
                assert_eq!(
                    req.headers.get("origin").map(String::as_str),
                    Some("https://web-static.kurobbs.com"),
                    "wrong H5 origin on {}",
                    req.path
                );
            }
            seen_c.lock().unwrap().push(req.path.clone());
        }
        if req.path.contains("/user/role/findRoleList") {
            return MockHttpResponse::json(
                200,
                &json!({
                    "code": 200,
                    "data": [{ "gameId": 3, "roleId": "108880001", "userId": "98765432", "serverId": "76402e5b20be2c39f095a152090afddc", "roleName": "漂泊者" }]
                }),
            );
        }
        if req.path.contains("/gamer/widget/game3/getData") {
            return MockHttpResponse::json(200, &json!({ "code": 10901, "msg": "禁止访问" }));
        }
        if req.path.contains("/aki/roleBox/requestToken") {
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": { "accessToken": "bat-ok-999" } }));
        }
        if req.path.contains("/aki/roleBox/akiBox/baseData") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "roleId": "108880001", "level": 75, "energy": 180, "maxEnergy": 240 } }),
            );
        }
        if req.path.contains("/aki/roleBox/akiBox/refreshData") {
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": true }));
        }
        if req.path.contains("/aki/roleBox/akiBox/roleData") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "roleList": [{ "roleId": 1304, "roleName": "今汐", "level": 90 }] } }),
            );
        }
        if req.path.contains("/aki/roleBox/akiBox/getRoleDetail") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "role": { "roleName": "今汐", "level": 90, "chainUnlockNum": 2 }, "phantomData": { "equipPhantomList": [] } } }),
            );
        }
        MockHttpResponse::json(404, &json!({}))
    })
    .await;

    let w_res = KuroBbsConnector
        .fetch_widget_summary_with_base(&http, &vault, None, &base_url)
        .await;
    assert!(w_res.success, "widget fallback failed: {}", w_res.message);

    let s_res = KuroBbsConnector
        .sync_resonators_with_base(&http, &vault, None, &base_url)
        .await;
    handle.abort();
    assert!(s_res.success, "sync_resonators failed: {}", s_res.message);

    let seen = seen_endpoints.lock().unwrap().clone();
    for required in [
        "/aki/roleBox/requestToken",
        "/aki/roleBox/akiBox/baseData",
        "/aki/roleBox/akiBox/refreshData",
        "/aki/roleBox/akiBox/roleData",
        "/aki/roleBox/akiBox/getRoleDetail",
    ] {
        assert!(seen.iter().any(|p| p == required), "never saw {required} in {seen:?}");
    }

    // 3. Verify diagnostic surfacing when BOTH widget (10901) AND fallback (requestToken + baseData) fail
    let (fail_url, fail_handle) = spawn_mock_server(|req| {
        if req.path.contains("/user/role/findRoleList") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": [{ "gameId": 3, "roleId": "108880001", "serverId": "76402e5b20be2c39f095a152090afddc" }] }),
            );
        }
        if req.path.contains("/user/mineV2") {
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": { "mine": { "userId": "55667788" } } }));
        }
        if req.path.contains("/gamer/widget/game3/getData") {
            return MockHttpResponse::json(200, &json!({ "code": 10901, "msg": "禁止访问" }));
        }
        if req.path.contains("/aki/roleBox/requestToken") {
            let params: HashMap<String, String> = url::form_urlencoded::parse(req.body.as_bytes()).into_owned().collect();
            assert_eq!(params.get("userId").map(String::as_str), Some("55667788"));
            return MockHttpResponse::json(200, &json!({ "code": 10901, "msg": "设备校验失败" }));
        }
        if req.path.contains("/aki/roleBox/akiBox/baseData") {
            return MockHttpResponse::json(200, &json!({ "code": 220, "msg": "登录已过期" }));
        }
        MockHttpResponse::json(404, &json!({}))
    })
    .await;

    let fail_res = KuroBbsConnector
        .fetch_widget_summary_with_base(&http, &vault, None, &fail_url)
        .await;
    fail_handle.abort();
    assert!(!fail_res.success);
    assert!(fail_res.message.contains("widget:10901"), "missing widget diag: {}", fail_res.message);
    assert!(fail_res.message.contains("requestToken:10901"), "missing requestToken diag: {}", fail_res.message);
    assert!(fail_res.message.contains("baseData:220"), "missing baseData diag: {}", fail_res.message);
    assert!(fail_res.message.contains("网页一键登录"), "missing actionable 10901 hint: {}", fail_res.message);

    // 4. Verify H5 Calculator fallback when RoleBox returns 10901 (real-world www.kurobbs.com H5 web login flow!)
    //    AND verify findRoleList.gameLevel backfills union_level when widget/getData omits `level`.
    let (calc_url, calc_handle) = spawn_mock_server(|req| {
        if req.path.contains("/user/role/findRoleList") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": [{ "gameId": 3, "roleId": "108880001", "userId": "55667788", "gameLevel": 80, "serverId": "76402e5b20be2c39f095a152090afddc", "roleName": "漂泊者" }] }),
            );
        }
        if req.path.contains("/gamer/widget/game3/getData") {
            assert_eq!(req.headers.get("source").map(String::as_str), Some("h5"));
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "roleId": "108880001", "energyData": { "cur": 200, "total": 240 } } }),
            );
        }
        if req.path.contains("/aki/roleBox/") {
            return MockHttpResponse::json(200, &json!({ "code": 10901, "msg": "禁止访问" }));
        }
        if req.path.contains("/aki/calculator/refreshData") {
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": true }));
        }
        if req.path.contains("/aki/calculator/ownedRole/roleInfo") {
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "roleInfoList": [{ "roleId": 1304, "level": 90 }, { "roleId": 1409, "level": 80 }] } }),
            );
        }
        if req.path.contains("/aki/calculator/roleCultivateStatus") {
            return MockHttpResponse::json(
                200,
                &json!({
                    "code": 200,
                    "data": [
                        { "roleId": 1304, "roleName": "今汐", "roleLevel": 90, "equipWeapon": { "weaponName": "时和岁稔", "weaponLevel": 90, "resonLevel": 1 } },
                        { "roleId": 1409, "roleName": "卡提希娅", "roleLevel": 80, "equipWeapon": { "weaponName": "不屈命定之冠", "weaponLevel": 80, "resonLevel": 1 } }
                    ]
                }),
            );
        }
        MockHttpResponse::json(404, &json!({}))
    })
    .await;
    let h5_widget = KuroBbsConnector
        .fetch_widget_summary_with_base(&http, &vault, None, &calc_url)
        .await;
    assert!(h5_widget.success, "H5 widget failed: {}", h5_widget.message);
    assert_eq!(h5_widget.widget.as_ref().map(|w| w.union_level), Some(80));
    let calc_res = KuroBbsConnector
        .sync_resonators_with_base(&http, &vault, None, &calc_url)
        .await;
    calc_handle.abort();
    assert!(calc_res.success, "H5 calculator fallback failed: {}", calc_res.message);
    assert_eq!(calc_res.imported_builds.len(), 2);
    assert_eq!(calc_res.imported_builds["jinhsi"].weapon_name, "时和岁稔");
    assert_eq!(calc_res.imported_builds["cartethyia"].level, 80);

    // Echo-less H5 Calculator sync must preserve pre-existing echoes & equipped slots on the build
    let mut rng_preserve = SplitMix64::new(4099);
    let existing_echo = gen_echo(&mut rng_preserve, "kuro_jinhsi_prev_1".into(), Some("jinhsi".into()));
    let mut existing_builds = HashMap::new();
    existing_builds.insert(
        "jinhsi".into(),
        ResonatorBuild {
            resonator_id: "jinhsi".into(),
            level: 80,
            resonance_chain: 2,
            weapon_name: "旧武器".into(),
            weapon_level: 80,
            weapon_rank: 1,
            weapon_crit_rate_bonus: Some(24.3),
            weapon_crit_dmg_bonus: None,
            weapon_er_bonus: None,
            set_crit_rate_bonus: None,
            custom_weights: None,
            equipped_echo_ids: vec![Some("kuro_jinhsi_prev_1".into()), None, None, None, None],
        },
    );
    let existing_profile = UidProfile {
        uid: "108880001".into(),
        label: "Test".into(),
        region: ServerRegion::Cn,
        is_demo: Some(false),
        created_at: "2026-01-01T00:00:00Z".into(),
        updated_at: "2026-01-01T00:00:00Z".into(),
        records: Vec::new(),
        echo_inventory: vec![existing_echo],
        builds: existing_builds,
        planner_draft: None,
        kuro_widget: None,
        synced_resonators: None,
    };
    let merged = apply_kuro_sync_to_profile(&existing_profile, &calc_res);
    assert_eq!(merged.echo_inventory.len(), 1, "echo-less sync wiped existing echoes!");
    assert_eq!(merged.builds["jinhsi"].level, 90);
    assert_eq!(merged.builds["jinhsi"].weapon_name, "时和岁稔");
    assert_eq!(merged.builds["jinhsi"].equipped_echo_ids[0].as_deref(), Some("kuro_jinhsi_prev_1"));
    assert_eq!(merged.builds["jinhsi"].weapon_crit_rate_bonus, Some(24.3));
    assert_eq!(
        crate::connectors::kuro_bbs::sanitize_kuro_token("  \"Bearer abcdef1234567890\"  "),
        "abcdef1234567890"
    );
}

// ============================================================================
// Suite 5: SemVer 2.0.0 Strict Weak Ordering & Updater Security + Fallback
// ============================================================================

#[test]
fn prop_5_semver_ordering_and_updater_security() {
    let gen_semver = |rng: &mut SplitMix64| -> String {
        let prefix = if rng.bool_p(0.3) { "v" } else { "" };
        let core = format!(
            "{}.{}.{}",
            rng.range_u64(0, 3),
            rng.range_u64(0, 9),
            rng.range_u64(0, 9)
        );
        let pre = if rng.bool_p(0.55) {
            format!(
                "-{}.{}",
                *rng.pick(&["alpha", "beta", "rc", "1", "01", "2", "10"]),
                rng.range_u64(0, 12)
            )
        } else {
            String::new()
        };
        let build = if rng.bool_p(0.25) {
            format!("+build-{}", rng.range_u64(1, 99))
        } else {
            String::new()
        };
        format!("{prefix}{core}{pre}{build}")
    };

    for_all(
        "SemVer 2.0.0 strict weak ordering (irreflexive, asymmetric, transitive, equivalence-transitive)",
        500,
        5001,
        |rng, _| (gen_semver(rng), gen_semver(rng), gen_semver(rng)),
        |(a, b, c), _| {
            if is_newer_version(a, a) {
                return Err(format!("irreflexivity violated for {a}"));
            }
            let ab = is_newer_version(a, b);
            let ba = is_newer_version(b, a);
            if ab && ba {
                return Err(format!("asymmetry violated for {a} vs {b}"));
            }
            let bc = is_newer_version(b, c);
            let cb = is_newer_version(c, b);
            if ab && bc && !is_newer_version(a, c) {
                return Err(format!("transitivity violated: {a} > {b} > {c}"));
            }
            // Transitivity of incomparability: (a ~ b && b ~ c) => (a ~ c)
            let eq_ab = !ab && !ba;
            let eq_bc = !bc && !cb;
            if eq_ab && eq_bc && (is_newer_version(a, c) || is_newer_version(c, a)) {
                return Err(format!("incomparability transitivity violated: {a} ~ {b} ~ {c}"));
            }
            Ok(())
        },
        no_shrink,
    );

    // Explicit SemVer 2.0.0 regression cases (incl. leading-zero numeric equivalence CE)
    assert!(is_newer_version("1.0.0-1.2", "1.0.0-01.1"));
    assert!(is_newer_version("1.0.0-01.1", "1.0.0-1.0"));
    assert!(is_newer_version("1.0.0-beta.10", "1.0.0-beta.2"));
    assert!(is_newer_version("0.9.0-rc.1", "0.9.0-beta.9"));
    assert!(is_newer_version("1.0.0", "1.0.0-beta.1"));
    assert!(!is_newer_version("1.0.0", "1.0.0+build-1"));
    assert!(!is_newer_version("1.0.0+build-1", "1.0.0"));
    assert!(is_newer_version("1.0.0-alpha", "1.0.0-1"));

    // Filename sanitization + Reserved Win32 names + empty stem
    assert!(sanitize_exe_filename(".exe").is_none());
    assert!(sanitize_exe_filename(" .exe").is_none());
    assert!(sanitize_exe_filename("CON.exe").is_none());
    assert!(sanitize_exe_filename("NUL.exe").is_none());
    assert!(sanitize_exe_filename("../../evil.bat").is_none());
    assert_eq!(
        sanitize_exe_filename("../../dir/WuWa_1.0.0_x64-setup.exe").as_deref(),
        Some("WuWa_1.0.0_x64-setup.exe")
    );

    // Numeric native JSON uid regression check
    let native_num_uid = UniversalIOConnector
        .parse_import_text(r#"{"uid":108429301,"region":"cn","records":[{"id":"r1","cardPoolType":"1","resourceId":1,"qualityLevel":5,"resourceType":"角色","name":"今汐","count":1,"time":"2026-01-01 12:00:00"}]}"#, Some("native.json"))
        .expect("numeric native json uid");
    assert_eq!(native_num_uid.uid.as_deref(), Some("108429301"));

    // RCE-15: Win32 ShellExecuteW return code classification (>32 Ok, 5 UAC denied, <=32 Err)
    assert!(map_shell_execute_code(33).is_ok());
    assert!(map_shell_execute_code(42).is_ok());
    let denied = map_shell_execute_code(5).unwrap_err();
    assert_eq!(denied.kind(), std::io::ErrorKind::PermissionDenied);
    assert!(denied.to_string().contains("用户取消了管理员授权"));
    for err_code in [0, 2, 3, 8, 31, 32] {
        assert!(map_shell_execute_code(err_code).is_err());
    }

    // External URL whitelist check
    assert!(is_allowed_external_url("https://github.com/cyc20050130/WuWaTools"));
    assert!(is_allowed_external_url("http://example.com"));
    assert!(!is_allowed_external_url("file:///C:/Windows/System32/cmd.exe"));
    assert!(!is_allowed_external_url("javascript:alert(1)"));
    assert!(!is_allowed_external_url("ms-msdt:/id"));
}

#[tokio::test]
async fn prop_5b_updater_rejects_bad_urls_and_falls_back_releases() {
    let http = HttpClients::new();
    let tmp = TempDirGuard::new("updater");
    let updater = GitHubUpdateConnector::new("0.9.0-beta", "cyc20050130/WuWaTools");
    let bad_urls = [
        "http://github.com/a.exe",
        "file:///C:/evil.exe",
        "javascript:alert(1)",
        "ftp://host/a.exe",
        "https://",
        "",
    ];
    let bad_assets = [
        "../../evil.bat",
        "setup.msi",
        "script.ps1",
        "readme.txt",
        "archive.zip",
        "CON.exe",
        "NUL.exe",
    ];
    let mut rng = SplitMix64::new(5101);
    for _ in 0..200 {
        let bad_url_case = rng.bool_p(0.5);
        let url = if bad_url_case {
            *rng.pick(&bad_urls)
        } else {
            "https://github.com/cyc20050130/WuWaTools/releases/download/v1.0.0/setup.exe"
        };
        let asset = if bad_url_case {
            "WuWaTools.exe"
        } else {
            *rng.pick(&bad_assets)
        };
        let mut saw_error = false;
        let res = updater
            .download_update_inner(&http, url, asset, None, tmp.path(), false, |p| {
                if p.status == "error" {
                    saw_error = true;
                }
            })
            .await;
        assert!(!res.success);
        assert!(saw_error);
    }

    // Verify /releases/latest 404 -> /releases?per_page=5 fallback picks newest non-draft .exe
    let (base_url, handle) = spawn_mock_server(|req| {
        assert_eq!(req.method, "GET");
        if req.path.ends_with("/releases/latest") {
            return MockHttpResponse::json(404, &json!({ "message": "Not Found" }));
        }
        if req.path.contains("/releases?per_page=5") {
            return MockHttpResponse::json(
                200,
                &json!([
                    {
                        "tag_name": "v2.0.0-draft",
                        "draft": true,
                        "assets": [{ "name": "draft.exe", "size": 100, "browser_download_url": "https://example.com/draft.exe" }]
                    },
                    {
                        "tag_name": "v1.1.0",
                        "name": "Release 1.1.0",
                        "draft": false,
                        "html_url": "https://github.com/cyc20050130/WuWaTools/releases/tag/v1.1.0",
                        "body": "鸣潮工坊 Tauri v2 超轻量发布",
                        "assets": [{ "name": "WuWaTools_1.1.0_x64-setup.exe", "size": 12_345_678, "browser_download_url": "https://github.com/cyc20050130/WuWaTools/releases/download/v1.1.0/WuWaTools_1.1.0_x64-setup.exe" }]
                    }
                ]),
            );
        }
        MockHttpResponse::json(404, &json!({}))
    })
    .await;

    let fallback_updater =
        GitHubUpdateConnector::with_api_base("1.0.0-beta.1", "cyc20050130/WuWaTools", base_url);
    let info = fallback_updater.check_for_updates(&http).await;
    handle.abort();

    assert!(info.checked);
    assert!(info.has_update);
    assert_eq!(info.latest_version, "1.1.0");
    assert_eq!(info.asset_name.as_deref(), Some("WuWaTools_1.1.0_x64-setup.exe"));
    assert_eq!(list_connector_descriptors().len(), 4);

    // RCE-16 Tier 1: GitHub CDN `latest.json` (with sha256) succeeds even when `api.github.com` returns 403 rate limit
    let valid_manifest_sha = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    let (tier1_base, tier1_handle) = spawn_mock_server(move |req| {
        if req.path.ends_with("/releases/latest/download/latest.json") {
            return MockHttpResponse::json(
                200,
                &json!({
                    "tagName": "v1.0.0",
                    "version": "1.0.0",
                    "assetName": "WuWa.Tools_1.0.0_x64-setup.exe",
                    "assetSize": 8_843_244u64,
                    "sha256": valid_manifest_sha.to_ascii_uppercase(),
                    "downloadUrl": "https://github.com/cyc20050130/WuWaTools/releases/download/v1.0.0/WuWa.Tools_1.0.0_x64-setup.exe",
                    "releaseUrl": "https://github.com/cyc20050130/WuWaTools/releases/tag/v1.0.0",
                    "releaseNotes": "Zero-rate-limit CDN update",
                    "publishedAt": "2026-12-10T12:50:00Z"
                }),
            );
        }
        // Simulate exhausted shared-VPN GitHub API limit (403)
        let mut r = MockHttpResponse::json(403, &json!({ "message": "API rate limit exceeded" }));
        r.extra_headers.push(("x-ratelimit-remaining".into(), "0".into()));
        r
    })
    .await;
    let tier1_updater = GitHubUpdateConnector::with_bases(
        "1.0.0-beta.2",
        "cyc20050130/WuWaTools",
        tier1_base.clone(),
        tier1_base,
    );
    let tier1_info = tier1_updater.check_for_updates(&http).await;
    tier1_handle.abort();
    assert!(tier1_info.checked && tier1_info.has_update && tier1_info.error.is_none());
    assert_eq!(tier1_info.latest_version, "1.0.0");
    assert_eq!(
        tier1_info.asset_name.as_deref(),
        Some("WuWa.Tools_1.0.0_x64-setup.exe")
    );
    assert_eq!(tier1_info.asset_size, Some(8_843_244));
    assert_eq!(tier1_info.sha256.as_deref(), Some(valid_manifest_sha));

    // RCE-16 Tier 2: Web `releases/latest` 302 redirect -> `expanded_assets/<tag>` succeeds when latest.json=404 & API=403
    let (tier2_base, tier2_handle) = spawn_mock_server(|req| {
        if req.path.ends_with("/releases/latest/download/latest.json") {
            return MockHttpResponse::json(404, &json!({ "message": "Not Found" }));
        }
        if req.path == "/cyc20050130/WuWaTools/releases/latest" {
            let mut r = MockHttpResponse::html(302, "");
            r.extra_headers
                .push(("Location".into(), "/cyc20050130/WuWaTools/releases/tag/v1.0.0-beta.3".into()));
            return r;
        }
        if req.path == "/cyc20050130/WuWaTools/releases/tag/v1.0.0-beta.3" {
            return MockHttpResponse::html(200, "<html><body>Release v1.0.0-beta.3</body></html>");
        }
        if req.path == "/cyc20050130/WuWaTools/releases/expanded_assets/v1.0.0-beta.3" {
            return MockHttpResponse::html(
                200,
                r#"<ul><li><a href="/cyc20050130/WuWaTools/releases/download/v1.0.0-beta.3/WuWa.Tools_1.0.0-beta.3_x64-setup.exe">setup</a></li></ul>"#,
            );
        }
        let mut r = MockHttpResponse::json(403, &json!({ "message": "API rate limit exceeded" }));
        r.extra_headers.push(("x-ratelimit-remaining".into(), "0".into()));
        r
    })
    .await;
    let tier2_updater = GitHubUpdateConnector::with_bases(
        "1.0.0-beta.2",
        "cyc20050130/WuWaTools",
        tier2_base.clone(),
        tier2_base,
    );
    let tier2_info = tier2_updater.check_for_updates(&http).await;
    tier2_handle.abort();
    assert!(tier2_info.checked && tier2_info.has_update && tier2_info.error.is_none());
    assert_eq!(tier2_info.latest_version, "1.0.0-beta.3");
    assert_eq!(
        tier2_info.asset_name.as_deref(),
        Some("WuWa.Tools_1.0.0-beta.3_x64-setup.exe")
    );
    assert_eq!(
        tier2_info.download_url.as_deref(),
        Some("https://github.com/cyc20050130/WuWaTools/releases/download/v1.0.0-beta.3/WuWa.Tools_1.0.0-beta.3_x64-setup.exe")
    );

    // P0 SHA-256 updater integrity: valid digest succeeds; tampered payload fails & deletes temp .exe
    let payload_ok = "MZ_FAKE_WUWA_NSIS_INSTALLER_PAYLOAD_V1_0_0";
    let expected_sha256: String = {
        use sha2::{Digest, Sha256};
        Sha256::digest(payload_ok.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
    };
    let (dl_base, dl_handle) = spawn_mock_server(move |req| {
        if req.path == "/good.exe" {
            MockHttpResponse { status: 200, content_type: "application/octet-stream".into(), body: payload_ok.into(), extra_headers: Vec::new() }
        } else {
            MockHttpResponse { status: 200, content_type: "application/octet-stream".into(), body: "TAMPERED_MALICIOUS_BYTES".into(), extra_headers: Vec::new() }
        }
    })
    .await;

    let ok_res = updater
        .download_update_for_test(&http, &format!("{dl_base}/good.exe"), "WuWa_good.exe", Some(&expected_sha256.to_ascii_uppercase()), tmp.path(), |_| {})
        .await;
    assert!(ok_res.success, "valid SHA-256 should succeed: {}", ok_res.message);
    assert!(tmp.path().join("WuWa_good.exe").exists());

    let mut bad_err_emitted = false;
    let bad_res = updater
        .download_update_for_test(&http, &format!("{dl_base}/tampered.exe"), "WuWa_bad.exe", Some(&expected_sha256), tmp.path(), |p| {
            if p.status == "error" && p.message.as_deref().unwrap_or("").contains("SHA-256") {
                bad_err_emitted = true;
            }
        })
        .await;
    dl_handle.abort();
    assert!(!bad_res.success, "tampered payload must fail SHA-256 verification");
    assert!(bad_err_emitted, "error progress event must mention SHA-256");
    assert!(bad_res.message.contains("SHA-256"));
    assert!(!tmp.path().join("WuWa_bad.exe").exists(), "tampered .exe must be deleted from disk");
}

// ============================================================================
// Suite 6: Client.log Tail Scan Equivalence + Native Rust Microbenchmarks
// ============================================================================

#[test]
fn prop_6_client_log_tail_scan_equivalence() {
    let tmp = TempDirGuard::new("client_log");
    let log_dir = tmp.path().join("Client").join("Saved").join("Logs");
    fs::create_dir_all(&log_dir).unwrap();
    let log_path = log_dir.join("Client.log");
    let connector = LocalGameConnector;

    // 100 randomized trials including UTF-8, UTF-8 BOM, UTF-16LE BOM, NUL bytes, multiple URLs
    let alnum: Vec<char> = "abcdefghijklmnopqrstuvwxyz0123456789".chars().collect();
    for_all(
        "Client.log decode + latest URL extraction equivalence",
        100,
        6001,
        |rng, _| {
            let is_global = rng.bool_p(0.5);
            let rec1 = rng.gen_string(&alnum, 8, 16);
            let rec2 = rng.gen_string(&alnum, 8, 16);
            let encoding = rng.range_usize(0, 3); // 0=utf8, 1=utf8_bom, 2=utf16le_bom, 3=nul_interleaved
            (is_global, rec1, rec2, encoding)
        },
        |(is_global, rec1, rec2, encoding), _| {
            let host = if *is_global {
                "https://aki-gm-resources-oversea.aki-game.net"
            } else {
                "https://aki-gm-resources.aki-game.com"
            };
            let svr = if *is_global {
                "10cd7254"
            } else {
                "76402e5b20be2c39f095a152090afddc"
            };
            let u1 = format!("{host}/aki/gacha/index.html#/record?svr_id={svr}&player_id=108001&lang=zh-Hans&record_id={rec1}&resources_id=r1");
            let u2 = format!("{host}/aki/gacha/index.html#/record?svr_id={svr}&player_id=108001&lang=zh-Hans&record_id={rec2}&resources_id=r2");
            let text = format!(
                "[2026-12-10] 鸣潮日志开始\nopen: \"{u1}\"\n[Log] 噪声日志行\nopen: \"{u2}\"\n[Log] end\n"
            );
            let bytes: Vec<u8> = match encoding {
                1 => {
                    let mut b = vec![0xEF, 0xBB, 0xBF];
                    b.extend_from_slice(text.as_bytes());
                    b
                }
                2 => {
                    let mut b = vec![0xFF, 0xFE];
                    for u in text.encode_utf16() {
                        b.extend_from_slice(&u.to_le_bytes());
                    }
                    b
                }
                3 => text.bytes().flat_map(|b| [b, 0u8]).collect(),
                _ => text.into_bytes(),
            };
            fs::write(&log_path, &bytes).map_err(|e| e.to_string())?;
            let full_decoded = decode_buffer_safe(&bytes);
            let expected = extract_latest_gacha_url_from_log(&full_decoded);
            let info = connector.inspect_directory(
                &tmp.path().to_string_lossy(),
                ServerRegion::Cn,
                "manual",
            );
            if info.detected_gacha_url != expected || info.detected_gacha_url.as_deref() != Some(u2.as_str()) {
                return Err(format!(
                    "mismatch (enc={encoding}): got={:?}, expected={expected:?}",
                    info.detected_gacha_url
                ));
            }
            let expected_region = if *is_global {
                ServerRegion::Global
            } else {
                ServerRegion::Cn
            };
            if info.region != expected_region {
                return Err("region detection mismatch".into());
            }
            assert!(parse_gacha_record_url(&u2).is_some());
            Ok(())
        },
        no_shrink,
    );

    // Boundary check: CJK multibyte chars crossing 2MB tail boundary + URL >2MB from EOF (tests 12MB fallback!)
    let mut f = File::create(&log_path).unwrap();
    let url_deep = "https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=108999888&lang=zh-Hans&record_id=deepfallback99&resources_id=res1";
    writeln!(f, "[Log] old url \"{url_deep}\"").unwrap();
    // Write 3MB of 3-byte UTF-8 CJK characters so 2MB tail slices mid-UTF-8 char AND misses the URL
    let cjk_chunk = "鸣潮测试日志填充内容\n".repeat(4096); // ~127KB
    for _ in 0..25 {
        f.write_all(cjk_chunk.as_bytes()).unwrap();
    }
    f.flush().unwrap();
    drop(f);

    let info = connector.inspect_directory(&tmp.path().to_string_lossy(), ServerRegion::Cn, "manual");
    assert!(info.found);
    assert_eq!(info.detected_gacha_url.as_deref(), Some(url_deep));

    // Boundary check 2: >2.2MB UTF-16LE BOM Client.log (verifies offset-0 BOM peek + even seek alignment)
    let mut f16 = File::create(&log_path).unwrap();
    f16.write_all(&[0xFF, 0xFE]).unwrap();
    let utf16_filler: Vec<u8> = "鸣潮UTF16日志测试行0123456789\r\n"
        .repeat(2048)
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect(); // ~100KB
    for _ in 0..24 {
        f16.write_all(&utf16_filler).unwrap();
    }
    let url_utf16 = "https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=108777666&lang=zh-Hans&record_id=utf16tailok&resources_id=res2";
    let tail_utf16: Vec<u8> = format!("[Log] 鸣潮唤取 \"{url_utf16}\"\r\n")
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    f16.write_all(&tail_utf16).unwrap();
    f16.flush().unwrap();
    drop(f16);

    let info16 = connector.inspect_directory(&tmp.path().to_string_lossy(), ServerRegion::Cn, "manual");
    assert!(info16.found);
    assert_eq!(info16.detected_gacha_url.as_deref(), Some(url_utf16));
}

fn measure_median_ms<F: FnMut()>(mut f: F, rounds: usize, warmup: usize) -> f64 {
    for _ in 0..warmup {
        f();
    }
    let mut times = Vec::with_capacity(rounds);
    for _ in 0..rounds {
        let t0 = Instant::now();
        f();
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    times.sort_by(|a, b| a.partial_cmp(b).unwrap());
    times[times.len() / 2]
}

#[test]
fn bench_native_rust_microbenchmarks() {
    let tmp = TempDirGuard::new("rust_bench");

    // 1. ProfileStore: 100x reads on 1,280-record profile (RAM cache vs raw disk JSON parse)
    let store = ProfileStore::new(tmp.path().to_path_buf());
    let mut rng = SplitMix64::new(20261210);
    let recs_1280: Vec<GachaRecord> = (0..1280)
        .map(|i| gen_gacha_record(&mut rng, i, None))
        .collect();
    let (mut prof, _) = store
        .ensure_profile("109900001", Some("BenchUser"), ServerRegion::Cn)
        .unwrap();
    prof.records = recs_1280;
    store.save_profile(prof, false, None).unwrap();
    let profile_file = tmp
        .path()
        .join("profiles")
        .join("109900001")
        .join("profile.json");

    let mut sink = 0usize;
    let disk_100x_ms = measure_median_ms(
        || {
            for _ in 0..100 {
                let raw = fs::read(&profile_file).unwrap();
                let p: UidProfile = serde_json::from_slice(&raw).unwrap();
                sink += p.records.len();
            }
        },
        5,
        1,
    );
    let arc_cache_100x_ms = measure_median_ms(
        || {
            for _ in 0..100 {
                let p = store.get_profile_arc("109900001").unwrap();
                sink += p.records.len();
            }
        },
        9,
        2,
    );
    let cache_100x_ms = measure_median_ms(
        || {
            for _ in 0..100 {
                let p = store.get_profile("109900001").unwrap();
                sink += p.records.len();
            }
        },
        7,
        1,
    );

    // 2. Client.log 20MB tail-chunk scan vs naive full-file read
    let log_dir = tmp.path().join("Client").join("Saved").join("Logs");
    fs::create_dir_all(&log_dir).unwrap();
    let log_path = log_dir.join("Client.log");
    let filler = "[2026-12-10 12:00:00][LogTemp] Normal frame tick diagnostic payload 0123456789abcdef\n"
        .repeat(12_000); // ~1MB
    {
        let mut f = File::create(&log_path).unwrap();
        for _ in 0..20 {
            f.write_all(filler.as_bytes()).unwrap();
        }
        let valid_url = "https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=108429301&lang=zh-Hans&record_id=benchrec99&resources_id=res1";
        writeln!(f, "[2026-12-10 15:00:00] open: \"{valid_url}\"").unwrap();
    }
    let full_log_ms = measure_median_ms(
        || {
            let full = fs::read_to_string(&log_path).unwrap();
            sink += usize::from(extract_latest_gacha_url_from_log(&full).is_some());
        },
        5,
        1,
    );
    let connector = LocalGameConnector;
    let dir_str = tmp.path().to_string_lossy().to_string();
    let tail_log_ms = measure_median_ms(
        || {
            let info = connector.inspect_directory(&dir_str, ServerRegion::Cn, "manual");
            sink += usize::from(info.detected_gacha_url.is_some());
        },
        5,
        1,
    );

    // 3. 20,000-record RFC-4180 CSV serialize + parse + O(1) HashSet deduplication
    let io = UniversalIOConnector;
    let recs_20k: Vec<GachaRecord> = (0..20_000)
        .map(|i| gen_gacha_record(&mut rng, i, None))
        .collect();
    let prof_20k = UidProfile {
        uid: "109900002".into(),
        label: "Bench20k".into(),
        region: ServerRegion::Cn,
        is_demo: Some(false),
        created_at: "2026-01-01T00:00:00Z".into(),
        updated_at: "2026-01-01T00:00:00Z".into(),
        records: recs_20k,
        echo_inventory: Vec::new(),
        builds: HashMap::new(),
        planner_draft: None,
        kuro_widget: None,
        synced_resonators: None,
    };
    let (csv_20k, _) = io.serialize_export(&prof_20k, ExportFormat::Csv);
    let csv_parse_20k_ms = measure_median_ms(
        || {
            let parsed = io.parse_import_text(&csv_20k, Some("bench.csv")).unwrap();
            let unique: HashSet<&str> = parsed.records.iter().map(|r| r.id.as_str()).collect();
            sink += unique.len();
        },
        5,
        1,
    );

    eprintln!(
        "[RUST BENCH] ProfileStore 100x (1,280 recs): disk={:.3}ms vs arc_cache={:.4}ms ({:.0}x) vs owned_clone={:.3}ms ({:.1}x) | Client.log 20MB: full={:.3}ms vs tail={:.3}ms ({:.1}x) | CSV 20k parse+dedup: {:.3}ms | sink={}",
        disk_100x_ms,
        arc_cache_100x_ms,
        disk_100x_ms / arc_cache_100x_ms.max(0.0001),
        cache_100x_ms,
        disk_100x_ms / cache_100x_ms.max(0.001),
        full_log_ms,
        tail_log_ms,
        full_log_ms / tail_log_ms.max(0.001),
        csv_parse_20k_ms,
        sink
    );

    assert!(arc_cache_100x_ms < disk_100x_ms / 100.0);
    assert!(cache_100x_ms < disk_100x_ms);
    assert!(tail_log_ms < full_log_ms);
}

// ============================================================================
// Suite 7: Single-Source Catalog (include_str!) & Remote JSON Hot-Reload
// ============================================================================

#[tokio::test]
async fn prop_7_catalog_single_source_and_remote_hot_reload() {
    use crate::connectors::catalog::{match_resonator_global, CatalogStore};

    let tmp = TempDirGuard::new("catalog_hot");
    let store = CatalogStore::new(tmp.path().to_path_buf());
    let http = HttpClients::new();

    // 1. Embedded catalog.json must contain aemeath + all 25 original + 2.4-3.x resonators
    let must_match: &[(&str, &str)] = &[
        ("cartethyia", "卡提希娅"), ("camellya", "椿"), ("carlotta", "珂莱塔"),
        ("jinhsi", "今汐"), ("shorekeeper", "守岸人"), ("changli", "长离"),
        ("zani", "赞妮"), ("phoebe", "菲比"), ("brant", "布兰特"),
        ("ciaccona", "夏空"), ("jiyan", "忌炎"), ("yinlin", "吟霖"),
        ("xiangliyao", "相里要"), ("zhezhi", "折枝"), ("cantarella", "坎特蕾拉"),
        ("roccia", "洛可可"), ("verina", "维里奈"), ("encore", "安可"),
        ("jianxin", "鉴心"), ("calcharo", "卡卡罗"), ("lingyang", "凌阳"),
        ("sanhua", "散华"), ("mortefi", "莫特斐"), ("danjin", "丹瑾"),
        ("baizhi", "白芷"), ("aemeath", "爱弥斯"), ("lupa", "露帕"),
        ("phrolova", "弗洛洛"), ("augusta", "奥古斯塔"), ("iuno", "尤诺"),
        ("qiuyuan", "仇远"), ("galbrena", "嘉贝莉娜"), ("chisa", "千咲"),
        ("lynae", "琳奈"), ("mornye", "莫宁"),
        ("rover_spectro", "漂泊者·衍射"), ("rover_havoc", "漂泊者·湮灭"), ("rover_aero", "漂泊者·气动"),
    ];
    let base_count = store.resonator_count();
    assert!(base_count >= must_match.len(), "expected >= {} resonators, got {base_count}", must_match.len());
    for &(expected_id, name) in must_match {
        let entry = store
            .match_resonator(name)
            .unwrap_or_else(|| panic!("embedded catalog missing {name} ({expected_id})"));
        assert_eq!(entry.id, expected_id);
        let global = match_resonator_global(name).expect("global match failed");
        assert_eq!(global.id, expected_id);
    }
    let aemeath = store.match_resonator("爱弥斯").unwrap();
    assert_eq!(aemeath.element, "fusion");
    assert_eq!(aemeath.signature_weapon.as_deref(), Some("永远的启明星"));
    assert_eq!(store.match_resonator("漂泊者 (衍射)").unwrap().id, "rover_spectro");

    // Verify KuroBbsConnector directly recognizes aemeath via single-source catalog (zero hardcoded table!)
    let aemeath_sync = KuroBbsConnector.parse_kuro_payload(&json!({
        "roleList": [{ "roleName": "爱弥斯", "level": 90, "chainUnlockNum": 1, "echoes": [] }]
    }));
    assert!(aemeath_sync.success);
    assert_eq!(aemeath_sync.imported_builds["aemeath"].weapon_name, "永远的启明星");

    // 2. Non-HTTPS URLs must be rejected immediately without writing override file
    for bad_url in [
        "http://example.com/catalog.json",
        "file:///C:/Windows/win.ini",
        "javascript:alert(1)",
        "not-a-url",
    ] {
        let res = store.sync_remote(&http, Some(bad_url)).await;
        assert!(!res.success, "expected rejection for {bad_url}");
        assert!(store.get_override_json().is_none());
        assert!(!tmp.path().join("catalog-override.json").exists());
    }

    // 3. Malformed, wrong-schema, empty, bad-field, and oversized (>2MB) responses rejected cleanly
    let oversized_body = format!(
        "{{\"schemaVersion\":1,\"resonators\":[{{\"id\":\"x\",\"name\":\"{}\"}}]}}",
        "A".repeat(2 * 1024 * 1024 + 128)
    );
    let oversized_for_srv = Arc::new(oversized_body);
    let (mock_url, handle) = spawn_mock_server(move |req| {
        if req.path == "/bad-json" {
            MockHttpResponse {
                status: 200,
                content_type: "application/json".into(),
                extra_headers: Vec::new(),
                body: b"{not valid json".to_vec(),
            }
        } else if req.path == "/wrong-schema" {
            MockHttpResponse::json(200, &json!({ "schemaVersion": 2, "resonators": [{ "id": "x", "name": "X" }] }))
        } else if req.path == "/empty-res" {
            MockHttpResponse::json(200, &json!({ "schemaVersion": 1, "resonators": [] }))
        } else if req.path == "/missing-name" {
            MockHttpResponse::json(200, &json!({ "schemaVersion": 1, "resonators": [{ "id": "x", "name": "   " }] }))
        } else if req.path == "/bad-weapons" {
            MockHttpResponse::json(200, &json!({ "schemaVersion": 1, "resonators": [{ "id": "x", "name": "X" }], "weapons": "nope" }))
        } else if req.path == "/oversized" {
            MockHttpResponse {
                status: 200,
                content_type: "application/json".into(),
                extra_headers: Vec::new(),
                body: oversized_for_srv.as_bytes().to_vec(),
            }
        } else if req.path == "/valid" {
            MockHttpResponse::json(
                200,
                &json!({
                    "schemaVersion": 1,
                    "catalogVersion": "2099.1.0",
                    "resonators": [
                        {
                            "id": "solis_future_99",
                            "name": "星辉测试者",
                            "element": "spectro",
                            "defaultSonataSet": "长路启航之星",
                            "signatureWeapon": "启明之刃"
                        },
                        {
                            "id": "jinhsi",
                            "name": "今汐",
                            "element": "spectro",
                            "defaultSonataSet": "浮星祛暗",
                            "signatureWeapon": "时和岁稔"
                        }
                    ],
                    "weapons": [{ "id": "w_future_99", "name": "启明之刃" }],
                    "sonataSets": ["长路启航之星"]
                }),
            )
        } else {
            MockHttpResponse::json(404, &json!({}))
        }
    })
    .await;

    for bad_path in ["/bad-json", "/wrong-schema", "/empty-res", "/missing-name", "/bad-weapons", "/oversized", "/404"] {
        let res = store
            .sync_remote_from_url_unchecked(&http, &format!("{mock_url}{bad_path}"))
            .await;
        assert!(!res.success, "expected failure on {bad_path}, got ok: {}", res.message);
        assert_eq!(store.resonator_count(), base_count);
        assert!(store.get_override_json().is_none());
        assert!(!tmp.path().join("catalog-override.json").exists());
    }

    // 4. Valid remote catalog atomically persists, hot-reloads in-memory, preserves embedded entries, and powers KuroBBS sync!
    assert!(store.match_resonator("星辉测试者").is_none());
    let ok = store
        .sync_remote_from_url_unchecked(&http, &format!("{mock_url}/valid"))
        .await;
    handle.abort();

    assert!(ok.success, "valid remote catalog failed: {}", ok.message);
    assert_eq!(ok.catalog_version.as_deref(), Some("2099.1.0"));
    assert_eq!(ok.resonator_count, Some(base_count + 1));
    assert_eq!(ok.weapon_count, Some(1));
    assert_eq!(ok.sonata_count, Some(1));
    assert!(ok.bundle.is_some());

    let hot_entry = store.match_resonator("星辉测试者").expect("hot-reloaded resonator not found");
    assert_eq!(hot_entry.id, "solis_future_99");
    assert_eq!(hot_entry.signature_weapon.as_deref(), Some("启明之刃"));
    // Embedded resonators preserved non-destructively
    assert_eq!(store.match_resonator("爱弥斯").unwrap().id, "aemeath");
    assert_eq!(store.match_resonator("卡提希娅").unwrap().id, "cartethyia");

    // KuroBBS connector using the hot-reloaded store immediately recognizes the new resonator!
    let kuro_hot = KuroBbsConnector.parse_kuro_payload_with_catalog(
        &json!({ "roleList": [{ "roleName": "星辉测试者", "level": 90, "echoes": [] }] }),
        &store,
    );
    assert!(kuro_hot.success);
    assert_eq!(kuro_hot.imported_builds["solis_future_99"].weapon_name, "启明之刃");

    // Atomic file persistence + clean cold restart hydration
    let override_file = tmp.path().join("catalog-override.json");
    assert!(override_file.exists());
    assert!(!override_file.with_extension("json.tmp").exists());
    let reloaded = CatalogStore::new(tmp.path().to_path_buf());
    assert!(reloaded.get_override_json().is_some());
    assert_eq!(reloaded.match_resonator("星辉测试者").unwrap().id, "solis_future_99");
    assert_eq!(reloaded.resonator_count(), base_count + 1);

    // 5. Corrupt on-disk override falls back gracefully to embedded catalog
    let tmp_corrupt = TempDirGuard::new("catalog_corrupt");
    fs::write(tmp_corrupt.path().join("catalog-override.json"), "{corrupt").unwrap();
    let recovered = CatalogStore::new(tmp_corrupt.path().to_path_buf());
    assert!(recovered.get_override_json().is_none());
    assert_eq!(recovered.resonator_count(), base_count);
    assert_eq!(recovered.match_resonator("爱弥斯").unwrap().id, "aemeath");
}

// ============================================================================
// Suite 8: Zero-Dependency Bilingual Echo OCR Parser & Fuzz Safety
// ============================================================================

#[test]
fn prop_8_echo_ocr_parser_bilingual_and_fuzz() {
    use crate::connectors::echo_ocr::parse_echo_ocr_text;

    // 1. Realistic CN Cost-4 Lv25 Echo screenshot (with fixed 2nd ATK 150 + 5 substats incl. % vs flat disambiguation)
    let cn_cost4 = "\
角
COST 4
+25
浮星祛暗
暴击 22.0%
攻击 150
暴击 9.3%
暴击伤害 18.6%
攻击 9.4%
攻击 40
共鸣技能伤害加成 10.1%
";
    let p_cn4 = parse_echo_ocr_text(cn_cost4);
    assert_eq!(p_cn4.echo.name, "角");
    assert_eq!(p_cn4.echo.cost, 4);
    assert_eq!(p_cn4.echo.level, 25);
    assert_eq!(p_cn4.echo.sonata_set, "浮星祛暗");
    assert_eq!(p_cn4.echo.main_stat_key, "crit_rate");
    assert!((p_cn4.echo.main_stat_value - 22.0).abs() < 1e-6);
    assert_eq!(p_cn4.echo.substats.len(), 5);
    let cn4_keys: Vec<&str> = p_cn4.echo.substats.iter().map(|s| s.key.as_str()).collect();
    assert_eq!(cn4_keys, vec!["crit_rate", "crit_dmg", "atk_pct", "atk_flat", "skill_dmg"]);
    assert_eq!(p_cn4.echo.note.as_deref(), Some("ocr"));
    assert!(p_cn4.echo.id.starts_with("ocr_"));
    assert!(p_cn4.confidence >= 0.99);

    // 2. Realistic Global EN Cost-3 Lv25 Echo screenshot (two-column split-line OCR output!)
    let en_cost3 = "\
Capitaneus
Cost 3
+25
Windward Pilgrimage
Aero DMG Bonus
30.0%
ATK
100
Crit. Rate
8.7%
Crit. DMG
17.4%
HP
10.1%
Basic Attack DMG Bonus
9.4%
Energy Regen
10.0%
";
    let p_en3 = parse_echo_ocr_text(en_cost3);
    assert_eq!(p_en3.echo.cost, 3);
    assert_eq!(p_en3.echo.level, 25);
    assert_eq!(p_en3.echo.sonata_set, "愿戴荣光之旅");
    assert_eq!(p_en3.echo.main_stat_key, "aero_dmg");
    assert!((p_en3.echo.main_stat_value - 30.0).abs() < 1e-6);
    let en3_keys: Vec<&str> = p_en3.echo.substats.iter().map(|s| s.key.as_str()).collect();
    assert_eq!(en3_keys, vec!["crit_rate", "crit_dmg", "hp_pct", "basic_dmg", "energy_regen"]);
    assert!(p_en3.confidence >= 0.99);

    // 3. Global EN Cost-1 Lv25 Echo (with fixed HP 2,280 skipped, keeping flat HP 390 + DEF 50 substats)
    let en_cost1 = "\
Whisperin Core
COST 1
+25
Trailblazing Star
ATK 18.0%
HP 2,280
Crit. Rate 7.5%
Crit. DMG 15.0%
HP 390
DEF 50
Resonance Liberation DMG Bonus 8.6%
";
    let p_en1 = parse_echo_ocr_text(en_cost1);
    assert_eq!(p_en1.echo.cost, 1);
    assert_eq!(p_en1.echo.sonata_set, "长路启航之星");
    assert_eq!(p_en1.echo.main_stat_key, "atk_pct");
    assert!((p_en1.echo.main_stat_value - 18.0).abs() < 1e-6);
    let en1_keys: Vec<&str> = p_en1.echo.substats.iter().map(|s| s.key.as_str()).collect();
    assert_eq!(en1_keys, vec!["crit_rate", "crit_dmg", "hp_flat", "def_flat", "liberation_dmg"]);

    // 4. Cropped CN screenshot omitting COST & fixed 2nd stat: cost inferred from Crit DMG main stat, flat ATK 40 kept!
    let cropped = "暴击伤害 44%\n攻击 40\n生命 8.6%\n重击伤害加成 9.4%\n";
    let p_crop = parse_echo_ocr_text(cropped);
    assert_eq!(p_crop.echo.cost, 4);
    assert_eq!(p_crop.echo.main_stat_key, "crit_dmg");
    let crop_keys: Vec<&str> = p_crop.echo.substats.iter().map(|s| s.key.as_str()).collect();
    assert_eq!(crop_keys, vec!["atk_flat", "hp_pct", "heavy_dmg"]);

    // 4b. Actual Windows WinRT OcrEngine spaced-CJK + spaced-decimal output!
    let winrt_raw = "COST 4\n+ 25\n浮 星 祛 暗\n暴 击 22 ． 0 ％\n攻 击 1 50\n暴 击 伤 害 1 8 ． 6 ％\n共 鸣 效 率 1 0 ． 0 ％\n";
    let p_winrt = parse_echo_ocr_text(winrt_raw);
    assert_eq!(p_winrt.echo.cost, 4);
    assert_eq!(p_winrt.echo.level, 25);
    assert_eq!(p_winrt.echo.sonata_set, "浮星祛暗");
    assert_eq!(p_winrt.echo.main_stat_key, "crit_rate");
    assert!((p_winrt.echo.main_stat_value - 22.0).abs() < 1e-6);
    assert_eq!(p_winrt.echo.substats.len(), 2);
    assert_eq!(p_winrt.echo.substats[0].key, "crit_dmg");
    assert!((p_winrt.echo.substats[0].value - 18.6).abs() < 1e-6);
    assert_eq!(p_winrt.echo.substats[1].key, "energy_regen");
    assert!((p_winrt.echo.substats[1].value - 10.0).abs() < 1e-6);

    // 5. 200-trial randomized noisy/corrupt Unicode OCR fuzzing
    let fuzz_tokens = [
        "暴击", "暴击伤害", "攻击", "生命", "防御", "共鸣效率", "气动伤害加成",
        "Crit. Rate", "Crit. DMG", "ATK", "HP", "DEF", "COST", "1", "3", "4", "99",
        "+25", "+999", "0%", "NaN", "Infinity", "22.0%", "2,280", "150", "40",
        "浮星祛暗", "Eternal Radiance", "🔥💀\0\r\n", "：％＋，", "   ", "99999999%",
    ];
    for_all(
        "parse_echo_ocr_text fuzz safety & bounded invariants",
        200,
        8001,
        |rng, _| {
            let line_count = rng.range_usize(0, 18);
            let mut text = String::new();
            for _ in 0..line_count {
                let parts = rng.range_usize(1, 4);
                for p in 0..parts {
                    if p > 0 {
                        text.push(' ');
                    }
                    text.push_str(rng.pick(&fuzz_tokens));
                }
                text.push('\n');
            }
            text
        },
        |raw, _| {
            let res = parse_echo_ocr_text(raw);
            if !matches!(res.echo.cost, 1 | 3 | 4) {
                return Err(format!("invalid cost: {}", res.echo.cost));
            }
            if res.echo.level > 25 {
                return Err(format!("level out of bounds: {}", res.echo.level));
            }
            if res.echo.substats.len() > 5 {
                return Err(format!("too many substats: {}", res.echo.substats.len()));
            }
            if !res.echo.main_stat_value.is_finite() || res.echo.main_stat_value <= 0.0 {
                return Err(format!("invalid main_stat_value: {}", res.echo.main_stat_value));
            }
            for s in &res.echo.substats {
                if !s.value.is_finite() || s.value <= 0.0 {
                    return Err(format!("invalid substat value: {s:?}"));
                }
            }
            if !res.confidence.is_finite() || !(0.0..=1.0).contains(&res.confidence) {
                return Err(format!("confidence out of [0,1]: {}", res.confidence));
            }
            Ok(())
        },
        no_shrink,
    );
}

// ============================================================================
// Suite 9: AEAD Encrypted Backup (.solisbak) & WebDAV Cloud Sync
// ============================================================================

#[tokio::test]
async fn prop_9_encrypted_backup_aead_and_webdav_sync() {
    use crate::connectors::backup_sync::{
        decrypt_backup_bundle, encrypt_backup_bundle, encrypt_backup_bundle_with_iters,
        validate_webdav_url, webdav_download_unchecked, webdav_upload_unchecked,
        DEFAULT_PBKDF2_ITERS,
    };
    use base64::Engine;
    use std::sync::Mutex;

    // 1. Real 120,000-iteration PBKDF2-HMAC-SHA256 + AES-256-GCM roundtrip + secret stripping
    let real_bundle = json!({
        "schemaVersion": 1,
        "exportedAt": "2026-12-11T00:00:00Z",
        "kuroBbsToken": "MUST_NEVER_BE_INCLUDED_SECRET",
        "webdavPassword": "MUST_NEVER_BE_INCLUDED_PW",
        "profiles": [
            { "uid": "108880001", "label": "漂泊者·爱弥斯", "records": [{ "name": "今汐", "qualityLevel": 5 }] }
        ]
    });
    let enc_real = encrypt_backup_bundle(&real_bundle, "Solis#StrongPass2026!").expect("120k encrypt failed");
    let env_real: Value = serde_json::from_str(&enc_real).expect("envelope JSON invalid");
    assert_eq!(env_real["format"], "solis-encrypted-backup");
    assert_eq!(env_real["version"], 1);
    assert_eq!(env_real["kdf"], "pbkdf2-hmac-sha256");
    assert_eq!(env_real["iterations"], DEFAULT_PBKDF2_ITERS);
    assert!(!enc_real.contains("MUST_NEVER_BE_INCLUDED_SECRET"));
    assert!(!enc_real.contains("漂泊者·爱弥斯"));

    let dec_real = decrypt_backup_bundle(&enc_real, "Solis#StrongPass2026!").expect("120k decrypt failed");
    assert_eq!(dec_real["profiles"][0]["uid"], "108880001");
    assert_eq!(dec_real["profiles"][0]["label"], "漂泊者·爱弥斯");
    assert!(dec_real.get("kuroBbsToken").is_none(), "secret token leaked into backup!");
    assert!(dec_real.get("webdavPassword").is_none(), "webdavPassword leaked into backup!");

    // Empty passphrase rejected cleanly
    assert!(encrypt_backup_bundle(&real_bundle, "   ").is_err());
    assert!(decrypt_backup_bundle(&enc_real, "").is_err());

    // 2. 25 randomized AEAD property trials (fast 10k iters so test stays <2s while exercising real PBKDF2 + AES-256-GCM)
    let mut rng = SplitMix64::new(9001);
    let alphabet: Vec<char> = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789今汐卡提希娅爱弥斯🔥✨".chars().collect();
    let b64 = base64::engine::general_purpose::STANDARD;

    for trial in 0..25 {
        let pass = format!("pw_{}_{}", trial, rng.gen_string(&alphabet, 6, 18));
        let wrong_pass = format!("{pass}_wrong");
        let payload = json!({
            "trial": trial,
            "note": rng.gen_string(&alphabet, 0, 80),
            "nested": { "kuro_bbs_token": "strip_me", "count": rng.range_u64(0, 9999) },
            "arr": [rng.gen_string(&alphabet, 1, 16), rng.gen_string(&alphabet, 1, 16)]
        });

        let c1 = encrypt_backup_bundle_with_iters(&payload, &pass, 10_000).expect("encrypt c1");
        let c2 = encrypt_backup_bundle_with_iters(&payload, &pass, 10_000).expect("encrypt c2");

        // IND-CPA non-determinism: same plaintext + passphrase MUST produce distinct salt, nonce, ciphertext
        let e1: Value = serde_json::from_str(&c1).unwrap();
        let e2: Value = serde_json::from_str(&c2).unwrap();
        assert_ne!(e1["saltB64"], e2["saltB64"], "reused salt on trial {trial}");
        assert_ne!(e1["nonceB64"], e2["nonceB64"], "reused nonce on trial {trial}");
        assert_ne!(e1["ciphertextB64"], e2["ciphertextB64"], "identical ciphertext on trial {trial}");

        // Exact roundtrip (minus stripped secret key)
        let dec = decrypt_backup_bundle(&c1, &pass).expect("roundtrip decrypt failed");
        assert_eq!(dec["trial"], trial);
        assert_eq!(dec["note"], payload["note"]);
        assert!(dec["nested"].get("kuro_bbs_token").is_none());

        // Wrong passphrase MUST fail with Chinese auth error
        let err_pw = decrypt_backup_bundle(&c1, &wrong_pass).unwrap_err();
        assert!(err_pw.contains("解密失败"), "unexpected wrong-pass error: {err_pw}");

        // 1-bit tamper in ciphertext / nonce / salt MUST fail AEAD authentication tag!
        let field = match trial % 3 {
            0 => "ciphertextB64",
            1 => "nonceB64",
            _ => "saltB64",
        };
        let mut tampered = e1.clone();
        let mut raw_bytes = b64.decode(tampered[field].as_str().unwrap()).unwrap();
        let bit_idx = rng.range_usize(0, raw_bytes.len() - 1);
        raw_bytes[bit_idx] ^= 0x01;
        tampered[field] = Value::String(b64.encode(raw_bytes));
        let err_tamper = decrypt_backup_bundle(&tampered.to_string(), &pass).unwrap_err();
        assert!(err_tamper.contains("解密失败"), "1-bit tamper on {field} was NOT rejected!");
    }

    // 3. Strict HTTPS-only WebDAV URL validation
    assert!(validate_webdav_url("https://dav.jianguoyun.com/dav/WuWaTools/").is_ok());
    assert!(validate_webdav_url("https://cloud.example.com/remote.php/dav/files/u/backup.solisbak").is_ok());
    for bad in [
        "",
        "   ",
        "http://dav.jianguoyun.com/dav/",
        "file:///C:/backup.solisbak",
        "ftp://dav.example.com/dav/",
        "https://user:pass@dav.example.com/dav/",
        "not-a-url",
    ] {
        assert!(validate_webdav_url(bad).is_err(), "expected WebDAV URL rejection for {bad:?}");
    }

    // 4. Live local HTTP mock WebDAV server: Basic Auth check + trailing-slash resolution + PUT -> GET -> decrypt roundtrip!
    let stored_body: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let stored_srv = Arc::clone(&stored_body);
    let expected_auth = format!("Basic {}", b64.encode("rover@example.com:app-secret-42"));
    let expected_auth_srv = expected_auth.clone();

    let (dav_url, dav_handle) = spawn_mock_server(move |req| {
        if req.headers.get("authorization").map(String::as_str) != Some(expected_auth_srv.as_str()) {
            return MockHttpResponse::json(401, &json!({ "error": "unauthorized" }));
        }
        if req.path != "/dav/WuWaTools/wuwatools-backup.solisbak" {
            return MockHttpResponse::json(404, &json!({ "error": "not found" }));
        }
        if req.method == "PUT" {
            *stored_srv.lock().unwrap() = Some(req.body);
            MockHttpResponse {
                status: 201,
                content_type: "text/plain".into(),
                extra_headers: Vec::new(),
                body: Vec::new(),
            }
        } else if req.method == "GET" {
            match stored_srv.lock().unwrap().clone() {
                Some(b) => MockHttpResponse {
                    status: 200,
                    content_type: "application/json".into(),
                    extra_headers: Vec::new(),
                    body: b.into_bytes(),
                },
                None => MockHttpResponse::json(404, &json!({ "error": "missing" })),
            }
        } else {
            MockHttpResponse::json(405, &json!({}))
        }
    })
    .await;

    let http = HttpClients::new();
    let dav_dir = format!("{dav_url}/dav/WuWaTools/");

    // Wrong credentials -> 401 crisp error
    let auth_fail = webdav_upload_unchecked(&http, &dav_dir, "rover@example.com", "wrong-pw", enc_real.clone()).await;
    assert!(auth_fail.is_err());
    assert!(auth_fail.unwrap_err().contains("401"));

    // Valid PUT -> GET -> decrypt roundtrip
    webdav_upload_unchecked(&http, &dav_dir, "rover@example.com", "app-secret-42", enc_real.clone())
        .await
        .expect("WebDAV PUT failed");
    let downloaded = webdav_download_unchecked(&http, &dav_dir, "rover@example.com", "app-secret-42")
        .await
        .expect("WebDAV GET failed");
    dav_handle.abort();

    assert_eq!(downloaded, enc_real);
    let restored = decrypt_backup_bundle(&downloaded, "Solis#StrongPass2026!").expect("restored decrypt failed");
    assert_eq!(restored["profiles"][0]["uid"], "108880001");
    assert_eq!(restored["profiles"][0]["label"], "漂泊者·爱弥斯");
}

// ============================================================================
// Suite 10: KuroBBS App SMS Login (source: "ios") & Full RoleBox Echo Sync
// ============================================================================

#[tokio::test]
async fn prop_10_kuro_app_sms_login_and_ios_rolebox_echo_sync() {
    use std::sync::Mutex;

    let tmp = TempDirGuard::new("kuro_app_sms");
    let vault = CredentialVault::new(tmp.path().to_path_buf());
    let http = HttpClients::new();

    // Invalid inputs rejected cleanly without calling network
    let bad_phone = KuroBbsConnector.send_sms_code_with_base(&http, "12345", None, None, "http://127.0.0.1:1").await;
    assert!(!bad_phone.success && !bad_phone.need_gee_test);
    let bad_code = KuroBbsConnector
        .login_with_sms_code_with_base(&http, &vault, "13800138000", "ab", None, None, "http://127.0.0.1:1")
        .await;
    assert!(!bad_code.success);

    let seen_sources: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
    let seen_c = Arc::clone(&seen_sources);
    let captured_dc: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let dc_c = Arc::clone(&captured_dc);

    let (base_url, handle) = spawn_mock_server(move |req| {
        let src = req.headers.get("source").cloned().unwrap_or_default();
        let dc_hdr = req.headers.get("devcode").cloned().unwrap_or_default();
        seen_c.lock().unwrap().push((req.path.clone(), src.clone()));
        let params: HashMap<String, String> = url::form_urlencoded::parse(req.body.as_bytes()).into_owned().collect();

        if req.path == "/user/getSmsCode" {
            assert_eq!(src, "ios", "getSmsCode must use source=ios");
            assert!(!req.headers.contains_key("origin"), "ios must omit Origin");
            assert!(!req.headers.contains_key("token"), "unauthenticated getSmsCode must omit empty token");
            assert_eq!(dc_hdr.len(), 40, "devCode must be 40-char hex");
            let gt = params.get("geeTestData").map(String::as_str).unwrap_or("");
            if gt.is_empty() {
                *dc_c.lock().unwrap() = Some(dc_hdr);
                return MockHttpResponse::json(200, &json!({ "code": 200, "data": { "geeTest": true } }));
            }
            assert_eq!(Some(dc_hdr.as_str()), dc_c.lock().unwrap().as_deref());
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": { "geeTest": false } }));
        }
        if req.path == "/user/sdkLogin" {
            assert_eq!(src, "ios", "sdkLogin must use source=ios");
            assert!(!req.headers.contains_key("origin"), "ios must omit Origin");
            assert_eq!(params.get("devCode").map(String::as_str), Some(dc_hdr.as_str()));
            assert_eq!(Some(dc_hdr.as_str()), dc_c.lock().unwrap().as_deref());
            return MockHttpResponse::json(
                200,
                &json!({
                    "code": 200,
                    "data": {
                        "token": "app_ios_token_abcdef1234567890_valid",
                        "userId": "77889900"
                    }
                }),
            );
        }
        if req.path == "/user/role/findRoleList" {
            assert_eq!(src, "ios", "App session must hit findRoleList with source=ios first");
            return MockHttpResponse::json(
                200,
                &json!({
                    "code": 200,
                    "data": [{ "gameId": 3, "roleId": "109990001", "userId": "77889900", "serverId": "76402e5b20be2c39f095a152090afddc", "roleName": "漂泊者" }]
                }),
            );
        }
        if req.path == "/aki/roleBox/requestToken" {
            assert_eq!(src, "ios", "App session must hit requestToken with source=ios first");
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": { "accessToken": "ios-bat-999" } }));
        }
        if req.path == "/aki/roleBox/akiBox/refreshData" {
            assert_eq!(src, "ios");
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": true }));
        }
        if req.path == "/aki/roleBox/akiBox/roleData" {
            assert_eq!(src, "ios", "App session must hit roleData with source=ios first");
            assert_eq!(req.headers.get("b-at").map(String::as_str), Some("ios-bat-999"));
            return MockHttpResponse::json(
                200,
                &json!({ "code": 200, "data": { "roleList": [{ "roleId": 1210, "roleName": "爱弥斯", "level": 90 }] } }),
            );
        }
        if req.path == "/aki/roleBox/akiBox/getRoleDetail" {
            assert_eq!(src, "ios", "App session must hit getRoleDetail with source=ios first");
            return MockHttpResponse::json(
                200,
                &json!({
                    "code": 200,
                    "data": {
                        "role": { "roleName": "爱弥斯", "level": 90, "chainUnlockNum": 2 },
                        "weaponData": { "weapon": { "weaponName": "永远的启明星" }, "level": 90, "resonLevel": 1 },
                        "phantomData": {
                            "equipPhantomList": [
                                {
                                    "phantomProp": { "name": "星耀巨像", "cost": 4 },
                                    "level": 25,
                                    "fetterDetail": { "name": "长路启航之星" },
                                    "mainProps": [{ "attributeName": "暴击伤害", "attributeValue": "44%" }],
                                    "subProps": [
                                        { "attributeName": "暴击", "attributeValue": "9.3%" },
                                        { "attributeName": "暴击伤害", "attributeValue": "18.6%" }
                                    ]
                                }
                            ]
                        }
                    }
                }),
            );
        }
        MockHttpResponse::json(404, &json!({}))
    })
    .await;

    // 1. First getSmsCode triggers GeeTest and returns stable devCode
    let r1 = KuroBbsConnector
        .send_sms_code_with_base(&http, "13800138000", None, None, &base_url)
        .await;
    assert!(!r1.success && r1.need_gee_test, "expected need_gee_test=true: {r1:?}");
    let dc = r1.dev_code.clone().expect("missing dev_code");
    assert_eq!(dc.len(), 40);

    // 2. Retrying getSmsCode with GeeTest validate payload + same devCode sends SMS!
    let r2 = KuroBbsConnector
        .send_sms_code_with_base(&http, "13800138000", Some(&dc), Some("{\"lot_number\":\"ok\"}"), &base_url)
        .await;
    assert!(r2.success && !r2.need_gee_test, "expected SMS sent: {r2:?}");

    // 3. login_with_sms_code persists kuro_bbs_source = Some("ios") and sets status.token_mode = Some("app")
    let login = KuroBbsConnector
        .login_with_sms_code_with_base(&http, &vault, "13800138000", "654321", Some(&dc), None, &base_url)
        .await;
    assert!(login.success, "sdkLogin failed: {}", login.message);
    let creds = vault.get_kuro_credentials();
    assert_eq!(creds.kuro_bbs_source.as_deref(), Some("ios"));
    assert_eq!(creds.kuro_bbs_dev_code.as_deref(), Some(dc.as_str()));
    assert_eq!(creds.kuro_bbs_user_id.as_deref(), Some("77889900"));
    let status = KuroBbsConnector.get_status(&vault);
    assert!(status.has_token);
    assert_eq!(status.token_mode.as_deref(), Some("app"));

    // 4. Subsequent sync_resonators goes straight via source=ios -> requestToken -> roleData -> getRoleDetail with FULL Echoes + Substats!
    let sync = KuroBbsConnector
        .sync_resonators_with_base(&http, &vault, None, &base_url)
        .await;
    handle.abort();

    assert!(sync.success, "App sync_resonators failed: {}", sync.message);
    assert_eq!(sync.imported_echoes.len(), 1);
    assert_eq!(sync.imported_echoes[0].sonata_set, "长路启航之星");
    assert_eq!(sync.imported_echoes[0].substats.len(), 2);
    assert_eq!(sync.imported_builds["aemeath"].resonance_chain, 2);
    assert_eq!(sync.imported_builds["aemeath"].weapon_name, "永远的启明星");

    // Verify ZERO H5 calls were attempted for this App session
    let seen = seen_sources.lock().unwrap().clone();
    assert!(seen.iter().all(|(_, s)| s == "ios"), "expected all calls to use source=ios, got: {seen:?}");
}

// ============================================================================
// Suite 11: Round 1 Audit Regressions (RFC-4180, Mobile Norm, OCR BOM, WebDAV Redirect, .part Cleanup)
// ============================================================================

#[tokio::test]
async fn prop_11_round1_audit_regressions() {
    use crate::connectors::backup_sync::{
        decrypt_backup_bundle, encrypt_backup_bundle_with_iters, webdav_download_unchecked,
        webdav_upload_unchecked,
    };
    use crate::connectors::echo_ocr::{ocr_echo_from_image, parse_echo_ocr_text};
    use crate::connectors::kuro_bbs::normalize_cn_mobile;
    use std::sync::Mutex;

    // 1. RFC-4180 multi-line quoted CSV (embedded \r\n, \n, escaped "") + dynamic APP_EXPORT_VERSION
    let io = UniversalIOConnector;
    let multiline_csv = "\u{feff}id,cardPoolType,name,resourceType,qualityLevel,count,time\r\n\"id,1\r\nline2\",\"1\",\"今汐 \"\"龙女\"\"\n专武\",角色,5,1,\"2026-01-01 12:00:00\"\r\n\"id_2\",\"2\",\"时和岁稔\",武器,5,1,\"2026-01-01 12:01:00\"";
    let parsed_csv = io.parse_import_text(multiline_csv, Some("multiline.csv")).expect("multiline RFC-4180 CSV failed");
    assert_eq!(parsed_csv.records.len(), 2, "embedded newline split a quoted CSV record!");
    assert_eq!(parsed_csv.records[0].id, "id,1\r\nline2");
    assert_eq!(parsed_csv.records[0].name, "今汐 \"龙女\"\n专武");
    assert_eq!(parsed_csv.records[1].name, "时和岁稔");

    let sample_prof = UidProfile {
        uid: "108880001".into(),
        label: "VerCheck".into(),
        region: ServerRegion::Cn,
        is_demo: Some(false),
        created_at: "2026-01-01T00:00:00Z".into(),
        updated_at: "2026-01-01T00:00:00Z".into(),
        records: parsed_csv.records.clone(),
        echo_inventory: Vec::new(),
        builds: HashMap::new(),
        planner_draft: None,
        kuro_widget: None,
        synced_resonators: None,
    };
    let (wwgf_json, _) = io.serialize_export(&sample_prof, ExportFormat::Wwgf);
    assert!(wwgf_json.contains(env!("CARGO_PKG_VERSION")), "stale APP_EXPORT_VERSION in WWGF!");

    // 2. GameUserSettings.ini rejects NaN / Infinity floats cleanly
    let ini = LocalGameConnector.parse_game_user_settings_ini(
        "[ScalabilityGroups]\nFrameRateLimit=NaN\nsg.ShadowQuality=Infinity\nResolutionSizeX=2560\nResolutionSizeY=1440\n",
        None,
    );
    assert!(ini.frame_rate_limit.is_none());
    assert!(ini.shadow_quality.is_none());
    assert_eq!(ini.resolution_x, Some(2560));

    // 3. KuroBBS mobile normalization, uncataloged-only count accuracy, and App session skips wasted H5 calculator calls
    assert_eq!(normalize_cn_mobile("+86 138-0013-8000").as_deref(), Some("13800138000"));
    assert_eq!(normalize_cn_mobile("8613800138000").as_deref(), Some("13800138000"));
    assert_eq!(normalize_cn_mobile(" (138) 0013 8000 ").as_deref(), Some("13800138000"));
    assert!(normalize_cn_mobile("23800138000").is_none());
    assert!(normalize_cn_mobile("12345").is_none());

    let uncat_only = KuroBbsConnector.parse_kuro_payload(&json!({
        "roleList": [
            { "roleName": "未来新角色A", "level": 90, "echoes": [] },
            { "roleName": "未来新角色B", "level": 80, "echoes": [] }
        ]
    }));
    assert!(uncat_only.success);
    assert!(uncat_only.message.contains("2 位共鸣者"), "uncataloged-only message wrong: {}", uncat_only.message);

    // App session receiving 220 on roleData must NOT hit /aki/calculator/*
    let tmp_app = TempDirGuard::new("kuro_app_no_h5_waste");
    let vault_app = CredentialVault::new(tmp_app.path().to_path_buf());
    vault_app
        .save_kuro_session_with_source("app_token_expired_1234567890", None, Some("108880001"), Some("7788"), None, Some("ios"))
        .unwrap();
    let hit_calc = Arc::new(Mutex::new(false));
    let hit_calc_c = Arc::clone(&hit_calc);
    let (app_url, app_h) = spawn_mock_server(move |req| {
        if req.path.contains("/aki/calculator/") {
            *hit_calc_c.lock().unwrap() = true;
        }
        if req.path.contains("/user/role/findRoleList") {
            return MockHttpResponse::json(200, &json!({ "code": 200, "data": [{ "gameId": 3, "roleId": "108880001", "userId": "7788", "serverId": "76402e5b20be2c39f095a152090afddc" }] }));
        }
        MockHttpResponse::json(200, &json!({ "code": 220, "msg": "登录已过期" }))
    })
    .await;
    let http = HttpClients::new();
    let app_fail = KuroBbsConnector.sync_resonators_with_base(&http, &vault_app, None, &app_url).await;
    app_h.abort();
    assert!(!app_fail.success);
    assert!(!*hit_calc.lock().unwrap(), "App session wasted requests on H5 calculator endpoint!");

    // 4. OCR strips UTF-8 BOM + NUL bytes and rejects missing / empty image files safely
    let bom_ocr = parse_echo_ocr_text("\u{feff}角\0\nCOST 4\n+25\n暴击 22.0%\n");
    assert_eq!(bom_ocr.echo.name, "角");
    assert_eq!(bom_ocr.echo.cost, 4);
    assert_eq!(bom_ocr.echo.main_stat_key, "crit_rate");

    let tmp_ocr = TempDirGuard::new("ocr_edge");
    assert!(!ocr_echo_from_image(&tmp_ocr.path().join("missing.png")).success);
    let empty_png = tmp_ocr.path().join("empty.png");
    fs::write(&empty_png, b"").unwrap();
    assert!(!ocr_echo_from_image(&empty_png).success);

    // 5. Encrypted backup rejects crafted oversized salt/nonce base64 BEFORE decode + strips nested secrets in arrays
    let bad_env = json!({
        "format": "solis-encrypted-backup",
        "version": 1,
        "kdf": "pbkdf2-hmac-sha256",
        "iterations": 120000,
        "saltB64": "A".repeat(1024),
        "nonceB64": "B".repeat(16),
        "ciphertextB64": "AAAA"
    });
    assert!(decrypt_backup_bundle(&bad_env.to_string(), "pass").is_err());

    let nested_secrets = json!({
        "profiles": [{ "uid": "101", "nestedArr": [{ "kuroBbsToken": "leak1", "webdavPassword": "leak2", "ok": 42 }] }]
    });
    let enc_nested = encrypt_backup_bundle_with_iters(&nested_secrets, "pass123", 10_000).unwrap();
    let dec_nested = decrypt_backup_bundle(&enc_nested, "pass123").unwrap();
    let inner_obj = &dec_nested["profiles"][0]["nestedArr"][0];
    assert_eq!(inner_obj["ok"], 42);
    assert!(inner_obj.get("kuroBbsToken").is_none());
    assert!(inner_obj.get("webdavPassword").is_none());

    // 6. WebDAV strictly blocks cross-host redirects (prevents Basic Auth credential leakage!)
    let (redir_url, redir_h) = spawn_mock_server(|_req| MockHttpResponse {
        status: 302,
        content_type: "text/plain".into(),
        extra_headers: vec![("Location".into(), "http://evil.invalid/steal".into())],
        body: Vec::new(),
    })
    .await;
    let dl_redir = webdav_download_unchecked(&http, &format!("{redir_url}/dav/"), "u", "p").await;
    let ul_redir = webdav_upload_unchecked(&http, &format!("{redir_url}/dav/"), "u", "p", "{}".into()).await;
    redir_h.abort();
    assert!(dl_redir.is_err(), "cross-host WebDAV GET redirect was NOT blocked!");
    assert!(ul_redir.is_err(), "cross-host WebDAV PUT redirect was NOT blocked!");

    // 7. Updater SHA-256 mismatch leaves ZERO .exe or .part files behind
    let tmp_upd = TempDirGuard::new("upd_part_cleanup");
    let (upd_url, upd_h) = spawn_mock_server(|_req| MockHttpResponse {
        status: 200,
        content_type: "application/octet-stream".into(),
        extra_headers: Vec::new(),
        body: b"tampered-installer-bytes".to_vec(),
    })
    .await;
    let upd = GitHubUpdateConnector::with_api_base("1.0.0", "owner/repo", &upd_url);
    let res_bad_sha = upd
        .download_update_for_test(
            &http,
            &format!("{upd_url}/WuWa.exe"),
            "WuWa.exe",
            Some(&"0".repeat(64)),
            tmp_upd.path(),
            |_| {},
        )
        .await;
    upd_h.abort();
    assert!(!res_bad_sha.success);
    assert!(!tmp_upd.path().join("WuWa.exe").exists(), "bad .exe left behind!");
    assert!(!tmp_upd.path().join("WuWa.exe.part").exists(), "bad .part left behind!");
}
