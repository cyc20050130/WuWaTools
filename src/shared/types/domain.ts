export type ServerRegion = 'cn' | 'global'
export type BannerType = '1' | '2' | '3' | '4' | '5' | '6' | '7'
export type ViewTab = 'convene' | 'log' | 'archive' | 'version' | 'echo'
export type ThemeId =
  | 'solis-obsidian' | 'sonar-teal' | 'reverb-gold' | 'void-violet'
  | 'ember-crimson' | 'astral-cobalt' | 'daybreak-light'
export type CornerStyle = 'chamfer' | 'rounded'
export type MotionQuality = 'ultra' | 'balanced' | 'reduced'
export type WuWaElement = 'aero' | 'spectro' | 'havoc' | 'fusion' | 'glacio' | 'electro'
export type WeaponCategory = 'sword' | 'broadblade' | 'pistols' | 'gauntlets' | 'rectifier'
export type PityTier = 'super_lucky' | 'lucky' | 'normal' | 'pity' | 'hard_pity'
export type EchoCost = 4 | 3 | 1
export type EchoGrade = 'ACE' | 'SSS' | 'SS' | 'S' | 'A' | 'B' | 'C'
export type SubstatKey =
  | 'crit_rate' | 'crit_dmg' | 'atk_pct' | 'atk_flat' | 'hp_pct' | 'hp_flat'
  | 'def_pct' | 'def_flat' | 'energy_regen' | 'basic_dmg' | 'heavy_dmg' | 'skill_dmg' | 'liberation_dmg'
export type MainStatKey =
  | 'crit_rate' | 'crit_dmg' | 'atk_pct' | 'hp_pct' | 'def_pct' | 'energy_regen' | 'healing_bonus'
  | 'aero_dmg' | 'spectro_dmg' | 'havoc_dmg' | 'fusion_dmg' | 'glacio_dmg' | 'electro_dmg'
export type EchoWeightConfig = Record<SubstatKey, number>

export interface GachaRecord {
  id: string; cardPoolType: BannerType; resourceId: number; qualityLevel: 3 | 4 | 5
  resourceType: '角色' | '武器'; name: string; count: number; time: string
}

export interface FiveStarPullItem {
  record: GachaRecord; pity: number; tier: PityTier
  isOffBanner: boolean; isGuaranteed: boolean; indexInBanner: number
}

export interface BannerAnalytics {
  bannerType: BannerType; bannerName: string; totalPulls: number; fiveStarCount: number
  fourStarCount: number; currentPity: number; nextGuaranteed: boolean; avgFiveStarPity: number
  win5050Count: number; lose5050Count: number; win5050Rate: number | null; fiveStars: FiveStarPullItem[]
}

export interface DistributionPoint {
  pullRangeLabel: string; pullCenter: number; actualCount: number; actualRate: number; theoreticalRate: number
}

export interface GachaAnalyticsSummary {
  totalPulls: number; fiveStarTotal: number; fiveStarCharCount: number; fiveStarWeaponCount: number
  avgFiveStarPity: number; win5050Rate: number | null; currentLimitedCharPity: number
  nextLimitedCharGuaranteed: boolean; currentLimitedWeaponPity: number
  luckRating: '大欧皇' | '欧皇' | '稳健' | '微非' | '非酋'
  banners: Record<BannerType, BannerAnalytics>; distributionCurve: DistributionPoint[]
}

export interface PlannerInput {
  astrite: number; radiantTide: number; forgingTide: number; afterglowCoral: number
  useCoralForPulls: boolean; daysUntilEnd: number; hasLuniteSub: boolean; hasPodcast: boolean
  towerPeriods: number; eventAstrite: number; currentCharPity: number; isCharGuaranteed: boolean
  currentWeaponPity: number; targetCharCopies: number; targetWeaponCopies: number
}

export interface PlannerCdfPoint { pulls: number; probability: number }

export interface PlannerDPResult {
  totalBudgetPulls: number; currentResourcePulls: number; periodicIncomePulls: number
  targetSuccessProbability: number; p50Pulls: number; p80Pulls: number; p95Pulls: number
  expectedPulls: number; cdfCurve: PlannerCdfPoint[]; computeTimeMs: number
}

export interface EchoSubstat { key: SubstatKey; value: number }

export interface EchoItem {
  id: string; name: string; cost: EchoCost; level: number; sonataSet: string
  mainStatKey: MainStatKey; mainStatValue: number; substats: EchoSubstat[]
  equippedBy?: string; slotIndex?: number; locked?: boolean; note?: string
}

export interface ResonatorMeta {
  id: string; name: string; rarity: 4 | 5; element: WuWaElement; weaponType: WeaponCategory
  isStandard?: boolean; scalingStat: 'atk' | 'hp' | 'def'
  primaryDmgType: 'basic_dmg' | 'heavy_dmg' | 'skill_dmg' | 'liberation_dmg'
  recommendedEr: number; erTarget?: number; critTarget?: { critRate: number; critDmg: number }
  baseCritRate: number; baseCritDmg: number; signatureWeapon?: string
  optimalCostPattern?: '43311' | '44111'; mainStat4?: MainStatKey; mainStat3?: MainStatKey
  defaultSonataSet?: string; recommendedSets: string[]; defaultWeights: EchoWeightConfig; accentColor: string
}

export interface CatalogResonatorEntry extends Omit<ResonatorMeta, 'defaultWeights'> {
  subStatWeights?: Partial<EchoWeightConfig>
  defaultWeights?: EchoWeightConfig
}

export interface CatalogBundle {
  schemaVersion: number; catalogVersion: string; updatedAt: string
  resonators: CatalogResonatorEntry[]; weapons: WeaponMeta[]; sonataSets: string[]; versions: VersionWindow[]
}

export interface RemoteCatalogSyncResult {
  success: boolean; message: string; catalogVersion?: string
  resonatorCount?: number; weaponCount?: number; sonataCount?: number; bundle?: CatalogBundle
}

export interface WeaponMeta {
  id: string; name: string; rarity: 4 | 5; weaponType: WeaponCategory; isStandard?: boolean
  substatKey: 'crit_rate' | 'crit_dmg' | 'atk_pct' | 'energy_regen' | 'hp_pct' | 'def_pct'; substatValue: number
}

export interface ResonatorBuild {
  resonatorId: string; level: number; resonanceChain: number; weaponName: string
  weaponLevel: number; weaponRank: number; weaponCritRateBonus?: number; weaponCritDmgBonus?: number
  weaponErBonus?: number; setCritRateBonus?: number; customWeights?: EchoWeightConfig
  equippedEchoIds: (string | null)[]
}

export interface SubstatEvaluation {
  key: SubstatKey; label: string; value: number; isPercent: boolean; tierIndex: number
  tierCount: number; tierPercent: number; tierLabel: '低档' | '中档' | '高档' | '满档'
  weight: number; score: number
}

export interface EchoItemScore {
  echoId: string; score: number; maxTheoretical: number; percent: number
  grade: EchoGrade; substatDetails: SubstatEvaluation[]; effectiveSubstatCount: number
}

export interface DiagnosticWarning { id: string; severity: 'error' | 'warning' | 'ok'; title: string; detail: string }

export interface BuildScoreReport {
  resonatorId: string; totalScore: number; graduationBenchmark: number; graduationPercent: number
  grade: EchoGrade; gradeTitle: string; totalCost: number
  activeSets: { name: string; count: number; bonus: '5pc' | '2pc' | 'none' }[]
  totalCritRate: number; totalCritDmg: number; totalEnergyRegen: number
  slotScores: (EchoItemScore | null)[]; diagnostics: DiagnosticWarning[]
}

export interface EmbryoTryOnDiff {
  slotIndex: number; currentReport: BuildScoreReport; candidateReport: BuildScoreReport
  deltaScore: number; deltaGraduationPercent: number; deltaCritRate: number
  deltaCritDmg: number; deltaEnergyRegen: number; currentSlotScore: number; candidateSlotScore: number
}

export interface TopEchoRankingItem {
  echo: EchoItem; bestResonatorId: string; bestResonatorName: string
  score: number; grade: EchoGrade; evaluation: EchoItemScore
}

export interface OptimalLoadoutOptions {
  customWeights?: Partial<Record<SubstatKey, number>>
  currentEquippedIds?: (string | null)[]
  preferredSet?: string
  maxCost?: number
  allowEquippedByOthers?: boolean
  weaponName?: string
}

export interface OptimalLoadoutResult {
  resonatorId: string
  selectedEchoes: EchoItem[]
  selectedIds: string[]
  totalCost: number
  activeSets: { name: string; count: number; bonus: '5pc' | '2pc' | 'none' }[]
  setBonusScore: number
  currentScore: number
  optimalScore: number
  scoreDelta: number
  currentDpsIndex: number
  optimalDpsIndex: number
  dpsGainPct: number
  computeTimeMs: number
}

export interface OcrEchoResult {
  success: boolean; message: string; rawText?: string; echo?: EchoItem; confidence?: number
}

export interface VersionBudgetInput {
  existingAstrites: number; existingRadiantTides: number; existingForgingTides: number
  versionDays: number; dailyActivity: boolean; luniteSubscription: boolean; pioneerPodcast: boolean
  towerStars: number; whimperingWastesAstrites: number; eventsAndExplorationAstrites: number
  targetCopies: number; currentPity: number; isGuaranteed: boolean; bannerType: 'character' | 'weapon'
  targetWeaponCopies?: number; currentWeaponPity?: number
}

export interface VersionBudgetBreakdown {
  daily: number; lunite: number; podcast: number; endgame: number; events: number; existing: number
}

export interface VersionBudgetSummary {
  breakdown: VersionBudgetBreakdown
  totalAstrites: number; existingTidePulls: number; astritePulls: number; totalPulls: number
  dpSummary: {
    targetSuccessProbability: number; expectedPulls: number
    p50: number; p80: number; p90: number; p95: number; cdfCurve: PlannerCdfPoint[]
  }
}

export interface SyncedResonatorSummary { id: string; name: string; level: number; chain: number; element: WuWaElement }

export interface UidProfile {
  uid: string; label: string; region: ServerRegion; isDemo?: boolean; createdAt: string; updatedAt: string
  records: GachaRecord[]; echoInventory: EchoItem[]; builds: Record<string, ResonatorBuild>
  plannerDraft?: Partial<PlannerInput>; kuroWidget?: KuroWidgetSummary; syncedResonators?: SyncedResonatorSummary[]
}

export interface ProfileSummary {
  uid: string; label: string; region: ServerRegion; isDemo?: boolean
  totalPulls: number; fiveStarCount: number; echoCount: number; updatedAt: string
}

export interface SnapshotMeta {
  id: string; uid: string; createdAt: string; reason: string; recordCount: number; echoCount: number; sizeBytes: number
}

export interface AppearanceSettings {
  themeId: ThemeId; syncSystemTheme: boolean; cornerStyle: CornerStyle; customAccent: string | null
  wallpaperDataUrl: string | null; glassOpacity: number; glassBlur: number
  motionQuality: MotionQuality; maskUidByDefault: boolean; useWebGLShader?: boolean
  language?: 'zh-CN' | 'en-US'; minimizeToTray?: boolean; waveplateNotify?: boolean; waveplateThreshold?: number
}

export interface GameGraphicsSettings {
  resolutionX?: number; resolutionY?: number; fullscreenMode?: string; frameRateLimit?: number
  vsync?: boolean; dlssEnabled?: boolean; shadowQuality?: string; rawIniPath?: string
}

export interface GameScreenshotItem {
  fileName: string; filePath: string; createdAt: string; sizeBytes: number; thumbnailDataUrl?: string
}

export interface GameEnvironmentSnapshot {
  installPath: string; region: ServerRegion; logPath: string; logSizeBytes: number; logUpdatedAt?: string
  hasGachaUrl: boolean; graphics: GameGraphicsSettings | null; screenshotDir: string
  screenshotCount: number; recentScreenshots: GameScreenshotItem[]
}

export interface KuroWidgetSummary {
  uid: string; roleName: string; serverName: string; unionLevel: number; dataBankLevel: number
  waveplatesCurrent: number; waveplatesMax: number; waveplatesRefreshAt?: string
  crystalSolventCurrent: number; crystalSolventMax: number; dailyActivity: number; dailyActivityMax: number
  towerStars: number; towerStarsMax: number; source: 'kuro-live' | 'kuro-json' | 'demo-preview'; syncedAt: string
}

export interface GameInstallInfo {
  found: boolean; region: ServerRegion; installPath: string; logPath: string
  logUpdatedAt?: string; detectedGachaUrl?: string; source: 'registry' | 'scan' | 'manual'
}

export interface KuroBbsStatus {
  hasToken: boolean; boundUid?: string; lastSyncAt?: string; endpoint: string; note: string
  tokenMode?: 'app' | 'h5'
}

export interface KuroSmsResult {
  success: boolean; needGeeTest: boolean; devCode?: string; message: string
}

export interface ImportProgressEvent {
  stage: 'discovering' | 'fetching' | 'merging' | 'done' | 'error'
  bannerName?: string; fetchedCount: number; message: string
}

export interface ImportResult {
  success: boolean; uid?: string; addedCount: number; totalCount: number; snapshotId?: string; message: string
}

export interface VersionWindow { version: string; title: string; start: string; end: string; featured: string[] }

export interface HotRulesBundle {
  rulesVersion: string; updatedAt: string; versions: VersionWindow[]
  customWeightsOverride: Record<string, Partial<EchoWeightConfig>>
}

export interface ResonatorArtEntry {
  resonatorId: string; avatarDataUrl?: string; splashDataUrl?: string
  artist?: string; pixivId?: string; sourceUrl?: string; updatedAt: string
}

export type ResonatorArtMap = Record<string, ResonatorArtEntry>

export type ConnectorKind = 'local-game' | 'gacha-api' | 'kuro-bbs' | 'universal-io'
export type ExportFormat = 'json' | 'wwgf' | 'uigf_v4' | 'csv'

export interface ConnectorDescriptor {
  id: string; kind: ConnectorKind; name: string; description: string
  regions: ServerRegion[]; readOnly: boolean; capabilities: string[]
}

export interface KuroSyncResult {
  success: boolean; message: string; uid?: string; roleName?: string
  importedEchoes: EchoItem[]; importedBuilds: Record<string, ResonatorBuild>
  syncedResonators?: SyncedResonatorSummary[]; rawRoleCount?: number
}

export interface GitHubReleaseInfo {
  checked: boolean; hasUpdate: boolean; currentVersion: string; latestVersion: string
  releaseName?: string; releaseUrl?: string; downloadUrl?: string; assetName?: string
  assetSize?: number; sha256?: string; publishedAt?: string; notes?: string; repoSlug: string; error?: string
}

export interface UpdateDownloadProgress {
  percent: number; transferred: number; total: number
  status: 'downloading' | 'launching' | 'error'; message?: string
}

export interface SolisFileResult { success: boolean; filePath?: string; message: string }
export interface SolisArtResult { success: boolean; message: string; entry?: ResonatorArtEntry }

export interface WebDavStatus {
  configured: boolean; url?: string; username?: string; lastSyncAt?: string
}

export interface BackupSyncResult {
  success: boolean; message: string; filePath?: string; profileCount?: number
}

export interface SolisApi {
  windowMinimize: () => Promise<void>
  windowMaximize: () => Promise<boolean>
  windowClose: () => Promise<void>
  listConnectors: () => Promise<ConnectorDescriptor[]>

  listProfiles: () => Promise<{ activeUid: string; profiles: ProfileSummary[] }>
  getProfile: (uid?: string) => Promise<UidProfile | null>
  switchProfile: (uid: string) => Promise<UidProfile | null>
  saveProfile: (profile: UidProfile, createSnapshot?: boolean, reason?: string) => Promise<{ profile: UidProfile | null; snapshot: SnapshotMeta | null }>
  createProfile: (params: { uid: string; label: string; region: ServerRegion }) => Promise<UidProfile>
  deleteProfile: (uid: string) => Promise<{ ok: boolean; activeUid: string }>
  clearDemoProfiles: () => Promise<{ removed: number; activeUid: string; profiles: ProfileSummary[] }>

  listSnapshots: (uid: string) => Promise<SnapshotMeta[]>
  createSnapshot: (uid: string, reason: string) => Promise<SnapshotMeta | null>
  restoreSnapshot: (uid: string, snapshotId: string) => Promise<UidProfile | null>

  getAppearance: () => Promise<AppearanceSettings>
  saveAppearance: (settings: AppearanceSettings) => Promise<AppearanceSettings>
  pickWallpaper: () => Promise<string | null>

  getHotRules: () => Promise<HotRulesBundle>
  saveHotRules: (bundle: HotRulesBundle) => Promise<HotRulesBundle>
  importHotRulesFile: () => Promise<HotRulesBundle | null>

  getCatalogOverride: () => Promise<CatalogBundle | null>
  syncRemoteCatalog: (customUrl?: string) => Promise<RemoteCatalogSyncResult>
  ocrEchoScreenshot: () => Promise<OcrEchoResult>

  discoverGameInstalls: () => Promise<GameInstallInfo[]>
  pickGameDirectory: () => Promise<GameInstallInfo | null>
  readGameEnvironment: (installPath: string, region?: ServerRegion) => Promise<GameEnvironmentSnapshot>
  openFolder: (folderPath: string) => Promise<boolean>
  fetchGachaByUrl: (rawUrl: string) => Promise<ImportResult>
  onImportProgress: (callback: (ev: ImportProgressEvent) => void) => () => void

  setClipboardWatch: (enabled: boolean) => Promise<boolean>
  onClipboardUrlDetected: (cb: (data: { rawUrl: string; uid: string; region: ServerRegion }) => void) => () => void

  importGachaText: (params: { text: string; fileName?: string; targetUid?: string }) => Promise<ImportResult>
  openImportDialog: (targetUid?: string) => Promise<ImportResult>
  exportGacha: (uid: string, format: ExportFormat) => Promise<SolisFileResult>
  savePngDataUrl: (dataUrl: string, defaultName: string) => Promise<SolisFileResult>
  copyPngToClipboard: (dataUrl: string) => Promise<boolean>

  getKuroStatus: () => Promise<KuroBbsStatus>
  saveKuroToken: (params: { token: string; devCode?: string; uid?: string }) => Promise<KuroBbsStatus>
  clearKuroToken: () => Promise<KuroBbsStatus>
  fetchKuroWidget: (uid?: string) => Promise<{ success: boolean; message: string; uid?: string; profileCreated?: boolean; widget?: KuroWidgetSummary }>
  importKuroWidgetJson: (uid: string, jsonText: string) => Promise<{ success: boolean; uid?: string; message: string; widget?: KuroWidgetSummary }>
  openKuroLoginWindow: (uid?: string) => Promise<{ success: boolean; message: string; hasToken?: boolean }>
  sendKuroSmsCode: (mobile: string, devCode?: string) => Promise<KuroSmsResult>
  loginKuroSmsCode: (params: { mobile: string; code: string; devCode?: string; uid?: string }) => Promise<{ success: boolean; message: string; hasToken?: boolean }>
  syncKuroResonators: (uid?: string) => Promise<KuroSyncResult>
  importKuroJsonPayload: (uid: string, jsonText: string) => Promise<KuroSyncResult>

  getAllResonatorArt: () => Promise<ResonatorArtMap>
  importArtFromPixivOrUrl: (params: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }) => Promise<SolisArtResult>
  pickLocalCharacterArt: (params: { resonatorId: string; slot: 'avatar' | 'splash' }) => Promise<SolisArtResult>
  clearResonatorArt: (resonatorId: string, slot?: 'avatar' | 'splash') => Promise<ResonatorArtMap>

  checkForUpdates: () => Promise<GitHubReleaseInfo>
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string, expectedSha256?: string) => Promise<SolisFileResult>
  onUpdateProgress: (callback: (p: UpdateDownloadProgress) => void) => () => void
  openExternalUrl: (url: string) => Promise<boolean>

  exportEncryptedBackup: (passphrase: string) => Promise<BackupSyncResult>
  importEncryptedBackup: (passphrase: string) => Promise<BackupSyncResult>
  getWebDavStatus: () => Promise<WebDavStatus>
  saveWebDavConfig: (params: { url: string; username: string; password: string }) => Promise<WebDavStatus>
  syncWebDav: (params: { direction: 'upload' | 'download'; passphrase: string }) => Promise<BackupSyncResult>
  testWaveplateNotification: () => Promise<{ success: boolean; message: string }>
}

declare global {
  interface Window {
    solisApi?: SolisApi
  }
}
