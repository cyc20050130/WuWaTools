import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppearanceSettings,
  HotRulesBundle,
  ImportProgressEvent,
  UidProfile
} from '../shared/types/domain'
import type { ExportFormat } from '../main/connectors/universalIOConnector'
import type { UpdateDownloadProgress } from '../main/connectors/updateConnector'

const solisApi = {
  // Window controls
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),

  // Connectors metadata
  listConnectors: () => ipcRenderer.invoke('connectors:list'),

  // Profiles & Snapshots
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  getProfile: (uid?: string) => ipcRenderer.invoke('profiles:get', uid),
  switchProfile: (uid: string) => ipcRenderer.invoke('profiles:switch', uid),
  saveProfile: (profile: UidProfile, createSnapshot = false, reason?: string) =>
    ipcRenderer.invoke('profiles:save', profile, createSnapshot, reason),
  createProfile: (params: { uid: string; label: string; region: 'cn' | 'global' }) =>
    ipcRenderer.invoke('profiles:create', params),
  deleteProfile: (uid: string) => ipcRenderer.invoke('profiles:delete', uid),
  clearDemoProfiles: () => ipcRenderer.invoke('profiles:clearDemos'),

  listSnapshots: (uid: string) => ipcRenderer.invoke('snapshots:list', uid),
  createSnapshot: (uid: string, reason: string) =>
    ipcRenderer.invoke('snapshots:create', uid, reason),
  restoreSnapshot: (uid: string, snapshotId: string) =>
    ipcRenderer.invoke('snapshots:restore', uid, snapshotId),

  // Appearance
  getAppearance: () => ipcRenderer.invoke('appearance:get'),
  saveAppearance: (settings: AppearanceSettings) => ipcRenderer.invoke('appearance:save', settings),
  pickWallpaper: () => ipcRenderer.invoke('appearance:pickWallpaper'),

  // Hot Rules
  getHotRules: () => ipcRenderer.invoke('rules:get'),
  saveHotRules: (bundle: HotRulesBundle) => ipcRenderer.invoke('rules:save', bundle),
  importHotRulesFile: () => ipcRenderer.invoke('rules:importFile'),

  // Local Game & Gacha API
  discoverGameInstalls: () => ipcRenderer.invoke('game:discover'),
  pickGameDirectory: () => ipcRenderer.invoke('game:pickDirectory'),
  readGameEnvironment: (installPath: string, region?: 'cn' | 'global') =>
    ipcRenderer.invoke('game:readEnvironment', installPath, region),
  openFolder: (folderPath: string) => ipcRenderer.invoke('game:openFolder', folderPath),
  fetchGachaByUrl: (rawUrl: string) => ipcRenderer.invoke('gacha:fetchByUrl', rawUrl),
  onImportProgress: (callback: (ev: ImportProgressEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: ImportProgressEvent) => callback(data)
    ipcRenderer.on('import:progress', listener)
    return () => ipcRenderer.removeListener('import:progress', listener)
  },

  // Clipboard watcher
  setClipboardWatch: (enabled: boolean) => ipcRenderer.invoke('clipboard:watch', enabled),
  onClipboardUrlDetected: (
    callback: (data: { rawUrl: string; uid: string; region: 'cn' | 'global' }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      data: { rawUrl: string; uid: string; region: 'cn' | 'global' }
    ) => callback(data)
    ipcRenderer.on('clipboard:urlDetected', listener)
    return () => ipcRenderer.removeListener('clipboard:urlDetected', listener)
  },

  // Universal IO
  importGachaText: (params: { text: string; fileName?: string; targetUid?: string }) =>
    ipcRenderer.invoke('io:importText', params),
  openImportDialog: (targetUid?: string) => ipcRenderer.invoke('io:openImportDialog', targetUid),
  exportGacha: (uid: string, format: ExportFormat) =>
    ipcRenderer.invoke('io:exportGacha', uid, format),
  savePngDataUrl: (dataUrl: string, defaultName: string) =>
    ipcRenderer.invoke('io:savePngDataUrl', dataUrl, defaultName),
  copyPngToClipboard: (dataUrl: string) => ipcRenderer.invoke('io:copyPngToClipboard', dataUrl),

  // KuroBBS
  getKuroStatus: () => ipcRenderer.invoke('kuro:status'),
  saveKuroToken: (params: { token: string; devCode?: string; uid?: string }) =>
    ipcRenderer.invoke('kuro:saveToken', params),
  clearKuroToken: () => ipcRenderer.invoke('kuro:clearToken'),
  fetchKuroWidget: (uid?: string) => ipcRenderer.invoke('kuro:fetchWidget', uid),
  importKuroWidgetJson: (uid: string, jsonText: string) =>
    ipcRenderer.invoke('kuro:importWidgetJson', uid, jsonText),
  openKuroLoginWindow: (uid?: string) => ipcRenderer.invoke('kuro:openLoginWindow', uid),
  syncKuroResonators: (uid?: string) => ipcRenderer.invoke('kuro:syncResonators', uid),
  importKuroJsonPayload: (uid: string, jsonText: string) =>
    ipcRenderer.invoke('kuro:importJsonPayload', uid, jsonText),

  // Local Art Cache & Pixiv Importer
  getAllResonatorArt: () => ipcRenderer.invoke('art:getAll'),
  importArtFromPixivOrUrl: (params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    input: string
  }) => ipcRenderer.invoke('art:importPixivOrUrl', params),
  pickLocalCharacterArt: (params: { resonatorId: string; slot: 'avatar' | 'splash' }) =>
    ipcRenderer.invoke('art:pickLocalFile', params),
  clearResonatorArt: (resonatorId: string, slot?: 'avatar' | 'splash') =>
    ipcRenderer.invoke('art:clear', resonatorId, slot),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string) =>
    ipcRenderer.invoke('updater:downloadAndInstall', downloadUrl, assetName),
  onUpdateProgress: (callback: (p: UpdateDownloadProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: UpdateDownloadProgress) =>
      callback(data)
    ipcRenderer.on('updater:progress', listener)
    return () => ipcRenderer.removeListener('updater:progress', listener)
  },
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:openExternal', url)
}

export type SolisApi = typeof solisApi

contextBridge.exposeInMainWorld('solisApi', solisApi)
