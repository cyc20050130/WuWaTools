import type {
  AppearanceSettings,
  GameEnvironmentSnapshot,
  GameInstallInfo,
  HotRulesBundle,
  ImportProgressEvent,
  ImportResult,
  KuroBbsStatus,
  KuroWidgetSummary,
  ProfileSummary,
  ResonatorArtEntry,
  ResonatorArtMap,
  SnapshotMeta,
  UidProfile
} from '../shared/types/domain'
import type { ConnectorDescriptor } from '../main/connectors/types'
import type { KuroSyncResult } from '../main/connectors/kuroBbsConnector'
import type { ExportFormat } from '../main/connectors/universalIOConnector'
import type {
  GitHubReleaseInfo,
  UpdateDownloadProgress
} from '../main/connectors/updateConnector'

export interface SolisApi {
  windowMinimize: () => Promise<void>
  windowMaximize: () => Promise<boolean>
  windowClose: () => Promise<void>

  listConnectors: () => Promise<ConnectorDescriptor[]>

  listProfiles: () => Promise<{ activeUid: string; profiles: ProfileSummary[] }>
  getProfile: (uid?: string) => Promise<UidProfile | null>
  switchProfile: (uid: string) => Promise<UidProfile | null>
  saveProfile: (
    profile: UidProfile,
    createSnapshot?: boolean,
    reason?: string
  ) => Promise<{ profile: UidProfile | null; snapshot: SnapshotMeta | null }>
  createProfile: (params: {
    uid: string
    label: string
    region: 'cn' | 'global'
  }) => Promise<UidProfile>
  deleteProfile: (uid: string) => Promise<{ ok: boolean; activeUid: string }>
  clearDemoProfiles: () => Promise<{
    removed: number
    activeUid: string
    profiles: ProfileSummary[]
  }>

  listSnapshots: (uid: string) => Promise<SnapshotMeta[]>
  createSnapshot: (uid: string, reason: string) => Promise<SnapshotMeta | null>
  restoreSnapshot: (uid: string, snapshotId: string) => Promise<UidProfile | null>

  getAppearance: () => Promise<AppearanceSettings>
  saveAppearance: (settings: AppearanceSettings) => Promise<AppearanceSettings>
  pickWallpaper: () => Promise<string | null>

  getHotRules: () => Promise<HotRulesBundle>
  saveHotRules: (bundle: HotRulesBundle) => Promise<HotRulesBundle>
  importHotRulesFile: () => Promise<HotRulesBundle | null>

  discoverGameInstalls: () => Promise<GameInstallInfo[]>
  pickGameDirectory: () => Promise<GameInstallInfo | null>
  readGameEnvironment: (
    installPath: string,
    region?: 'cn' | 'global'
  ) => Promise<GameEnvironmentSnapshot>
  openFolder: (folderPath: string) => Promise<boolean>
  fetchGachaByUrl: (rawUrl: string) => Promise<ImportResult>
  onImportProgress: (callback: (ev: ImportProgressEvent) => void) => () => void

  setClipboardWatch: (enabled: boolean) => Promise<boolean>
  onClipboardUrlDetected: (
    callback: (data: { rawUrl: string; uid: string; region: 'cn' | 'global' }) => void
  ) => () => void

  importGachaText: (params: {
    text: string
    fileName?: string
    targetUid?: string
  }) => Promise<ImportResult>
  openImportDialog: (targetUid?: string) => Promise<ImportResult>
  exportGacha: (
    uid: string,
    format: ExportFormat
  ) => Promise<{ success: boolean; filePath?: string; message: string }>
  savePngDataUrl: (
    dataUrl: string,
    defaultName: string
  ) => Promise<{ success: boolean; filePath?: string; message: string }>
  copyPngToClipboard: (dataUrl: string) => Promise<boolean>

  getKuroStatus: () => Promise<KuroBbsStatus>
  saveKuroToken: (params: {
    token: string
    devCode?: string
    uid?: string
  }) => Promise<KuroBbsStatus>
  clearKuroToken: () => Promise<KuroBbsStatus>
  fetchKuroWidget: (
    uid?: string
  ) => Promise<{
    success: boolean
    message: string
    uid?: string
    profileCreated?: boolean
    widget?: KuroWidgetSummary
  }>
  importKuroWidgetJson: (
    uid: string,
    jsonText: string
  ) => Promise<{ success: boolean; uid?: string; message: string; widget?: KuroWidgetSummary }>
  openKuroLoginWindow: (
    uid?: string
  ) => Promise<{ success: boolean; message: string; hasToken?: boolean }>
  syncKuroResonators: (uid?: string) => Promise<KuroSyncResult>
  importKuroJsonPayload: (uid: string, jsonText: string) => Promise<KuroSyncResult>

  getAllResonatorArt: () => Promise<ResonatorArtMap>
  importArtFromPixivOrUrl: (params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    input: string
  }) => Promise<{ success: boolean; message: string; entry?: ResonatorArtEntry }>
  pickLocalCharacterArt: (params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
  }) => Promise<{ success: boolean; message: string; entry?: ResonatorArtEntry }>
  clearResonatorArt: (
    resonatorId: string,
    slot?: 'avatar' | 'splash'
  ) => Promise<ResonatorArtMap>
  checkForUpdates: () => Promise<GitHubReleaseInfo>
  downloadAndInstallUpdate: (
    downloadUrl: string,
    assetName: string
  ) => Promise<{ success: boolean; filePath?: string; message: string }>
  onUpdateProgress: (callback: (p: UpdateDownloadProgress) => void) => () => void
  openExternalUrl: (url: string) => Promise<boolean>
}

declare global {
  interface Window {
    solisApi?: SolisApi
  }
}
