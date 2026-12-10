import { contextBridge, ipcRenderer } from 'electron'
import type { AppearanceSettings, HotRulesBundle, ImportProgressEvent, UidProfile } from '../shared/types/domain'
import type { ExportFormat } from '../main/connectors/universalIOConnector'
import type { UpdateDownloadProgress } from '../main/connectors/updateConnector'

const onChannel = <T>(channel: string, cb: (data: T) => void) => {
  const listener = (_ev: Electron.IpcRendererEvent, data: T) => cb(data)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const solisApi = {
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  listConnectors: () => ipcRenderer.invoke('connectors:list'),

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
  createSnapshot: (uid: string, reason: string) => ipcRenderer.invoke('snapshots:create', uid, reason),
  restoreSnapshot: (uid: string, snapshotId: string) => ipcRenderer.invoke('snapshots:restore', uid, snapshotId),

  getAppearance: () => ipcRenderer.invoke('appearance:get'),
  saveAppearance: (settings: AppearanceSettings) => ipcRenderer.invoke('appearance:save', settings),
  pickWallpaper: () => ipcRenderer.invoke('appearance:pickWallpaper'),

  getHotRules: () => ipcRenderer.invoke('rules:get'),
  saveHotRules: (bundle: HotRulesBundle) => ipcRenderer.invoke('rules:save', bundle),
  importHotRulesFile: () => ipcRenderer.invoke('rules:importFile'),

  discoverGameInstalls: () => ipcRenderer.invoke('game:discover'),
  pickGameDirectory: () => ipcRenderer.invoke('game:pickDirectory'),
  readGameEnvironment: (installPath: string, region?: 'cn' | 'global') =>
    ipcRenderer.invoke('game:readEnvironment', installPath, region),
  openFolder: (folderPath: string) => ipcRenderer.invoke('game:openFolder', folderPath),
  fetchGachaByUrl: (rawUrl: string) => ipcRenderer.invoke('gacha:fetchByUrl', rawUrl),
  onImportProgress: (cb: (ev: ImportProgressEvent) => void) => onChannel('import:progress', cb),

  setClipboardWatch: (enabled: boolean) => ipcRenderer.invoke('clipboard:watch', enabled),
  onClipboardUrlDetected: (cb: (d: { rawUrl: string; uid: string; region: 'cn' | 'global' }) => void) =>
    onChannel('clipboard:urlDetected', cb),

  importGachaText: (params: { text: string; fileName?: string; targetUid?: string }) =>
    ipcRenderer.invoke('io:importText', params),
  openImportDialog: (targetUid?: string) => ipcRenderer.invoke('io:openImportDialog', targetUid),
  exportGacha: (uid: string, format: ExportFormat) => ipcRenderer.invoke('io:exportGacha', uid, format),
  savePngDataUrl: (dataUrl: string, defaultName: string) =>
    ipcRenderer.invoke('io:savePngDataUrl', dataUrl, defaultName),
  copyPngToClipboard: (dataUrl: string) => ipcRenderer.invoke('io:copyPngToClipboard', dataUrl),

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

  getAllResonatorArt: () => ipcRenderer.invoke('art:getAll'),
  importArtFromPixivOrUrl: (params: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }) =>
    ipcRenderer.invoke('art:importPixivOrUrl', params),
  pickLocalCharacterArt: (params: { resonatorId: string; slot: 'avatar' | 'splash' }) =>
    ipcRenderer.invoke('art:pickLocalFile', params),
  clearResonatorArt: (resonatorId: string, slot?: 'avatar' | 'splash') =>
    ipcRenderer.invoke('art:clear', resonatorId, slot),

  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string) =>
    ipcRenderer.invoke('updater:downloadAndInstall', downloadUrl, assetName),
  onUpdateProgress: (cb: (p: UpdateDownloadProgress) => void) => onChannel('updater:progress', cb),
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:openExternal', url)
}

export type SolisApi = typeof solisApi
contextBridge.exposeInMainWorld('solisApi', solisApi)
