import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { SolisApi } from '@shared/types/domain'

function subscribeEvent<T>(eventName: string, cb: (payload: T) => void): () => void {
  let cancelled = false
  let unlistenFn: (() => void) | null = null
  void listen<T>(eventName, (ev) => {
    if (!cancelled) cb(ev.payload)
  }).then((fn) => {
    if (cancelled) fn()
    else unlistenFn = fn
  })
  return () => {
    cancelled = true
    unlistenFn?.()
    unlistenFn = null
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
}

export function installTauriSolisApi(): void {
  if (!isTauriRuntime() || window.solisApi) return

  const api: SolisApi = {
    windowMinimize: () => getCurrentWindow().minimize(),
    windowMaximize: async () => {
      const win = getCurrentWindow()
      if (await win.isMaximized()) {
        await win.unmaximize()
        return false
      }
      await win.maximize()
      return true
    },
    windowClose: () => getCurrentWindow().close(),

    listConnectors: () => invoke('list_connectors'),

    listProfiles: () => invoke('list_profiles'),
    getProfile: (uid) => invoke('get_profile', { uid }),
    switchProfile: (uid) => invoke('switch_profile', { uid }),
    saveProfile: (profile, createSnapshot, reason) => invoke('save_profile', { profile, createSnapshot, reason }),
    createProfile: (params) => invoke('create_profile', params),
    deleteProfile: (uid) => invoke('delete_profile', { uid }),
    clearDemoProfiles: () => invoke('clear_demo_profiles'),

    listSnapshots: (uid) => invoke('list_snapshots', { uid }),
    createSnapshot: (uid, reason) => invoke('create_snapshot', { uid, reason }),
    restoreSnapshot: (uid, snapshotId) => invoke('restore_snapshot', { uid, snapshotId }),

    getAppearance: () => invoke('get_appearance'),
    saveAppearance: (settings) => invoke('save_appearance', { settings }),
    pickWallpaper: () => invoke('pick_wallpaper'),

    getHotRules: () => invoke('get_hot_rules'),
    saveHotRules: (bundle) => invoke('save_hot_rules', { bundle }),
    importHotRulesFile: () => invoke('import_hot_rules_file'),
    getCatalogOverride: () => invoke('get_catalog_override'),
    syncRemoteCatalog: (customUrl) => invoke('sync_remote_catalog', { customUrl }),

    discoverGameInstalls: () => invoke('discover_game_installs'),
    pickGameDirectory: () => invoke('pick_game_directory'),
    readGameEnvironment: (installPath, region) => invoke('read_game_environment', { installPath, region }),
    openFolder: (folderPath) => invoke('open_folder', { folderPath }),
    fetchGachaByUrl: (rawUrl) => invoke('fetch_gacha_by_url', { rawUrl }),
    onImportProgress: (cb) => subscribeEvent('import:progress', cb),

    setClipboardWatch: (enabled) => invoke('set_clipboard_watch', { enabled }),
    onClipboardUrlDetected: (cb) => subscribeEvent('clipboard:urlDetected', cb),

    importGachaText: (params) => invoke('import_gacha_text', params),
    openImportDialog: (targetUid) => invoke('open_import_dialog', { targetUid }),
    exportGacha: (uid, format) => invoke('export_gacha', { uid, format }),
    savePngDataUrl: (dataUrl, defaultName) => invoke('save_png_data_url', { dataUrl, defaultName }),
    copyPngToClipboard: (dataUrl) => invoke('copy_png_to_clipboard', { dataUrl }),

    getKuroStatus: () => invoke('get_kuro_status'),
    saveKuroToken: (params) => invoke('save_kuro_token', params),
    clearKuroToken: () => invoke('clear_kuro_token'),
    fetchKuroWidget: (uid) => invoke('fetch_kuro_widget', { uid }),
    importKuroWidgetJson: (uid, jsonText) => invoke('import_kuro_widget_json', { uid, jsonText }),
    openKuroLoginWindow: (uid) => invoke('open_kuro_login_window', { uid }),
    sendKuroSmsCode: (mobile, devCode) => invoke('send_kuro_sms_code', { mobile, devCode }),
    loginKuroSmsCode: ({ mobile, code, devCode, uid }) => invoke('login_kuro_sms_code', { mobile, code, devCode, uid }),
    syncKuroResonators: (uid) => invoke('sync_kuro_resonators', { uid }),
    importKuroJsonPayload: (uid, jsonText) => invoke('import_kuro_json_payload', { uid, jsonText }),

    getAllResonatorArt: () => invoke('get_all_resonator_art'),
    importArtFromPixivOrUrl: (params) => invoke('import_art_from_pixiv_or_url', params),
    pickLocalCharacterArt: (params) => invoke('pick_local_character_art', params),
    clearResonatorArt: (resonatorId, slot) => invoke('clear_resonator_art', { resonatorId, slot }),
    ocrEchoScreenshot: () => invoke('ocr_echo_screenshot'),

    checkForUpdates: () => invoke('check_for_updates'),
    downloadAndInstallUpdate: (downloadUrl, assetName, expectedSha256) =>
      invoke('download_and_install_update', { downloadUrl, assetName, expectedSha256 }),
    onUpdateProgress: (cb) => subscribeEvent('updater:progress', cb),
    openExternalUrl: (url) => invoke('open_external_url', { url }),

    exportEncryptedBackup: (passphrase) => invoke('export_encrypted_backup', { passphrase }),
    importEncryptedBackup: (passphrase) => invoke('import_encrypted_backup', { passphrase }),
    getWebDavStatus: () => invoke('get_webdav_status'),
    saveWebDavConfig: ({ url, username, password }) => invoke('save_webdav_config', { url, username, password }),
    syncWebDav: ({ direction, passphrase }) => invoke('sync_webdav', { direction, passphrase }),
    testWaveplateNotification: () => invoke('test_waveplate_notification')
  }

  window.solisApi = api
}
