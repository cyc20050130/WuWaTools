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
  recommendedEr: number; baseCritRate: number; baseCritDmg: number; signatureWeapon?: string
  recommendedSets: string[]; defaultWeights: EchoWeightConfig; accentColor: string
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
