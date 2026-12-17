pub mod commands;
pub mod connectors;
pub mod http;
pub mod models;
pub mod storage;
#[cfg(test)]
mod proptests;

use commands::AppState;
use connectors::catalog::CatalogStore;
use http::HttpClients;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use storage::{ArtCache, CredentialVault, ProfileStore};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

const DEFAULT_REPO_SLUG: &str = "cyc20050130/WuWaTools";
const WAVEPLATE_NOTIFY_COOLDOWN: Duration = Duration::from_secs(4 * 3600);

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn project_waveplates(widget: &models::KuroWidgetSummary) -> u32 {
    let max_wp = if widget.waveplates_max == 0 { 240 } else { widget.waveplates_max };
    let cur = widget.waveplates_current.min(max_wp);
    let elapsed_min = chrono::DateTime::parse_from_rfc3339(&widget.synced_at)
        .map(|dt| (chrono::Utc::now() - dt.with_timezone(&chrono::Utc)).num_minutes().max(0) as u64)
        .unwrap_or(0);
    let gained = u32::try_from(elapsed_min / 6).unwrap_or(u32::MAX);
    cur.saturating_add(gained).min(max_wp)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let base_dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("solis-data");
            let store = Arc::new(ProfileStore::new_with_migration(base_dir.clone(), true));
            let catalog = Arc::new(CatalogStore::new(base_dir.clone()));
            CatalogStore::register_global(&catalog);
            app.manage(AppState {
                store: Arc::clone(&store),
                vault: Arc::new(CredentialVault::new(base_dir.clone())),
                art_cache: Arc::new(ArtCache::new(base_dir.clone())),
                catalog,
                http: Arc::new(HttpClients::new()),
                data_dir: base_dir,
                clipboard_task: Mutex::new(None),
                app_version: app.package_info().version.to_string(),
                repo_slug: DEFAULT_REPO_SLUG.to_string(),
            });

            // Native Windows System Tray (小爱 icon)
            if let (Ok(show_i), Ok(quit_i)) = (
                MenuItem::with_id(app, "show", "显示 WuWa Tools", true, None::<&str>),
                MenuItem::with_id(app, "quit", "完全退出", true, None::<&str>),
            ) {
                if let Ok(tray_menu) = Menu::with_items(app, &[&show_i, &quit_i]) {
                    let mut tray_builder = TrayIconBuilder::with_id("solis-tray")
                        .tooltip("WuWa Tools · 鸣潮工坊")
                        .menu(&tray_menu)
                        .show_menu_on_left_click(false)
                        .on_menu_event(|app, event| match event.id.as_ref() {
                            "show" => show_main_window(app),
                            "quit" => app.exit(0),
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                show_main_window(tray.app_handle());
                            }
                        });
                    if let Some(icon) = app.default_window_icon().cloned() {
                        tray_builder = tray_builder.icon(icon);
                    }
                    let _ = tray_builder.build(app);
                }
            }

            // Lightweight background Waveplate overflow monitor (checks every 300s, throttled 4h/UID)
            let store_bg = Arc::clone(&store);
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(15)).await;
                let mut ticker = tokio::time::interval(Duration::from_secs(300));
                ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                let mut last_notified: HashMap<String, Instant> = HashMap::new();
                loop {
                    ticker.tick().await;
                    let now = Instant::now();
                    last_notified.retain(|_, t| now.duration_since(*t) < WAVEPLATE_NOTIFY_COOLDOWN);
                    let appearance = store_bg.get_appearance();
                    if appearance.waveplate_notify != Some(true) { continue; }
                    let active_uid = store_bg.get_active_uid();
                    if active_uid.is_empty() { continue; }
                    let Some(profile) = store_bg.get_profile_arc(&active_uid) else { continue; };
                    let Some(widget) = profile.kuro_widget.as_ref() else { continue; };
                    let max_wp = if widget.waveplates_max == 0 { 240 } else { widget.waveplates_max };
                    let threshold = appearance.waveplate_threshold.unwrap_or(220).clamp(160.min(max_wp), max_wp);
                    let projected = project_waveplates(widget);
                    if projected < threshold { continue; }
                    if last_notified.contains_key(&active_uid) { continue; }
                    last_notified.insert(active_uid, now);
                    let body = format!("当前预估结晶波片已达 {projected}/{max_wp}（阈值 {threshold}），请及时上线消耗避免溢出！");
                    let _ = tokio::task::spawn_blocking(move || {
                        let _ = connectors::backup_sync::send_windows_toast("WuWa Tools · 结晶波片即将溢出", &body);
                    }).await;
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if let Some(state) = window.try_state::<AppState>() {
                        if state.store.get_appearance().minimize_to_tray == Some(true) {
                            api.prevent_close();
                            let _ = window.hide();
                        }
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_connectors,
            commands::list_profiles, commands::get_profile, commands::switch_profile,
            commands::save_profile, commands::create_profile, commands::delete_profile, commands::clear_demo_profiles,
            commands::list_snapshots, commands::create_snapshot, commands::restore_snapshot,
            commands::get_appearance, commands::save_appearance, commands::pick_wallpaper,
            commands::get_hot_rules, commands::save_hot_rules, commands::import_hot_rules_file,
            commands::get_catalog_override, commands::sync_remote_catalog,
            commands::discover_game_installs, commands::pick_game_directory, commands::read_game_environment,
            commands::open_folder, commands::fetch_gacha_by_url, commands::set_clipboard_watch,
            commands::import_gacha_text, commands::open_import_dialog, commands::export_gacha,
            commands::save_png_data_url, commands::copy_png_to_clipboard,
            commands::get_kuro_status, commands::save_kuro_token, commands::clear_kuro_token,
            commands::send_kuro_sms_code, commands::login_kuro_sms_code,
            commands::fetch_kuro_widget, commands::import_kuro_widget_json, commands::open_kuro_login_window,
            commands::sync_kuro_resonators, commands::import_kuro_json_payload, commands::ocr_echo_screenshot,
            commands::get_all_resonator_art, commands::import_art_from_pixiv_or_url,
            commands::pick_local_character_art, commands::clear_resonator_art,
            commands::check_for_updates, commands::download_and_install_update, commands::open_external_url,
            commands::export_encrypted_backup, commands::import_encrypted_backup,
            commands::get_webdav_status, commands::save_webdav_config, commands::sync_webdav,
            commands::test_waveplate_notification,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WuWa Tools Tauri application");
}
