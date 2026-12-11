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
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use storage::{ArtCache, CredentialVault, ProfileStore};
use tauri::Manager;

const DEFAULT_REPO_SLUG: &str = "cyc20050130/WuWaTools";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let base_dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("solis-data");
            let catalog = Arc::new(CatalogStore::new(base_dir.clone()));
            CatalogStore::register_global(&catalog);
            app.manage(AppState {
                store: Arc::new(ProfileStore::new_with_migration(base_dir.clone(), true)),
                vault: Arc::new(CredentialVault::new(base_dir.clone())),
                art_cache: Arc::new(ArtCache::new(base_dir.clone())),
                catalog,
                http: Arc::new(HttpClients::new()),
                data_dir: base_dir,
                clipboard_task: Mutex::new(None),
                app_version: app.package_info().version.to_string(),
                repo_slug: DEFAULT_REPO_SLUG.to_string(),
            });
            Ok(())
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
            commands::fetch_kuro_widget, commands::import_kuro_widget_json, commands::open_kuro_login_window,
            commands::sync_kuro_resonators, commands::import_kuro_json_payload, commands::ocr_echo_screenshot,
            commands::get_all_resonator_art, commands::import_art_from_pixiv_or_url,
            commands::pick_local_character_art, commands::clear_resonator_art,
            commands::check_for_updates, commands::download_and_install_update, commands::open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WuWa Tools Tauri application");
}
