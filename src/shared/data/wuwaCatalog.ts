import catalogRaw from './catalog.json'
import type {
  BannerType,
  CatalogBundle,
  CatalogResonatorEntry,
  EchoWeightConfig,
  MainStatKey,
  ResonatorMeta,
  SubstatKey,
  ThemeId,
  VersionWindow,
  WeaponMeta
} from '../types/domain'

export type { CatalogBundle } from '../types/domain'

export const BANNER_LABELS: Record<BannerType, string> = {
  '1': '角色活动唤取',
  '2': '武器活动唤取',
  '3': '角色常驻唤取',
  '4': '武器常驻唤取',
  '5': '新手唤取',
  '6': '新手自选唤取',
  '7': '感恩定向唤取'
}

// Includes CN / TC / EN / JP standard 5★ names so Global imports classify 50/50 accurately
export const STANDARD_FIVE_STAR_CHARS = new Set([
  '维里奈', '安可', '鉴心', '凌阳', '卡卡罗',
  '維里奈', '鑑心', '凌陽', '卡卡羅',
  'Verina', 'Encore', 'Jianxin', 'Lingyang', 'Calcharo',
  'ヴェリーナ', 'アンコ', 'カカロ'
])

const PCT_STD = [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]

export const SUBSTAT_META: Record<
  SubstatKey,
  { label: string; shortLabel: string; isPercent: boolean; tiers: number[] }
> = {
  crit_rate: { label: '暴击', shortLabel: '暴击率', isPercent: true, tiers: [6.3, 6.9, 7.5, 8.1, 8.7, 9.3, 9.9, 10.5] },
  crit_dmg: { label: '暴击伤害', shortLabel: '暴击伤害', isPercent: true, tiers: [12.6, 13.8, 15.0, 16.2, 17.4, 18.6, 19.8, 21.0] },
  atk_pct: { label: '攻击百分比', shortLabel: '攻击%', isPercent: true, tiers: [...PCT_STD] },
  atk_flat: { label: '固定攻击', shortLabel: '小攻击', isPercent: false, tiers: [30, 40, 50, 60] },
  hp_pct: { label: '生命百分比', shortLabel: '生命%', isPercent: true, tiers: [...PCT_STD] },
  hp_flat: { label: '固定生命', shortLabel: '小生命', isPercent: false, tiers: [320, 360, 390, 430, 470, 510, 540, 580] },
  def_pct: { label: '防御百分比', shortLabel: '防御%', isPercent: true, tiers: [8.1, 9.0, 10.0, 10.9, 11.8, 12.8, 13.8, 14.7] },
  def_flat: { label: '固定防御', shortLabel: '小防御', isPercent: false, tiers: [40, 50, 60, 70] },
  energy_regen: { label: '共鸣效率', shortLabel: '共鸣效率', isPercent: true, tiers: [6.8, 7.6, 8.4, 9.2, 10.0, 10.8, 11.6, 12.4] },
  basic_dmg: { label: '普攻伤害加成', shortLabel: '普攻加成', isPercent: true, tiers: [...PCT_STD] },
  heavy_dmg: { label: '重击伤害加成', shortLabel: '重击加成', isPercent: true, tiers: [...PCT_STD] },
  skill_dmg: { label: '共鸣技能伤害加成', shortLabel: '共鸣技能', isPercent: true, tiers: [...PCT_STD] },
  liberation_dmg: { label: '共鸣解放伤害加成', shortLabel: '共鸣解放', isPercent: true, tiers: [...PCT_STD] }
}

export const MAIN_STAT_LABELS: Record<MainStatKey, string> = {
  crit_rate: '暴击', crit_dmg: '暴击伤害', atk_pct: '攻击%', hp_pct: '生命%', def_pct: '防御%',
  energy_regen: '共鸣效率', healing_bonus: '治疗效果加成',
  aero_dmg: '气动伤害加成', spectro_dmg: '衍射伤害加成', havoc_dmg: '湮灭伤害加成',
  fusion_dmg: '热熔伤害加成', glacio_dmg: '冷凝伤害加成', electro_dmg: '导电伤害加成'
}

const DEFAULT_WEIGHT_BASE: EchoWeightConfig = {
  crit_rate: 1.0, crit_dmg: 1.0, atk_pct: 0.7, atk_flat: 0.25,
  hp_pct: 0.0, hp_flat: 0.0, def_pct: 0.0, def_flat: 0.0,
  energy_regen: 0.45, basic_dmg: 0.0, heavy_dmg: 0.0, skill_dmg: 0.0, liberation_dmg: 0.0
}

const VALID_ELEMENTS = new Set<ResonatorMeta['element']>(['aero', 'spectro', 'havoc', 'fusion', 'glacio', 'electro'])
const VALID_WEAPONS = new Set<ResonatorMeta['weaponType']>(['sword', 'broadblade', 'pistols', 'gauntlets', 'rectifier'])
const VALID_SCALING = new Set<ResonatorMeta['scalingStat']>(['atk', 'hp', 'def'])
const VALID_DMG_TYPES = new Set<ResonatorMeta['primaryDmgType']>(['basic_dmg', 'heavy_dmg', 'skill_dmg', 'liberation_dmg'])
const VALID_WEAPON_SUBS = new Set<WeaponMeta['substatKey']>(['crit_rate', 'crit_dmg', 'atk_pct', 'energy_regen', 'hp_pct', 'def_pct'])
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function makeWeights(partial: Partial<EchoWeightConfig>): EchoWeightConfig {
  const out: EchoWeightConfig = { ...DEFAULT_WEIGHT_BASE }
  if (partial && typeof partial === 'object') {
    for (const k of Object.keys(DEFAULT_WEIGHT_BASE) as SubstatKey[]) {
      const v = partial[k]
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    }
  }
  return out
}

function normalizeResonator(raw: CatalogResonatorEntry): ResonatorMeta | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.name !== 'string' || !raw.name.trim()) {
    return null
  }
  const cleanSets = Array.isArray(raw.recommendedSets)
    ? raw.recommendedSets.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
    : []
  const defSet = typeof raw.defaultSonataSet === 'string' && raw.defaultSonataSet.trim() ? raw.defaultSonataSet.trim() : undefined
  const sets = cleanSets.length > 0 ? cleanSets : defSet ? [defSet] : ['轻云出月']
  const er = typeof raw.recommendedEr === 'number' && Number.isFinite(raw.recommendedEr) && raw.recommendedEr > 0
    ? raw.recommendedEr
    : (typeof raw.erTarget === 'number' && Number.isFinite(raw.erTarget) && raw.erTarget > 0 ? raw.erTarget : 120)
  const critTarget = raw.critTarget && typeof raw.critTarget === 'object'
    && typeof raw.critTarget.critRate === 'number' && Number.isFinite(raw.critTarget.critRate)
    && typeof raw.critTarget.critDmg === 'number' && Number.isFinite(raw.critTarget.critDmg)
    ? { critRate: raw.critTarget.critRate, critDmg: raw.critTarget.critDmg }
    : undefined
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    rarity: raw.rarity === 4 ? 4 : 5,
    element: VALID_ELEMENTS.has(raw.element) ? raw.element : 'aero',
    weaponType: VALID_WEAPONS.has(raw.weaponType) ? raw.weaponType : 'sword',
    ...(raw.isStandard ? { isStandard: true } : {}),
    scalingStat: VALID_SCALING.has(raw.scalingStat) ? raw.scalingStat : 'atk',
    primaryDmgType: VALID_DMG_TYPES.has(raw.primaryDmgType) ? raw.primaryDmgType : 'skill_dmg',
    recommendedEr: er,
    erTarget: typeof raw.erTarget === 'number' && Number.isFinite(raw.erTarget) && raw.erTarget > 0 ? raw.erTarget : er,
    ...(critTarget ? { critTarget } : {}),
    baseCritRate: typeof raw.baseCritRate === 'number' && Number.isFinite(raw.baseCritRate) ? raw.baseCritRate : 5,
    baseCritDmg: typeof raw.baseCritDmg === 'number' && Number.isFinite(raw.baseCritDmg) ? raw.baseCritDmg : 150,
    ...(raw.optimalCostPattern === '43311' || raw.optimalCostPattern === '44111' ? { optimalCostPattern: raw.optimalCostPattern } : {}),
    ...(raw.mainStat4 && raw.mainStat4 in MAIN_STAT_LABELS ? { mainStat4: raw.mainStat4 } : {}),
    ...(raw.mainStat3 && raw.mainStat3 in MAIN_STAT_LABELS ? { mainStat3: raw.mainStat3 } : {}),
    defaultSonataSet: defSet ?? sets[0],
    ...(typeof raw.signatureWeapon === 'string' && raw.signatureWeapon.trim() ? { signatureWeapon: raw.signatureWeapon.trim() } : {}),
    recommendedSets: sets,
    defaultWeights: makeWeights(raw.subStatWeights ?? raw.defaultWeights ?? {}),
    accentColor: typeof raw.accentColor === 'string' && raw.accentColor.trim() ? raw.accentColor.trim() : '#38bdf8'
  }
}

function normalizeWeapon(raw: WeaponMeta): WeaponMeta | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.name !== 'string' || !raw.name.trim()) {
    return null
  }
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    rarity: raw.rarity === 4 ? 4 : 5,
    weaponType: VALID_WEAPONS.has(raw.weaponType) ? raw.weaponType : 'sword',
    ...(raw.isStandard ? { isStandard: true } : {}),
    substatKey: VALID_WEAPON_SUBS.has(raw.substatKey) ? raw.substatKey : 'atk_pct',
    substatValue: typeof raw.substatValue === 'number' && Number.isFinite(raw.substatValue) && raw.substatValue >= 0 ? raw.substatValue : 0
  }
}

const EMBEDDED_BUNDLE = catalogRaw as CatalogBundle
const BASE_RESONATORS: readonly ResonatorMeta[] = EMBEDDED_BUNDLE.resonators
  .map(normalizeResonator)
  .filter((r): r is ResonatorMeta => r !== null)
const BASE_WEAPONS: readonly WeaponMeta[] = EMBEDDED_BUNDLE.weapons
  .map(normalizeWeapon)
  .filter((w): w is WeaponMeta => w !== null)
const BASE_SONATAS: readonly string[] = [...EMBEDDED_BUNDLE.sonataSets]
const BASE_VERSIONS: readonly VersionWindow[] = EMBEDDED_BUNDLE.versions.map((v) => ({ ...v, featured: [...v.featured] }))

export const SONATA_SETS: string[] = [...BASE_SONATAS]
export const SONATA_CATALOG: string[] = SONATA_SETS
export const RESONATOR_CATALOG: ResonatorMeta[] = BASE_RESONATORS.map((r) => ({ ...r, recommendedSets: [...r.recommendedSets], defaultWeights: { ...r.defaultWeights } }))
export const WEAPON_CATALOG: WeaponMeta[] = BASE_WEAPONS.map((w) => ({ ...w }))
export const DEFAULT_VERSION_WINDOWS: VersionWindow[] = BASE_VERSIONS.map((v) => ({ ...v, featured: [...v.featured] }))
export const VERSION_WINDOWS: VersionWindow[] = DEFAULT_VERSION_WINDOWS

export const THEME_PRESETS: {
  id: ThemeId; name: string; englishName: string; mode: 'dark' | 'light'
  previewBg: string; previewAccent: string; previewSecondary: string
}[] = [
  { id: 'solis-obsidian', name: '鸣潮·终端', englishName: 'SOLIS OBSIDIAN', mode: 'dark', previewBg: '#0b0d12', previewAccent: '#eab308', previewSecondary: '#2dd4bf' },
  { id: 'sonar-teal', name: '声呐·深青', englishName: 'SONAR TEAL', mode: 'dark', previewBg: '#071318', previewAccent: '#22d3ee', previewSecondary: '#34d399' },
  { id: 'reverb-gold', name: '残响·暗金', englishName: 'REVERB GOLD', mode: 'dark', previewBg: '#12100c', previewAccent: '#f59e0b', previewSecondary: '#fbbf24' },
  { id: 'void-violet', name: '虚质·紫夜', englishName: 'VOID VIOLET', mode: 'dark', previewBg: '#0d0a16', previewAccent: '#a78bfa', previewSecondary: '#f472b6' },
  { id: 'ember-crimson', name: '炽痕·绯红', englishName: 'EMBER CRIMSON', mode: 'dark', previewBg: '#14090c', previewAccent: '#f43f5e', previewSecondary: '#fb923c' },
  { id: 'astral-cobalt', name: '星穹·极蓝', englishName: 'ASTRAL COBALT', mode: 'dark', previewBg: '#08101e', previewAccent: '#3b82f6', previewSecondary: '#38bdf8' },
  { id: 'daybreak-light', name: '晨曦·浅色', englishName: 'DAYBREAK LIGHT', mode: 'light', previewBg: '#f4f6f9', previewAccent: '#d97706', previewSecondary: '#0d9488' }
]

export const ELEMENT_LABELS: Record<string, { label: string; color: string }> = {
  aero: { label: '气动', color: '#34d399' },
  spectro: { label: '衍射', color: '#facc15' },
  havoc: { label: '湮灭', color: '#f43f5e' },
  fusion: { label: '热熔', color: '#fb923c' },
  glacio: { label: '冷凝', color: '#60a5fa' },
  electro: { label: '导电', color: '#c084fc' }
}

const RESONATOR_BY_ID = new Map<string, ResonatorMeta>()
const RESONATOR_BY_NAME = new Map<string, ResonatorMeta>()
const WEAPON_BY_NAME = new Map<string, WeaponMeta>()

let currentSchemaVersion = EMBEDDED_BUNDLE.schemaVersion
let currentCatalogVersion = EMBEDDED_BUNDLE.catalogVersion
let currentUpdatedAt = EMBEDDED_BUNDLE.updatedAt
let catalogRevision = 0

function rebuildLookupIndices(): void {
  RESONATOR_BY_ID.clear()
  RESONATOR_BY_NAME.clear()
  WEAPON_BY_NAME.clear()
  for (const r of RESONATOR_CATALOG) {
    RESONATOR_BY_ID.set(r.id, r)
    RESONATOR_BY_NAME.set(r.name, r)
  }
  for (const w of WEAPON_CATALOG) WEAPON_BY_NAME.set(w.name, w)
}

rebuildLookupIndices()

export function getCatalogRevision(): number {
  return catalogRevision
}

export function getCatalogMeta() {
  return {
    schemaVersion: currentSchemaVersion,
    catalogVersion: currentCatalogVersion,
    updatedAt: currentUpdatedAt,
    revision: catalogRevision,
    resonatorCount: RESONATOR_CATALOG.length,
    weaponCount: WEAPON_CATALOG.length,
    sonataCount: SONATA_SETS.length,
    versionCount: DEFAULT_VERSION_WINDOWS.length
  }
}

/**
 * Idempotently merges a hot-updated catalog override on top of the embedded `catalog.json` base.
 * Mutates exported catalog arrays in-place (preserving references) and rebuilds O(1) Map indices.
 * Pass `null` to restore the embedded baseline cleanly.
 */
export function applyCatalogOverride(override: Partial<CatalogBundle> | null) {
  const mergedRes: ResonatorMeta[] = BASE_RESONATORS.map((r) => ({
    ...r,
    recommendedSets: [...r.recommendedSets],
    defaultWeights: { ...r.defaultWeights }
  }))
  const mergedWeap: WeaponMeta[] = BASE_WEAPONS.map((w) => ({ ...w }))
  const mergedSonatas: string[] = [...BASE_SONATAS]
  let mergedVersions: VersionWindow[] = BASE_VERSIONS.map((v) => ({ ...v, featured: [...v.featured] }))

  currentSchemaVersion = EMBEDDED_BUNDLE.schemaVersion
  currentCatalogVersion = EMBEDDED_BUNDLE.catalogVersion
  currentUpdatedAt = EMBEDDED_BUNDLE.updatedAt

  if (override && typeof override === 'object') {
    if (typeof override.schemaVersion === 'number' && Number.isFinite(override.schemaVersion)) {
      currentSchemaVersion = override.schemaVersion
    }
    if (typeof override.catalogVersion === 'string' && override.catalogVersion.trim()) {
      currentCatalogVersion = override.catalogVersion.trim()
    }
    if (typeof override.updatedAt === 'string' && override.updatedAt.trim()) {
      currentUpdatedAt = override.updatedAt.trim()
    }
    if (Array.isArray(override.resonators)) {
      const idxById = new Map(mergedRes.map((r, i) => [r.id, i]))
      for (const raw of override.resonators) {
        const entry = normalizeResonator(raw)
        if (!entry) continue
        const existing = idxById.get(entry.id)
        if (existing !== undefined) mergedRes[existing] = entry
        else { idxById.set(entry.id, mergedRes.length); mergedRes.push(entry) }
      }
    }
    if (Array.isArray(override.weapons)) {
      const idxById = new Map(mergedWeap.map((w, i) => [w.id, i]))
      for (const raw of override.weapons) {
        const entry = normalizeWeapon(raw)
        if (!entry) continue
        const existing = idxById.get(entry.id)
        if (existing !== undefined) mergedWeap[existing] = entry
        else { idxById.set(entry.id, mergedWeap.length); mergedWeap.push(entry) }
      }
    }
    if (Array.isArray(override.sonataSets)) {
      const seen = new Set(mergedSonatas)
      for (const s of override.sonataSets) {
        if (typeof s === 'string' && s.trim() && !seen.has(s.trim())) {
          seen.add(s.trim())
          mergedSonatas.push(s.trim())
        }
      }
    }
    if (Array.isArray(override.versions)) {
      const valid = override.versions
        .filter((v): v is VersionWindow => Boolean(
          v && typeof v.version === 'string' && v.version.trim().length > 0
          && typeof v.start === 'string' && ISO_DATE_RE.test(v.start)
          && typeof v.end === 'string' && ISO_DATE_RE.test(v.end)
          && v.start <= v.end
        ))
        .map((v) => ({
          version: v.version.trim(),
          title: typeof v.title === 'string' && v.title.trim() ? v.title.trim() : v.version.trim(),
          start: v.start,
          end: v.end,
          featured: Array.isArray(v.featured) ? v.featured.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : []
        }))
      if (valid.length > 0) mergedVersions = valid
    }
  }

  RESONATOR_CATALOG.splice(0, RESONATOR_CATALOG.length, ...mergedRes)
  WEAPON_CATALOG.splice(0, WEAPON_CATALOG.length, ...mergedWeap)
  SONATA_SETS.splice(0, SONATA_SETS.length, ...mergedSonatas)
  DEFAULT_VERSION_WINDOWS.splice(0, DEFAULT_VERSION_WINDOWS.length, ...mergedVersions)
  rebuildLookupIndices()
  catalogRevision++
  return getCatalogMeta()
}

export function getResonatorById(id: string): ResonatorMeta | undefined {
  return RESONATOR_BY_ID.get(id)
}

export function getResonatorByName(name: string): ResonatorMeta | undefined {
  return RESONATOR_BY_NAME.get(name)
}

export function getWeaponByName(name: string): WeaponMeta | undefined {
  return WEAPON_BY_NAME.get(name)
}
