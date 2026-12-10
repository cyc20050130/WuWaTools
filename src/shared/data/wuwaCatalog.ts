import type {
  BannerType,
  EchoWeightConfig,
  MainStatKey,
  ResonatorMeta,
  SubstatKey,
  ThemeId,
  VersionWindow,
  WeaponCategory,
  WeaponMeta,
  WuWaElement
} from '../types/domain'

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

export const SONATA_SETS = [
  '愿戴荣光之旅', '啸谷长风', '沉日劫明', '浮星祛暗', '熔山裂谷', '凝夜白霜', '彻空冥雷',
  '凌冽决断之心', '此间永驻之光', '幽夜隐匿之帷', '无惧浪涛之勇', '流云逝尽之空', '轻云出月', '隐世回光'
] as const

export function makeWeights(partial: Partial<EchoWeightConfig>): EchoWeightConfig {
  return {
    crit_rate: 1.0, crit_dmg: 1.0, atk_pct: 0.7, atk_flat: 0.25,
    hp_pct: 0.0, hp_flat: 0.0, def_pct: 0.0, def_flat: 0.0,
    energy_regen: 0.45, basic_dmg: 0.0, heavy_dmg: 0.0, skill_dmg: 0.0, liberation_dmg: 0.0,
    ...partial
  }
}

type ResRow = [
  id: string, name: string, rarity: 4 | 5, element: WuWaElement, weaponType: WeaponCategory,
  scalingStat: 'atk' | 'hp' | 'def', primaryDmgType: ResonatorMeta['primaryDmgType'],
  recommendedEr: number, baseCritRate: number, baseCritDmg: number, accentColor: string,
  recommendedSets: string[], weights: Partial<EchoWeightConfig>, signatureWeapon?: string, isStandard?: boolean
]

const RESONATOR_ROWS: ResRow[] = [
  ['cartethyia', '卡提希娅', 5, 'aero', 'sword', 'hp', 'basic_dmg', 120, 13, 150, '#38bdf8', ['愿戴荣光之旅', '啸谷长风'], { crit_rate: 1.15, crit_dmg: 1.15, hp_pct: 0.85, hp_flat: 0.3, atk_pct: 0, atk_flat: 0, basic_dmg: 0.65, liberation_dmg: 0.35, energy_regen: 0.5 }, '不屈命定之冠'],
  ['camellya', '椿', 5, 'havoc', 'sword', 'atk', 'basic_dmg', 120, 5, 166, '#f43f5e', ['沉日劫明'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, atk_flat: 0.25, basic_dmg: 0.75, energy_regen: 0.4 }, '裁春'],
  ['carlotta', '珂莱塔', 5, 'glacio', 'pistols', 'atk', 'skill_dmg', 120, 13, 150, '#60a5fa', ['凌冽决断之心', '凝夜白霜'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, atk_flat: 0.25, skill_dmg: 0.8, energy_regen: 0.45 }, '死与舞'],
  ['jinhsi', '今汐', 5, 'spectro', 'broadblade', 'atk', 'skill_dmg', 125, 13, 150, '#f59e0b', ['浮星祛暗'], { crit_rate: 1.15, crit_dmg: 1.1, atk_pct: 0.75, atk_flat: 0.25, skill_dmg: 0.85, energy_regen: 0.45 }, '时和岁稔'],
  ['shorekeeper', '守岸人', 5, 'spectro', 'rectifier', 'hp', 'liberation_dmg', 230, 5, 150, '#2dd4bf', ['隐世回光'], { crit_rate: 0, crit_dmg: 0.85, atk_pct: 0, atk_flat: 0, hp_pct: 0.85, hp_flat: 0.35, energy_regen: 1.25, liberation_dmg: 0.2 }, '星序协响'],
  ['changli', '长离', 5, 'fusion', 'sword', 'atk', 'skill_dmg', 125, 13, 150, '#fb7185', ['熔山裂谷'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, skill_dmg: 0.75, liberation_dmg: 0.35, energy_regen: 0.55 }, '赫奕流明'],
  ['zani', '赞妮', 5, 'spectro', 'gauntlets', 'atk', 'heavy_dmg', 120, 13, 150, '#eab308', ['此间永驻之光'], { crit_rate: 1.1, crit_dmg: 1.15, atk_pct: 0.75, heavy_dmg: 0.8, energy_regen: 0.45 }, '焰光裁定'],
  ['phoebe', '菲比', 5, 'spectro', 'rectifier', 'atk', 'heavy_dmg', 120, 5, 166, '#facc15', ['此间永驻之光'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, heavy_dmg: 0.7, energy_regen: 0.45 }, '和光回唱'],
  ['brant', '布兰特', 5, 'fusion', 'sword', 'atk', 'basic_dmg', 250, 13, 150, '#a855f7', ['无惧浪涛之勇'], { crit_rate: 1.05, crit_dmg: 1.05, atk_pct: 0.6, basic_dmg: 0.65, energy_regen: 1.35 }, '不灭航路'],
  ['ciaccona', '夏空', 5, 'aero', 'pistols', 'atk', 'liberation_dmg', 130, 5, 166, '#34d399', ['流云逝尽之空'], { crit_rate: 1.05, crit_dmg: 1.05, atk_pct: 0.75, liberation_dmg: 0.6, energy_regen: 0.65 }, '林间的咏叹调'],
  ['jiyan', '忌炎', 5, 'aero', 'broadblade', 'atk', 'heavy_dmg', 125, 13, 150, '#10b981', ['啸谷长风'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, heavy_dmg: 0.85, energy_regen: 0.6 }, '苍鳞千嶂'],
  ['yinlin', '吟霖', 5, 'electro', 'rectifier', 'atk', 'skill_dmg', 125, 13, 150, '#c084fc', ['彻空冥雷', '轻云出月'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, skill_dmg: 0.65, liberation_dmg: 0.45, energy_regen: 0.5 }, '掣傀之手'],
  ['xiangliyao', '相里要', 5, 'electro', 'gauntlets', 'atk', 'liberation_dmg', 120, 5, 166, '#818cf8', ['彻空冥雷'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, liberation_dmg: 0.85, energy_regen: 0.5 }, '诸方玄枢'],
  ['zhezhi', '折枝', 5, 'glacio', 'rectifier', 'atk', 'basic_dmg', 130, 13, 150, '#38bdf8', ['轻云出月', '凝夜白霜'], { crit_rate: 1.05, crit_dmg: 1.05, atk_pct: 0.75, basic_dmg: 0.75, energy_regen: 0.65 }, '琼枝冰绡'],
  ['cantarella', '坎特蕾拉', 5, 'havoc', 'rectifier', 'atk', 'basic_dmg', 130, 13, 150, '#c084fc', ['幽夜隐匿之帷', '沉日劫明'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, basic_dmg: 0.75, energy_regen: 0.65 }, '海的呢喃'],
  ['roccia', '洛可可', 5, 'havoc', 'gauntlets', 'atk', 'heavy_dmg', 125, 5, 166, '#e879f9', ['幽夜隐匿之帷'], { crit_rate: 1.15, crit_dmg: 1.05, atk_pct: 0.75, heavy_dmg: 0.7, energy_regen: 0.55 }, '悲喜剧'],
  ['verina', '维里奈', 5, 'spectro', 'rectifier', 'atk', 'liberation_dmg', 180, 5, 150, '#fde047', ['隐世回光'], { crit_rate: 0.2, crit_dmg: 0.2, atk_pct: 0.9, atk_flat: 0.35, energy_regen: 1.25 }, undefined, true],
  ['encore', '安可', 5, 'fusion', 'rectifier', 'atk', 'basic_dmg', 120, 5, 150, '#fb923c', ['熔山裂谷'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, basic_dmg: 0.75, energy_regen: 0.45 }, undefined, true],
  ['jianxin', '鉴心', 5, 'aero', 'gauntlets', 'atk', 'heavy_dmg', 140, 5, 150, '#4ade80', ['轻云出月'], { crit_rate: 0.9, crit_dmg: 0.9, atk_pct: 0.85, heavy_dmg: 0.6, energy_regen: 0.85 }, undefined, true],
  ['calcharo', '卡卡罗', 5, 'electro', 'broadblade', 'atk', 'liberation_dmg', 125, 5, 166, '#a78bfa', ['彻空冥雷'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, liberation_dmg: 0.8, energy_regen: 0.55 }, undefined, true],
  ['lingyang', '凌阳', 5, 'glacio', 'gauntlets', 'atk', 'basic_dmg', 125, 5, 150, '#7dd3fc', ['凝夜白霜'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, basic_dmg: 0.7, skill_dmg: 0.45, energy_regen: 0.55 }, undefined, true],
  ['sanhua', '散华', 4, 'glacio', 'sword', 'atk', 'liberation_dmg', 120, 5, 150, '#93c5fd', ['轻云出月'], { crit_rate: 1.0, crit_dmg: 1.0, atk_pct: 0.75, liberation_dmg: 0.65, energy_regen: 0.5 }],
  ['mortefi', '莫特斐', 4, 'fusion', 'pistols', 'atk', 'liberation_dmg', 135, 5, 150, '#f87171', ['轻云出月'], { crit_rate: 1.0, crit_dmg: 1.0, atk_pct: 0.75, liberation_dmg: 0.75, energy_regen: 0.75 }],
  ['danjin', '丹瑾', 4, 'havoc', 'sword', 'atk', 'heavy_dmg', 115, 5, 150, '#e11d48', ['沉日劫明'], { crit_rate: 1.1, crit_dmg: 1.1, atk_pct: 0.75, heavy_dmg: 0.7, energy_regen: 0.3 }],
  ['baizhi', '白芷', 4, 'glacio', 'rectifier', 'hp', 'liberation_dmg', 190, 5, 150, '#bae6fd', ['隐世回光'], { crit_rate: 0, crit_dmg: 0, atk_pct: 0, hp_pct: 1.0, hp_flat: 0.4, energy_regen: 1.3 }]
]

export const RESONATOR_CATALOG: ResonatorMeta[] = RESONATOR_ROWS.map(
  ([id, name, rarity, element, weaponType, scalingStat, primaryDmgType, recommendedEr, baseCritRate, baseCritDmg, accentColor, recommendedSets, weights, signatureWeapon, isStandard]) => ({
    id, name, rarity, element, weaponType,
    ...(isStandard ? { isStandard: true } : {}),
    scalingStat, primaryDmgType, recommendedEr, baseCritRate, baseCritDmg,
    ...(signatureWeapon ? { signatureWeapon } : {}),
    recommendedSets, defaultWeights: makeWeights(weights), accentColor
  })
)

type WeaponRow = [string, string, 4 | 5, WeaponCategory, WeaponMeta['substatKey'], number, boolean?]

const WEAPON_ROWS: WeaponRow[] = [
  ['defiers_thorn', '不屈命定之冠', 5, 'sword', 'hp_pct', 72.2],
  ['red_spring', '裁春', 5, 'sword', 'crit_rate', 24.3],
  ['the_last_dance', '死与舞', 5, 'pistols', 'crit_dmg', 72.0],
  ['ages_of_harvest', '时和岁稔', 5, 'broadblade', 'crit_rate', 24.3],
  ['stellar_symphony', '星序协响', 5, 'rectifier', 'energy_regen', 77.0],
  ['blazing_brilliance', '赫奕流明', 5, 'sword', 'crit_dmg', 48.6],
  ['blazing_justice', '焰光裁定', 5, 'gauntlets', 'crit_dmg', 48.6],
  ['luminous_hymn', '和光回唱', 5, 'rectifier', 'crit_rate', 36.0],
  ['unflickering_valor', '不灭航路', 5, 'sword', 'energy_regen', 77.0],
  ['woodland_aria', '林间的咏叹调', 5, 'pistols', 'crit_rate', 36.0],
  ['verdant_summit', '苍鳞千嶂', 5, 'broadblade', 'crit_dmg', 48.6],
  ['stringmaster', '掣傀之手', 5, 'rectifier', 'crit_rate', 36.0],
  ['veritys_handle', '诸方玄枢', 5, 'gauntlets', 'crit_rate', 24.3],
  ['rime_draped_sprouts', '琼枝冰绡', 5, 'rectifier', 'crit_dmg', 72.0],
  ['tragicomedy', '悲喜剧', 5, 'gauntlets', 'crit_rate', 24.3],
  ['emerald_of_genesis', '千古洑流', 5, 'sword', 'crit_rate', 24.3, true],
  ['static_mist', '停驻之烟', 5, 'pistols', 'crit_rate', 24.3, true],
  ['cosmic_ripples', '漪澜浮录', 5, 'rectifier', 'atk_pct', 54.0, true],
  ['lustrous_razor', '浩境粼光', 5, 'broadblade', 'atk_pct', 36.4, true],
  ['abyss_surges', '擎渊怒涛', 5, 'gauntlets', 'atk_pct', 36.4, true],
  ['variation', '奇幻变奏', 4, 'rectifier', 'energy_regen', 51.8],
  ['overture', '行进序曲', 4, 'sword', 'energy_regen', 51.8],
  ['discord', '异响空灵', 4, 'broadblade', 'energy_regen', 51.8],
  ['cadenza', '华彩乐段', 4, 'pistols', 'energy_regen', 51.8]
]

export const WEAPON_CATALOG: WeaponMeta[] = WEAPON_ROWS.map(
  ([id, name, rarity, weaponType, substatKey, substatValue, isStandard]) => ({
    id, name, rarity, weaponType,
    ...(isStandard ? { isStandard: true } : {}),
    substatKey, substatValue
  })
)

export const DEFAULT_VERSION_WINDOWS: VersionWindow[] = [
  { version: '1.0', title: '鸣潮公测 · 启程', start: '2024-05-22', end: '2024-06-27', featured: ['忌炎', '吟霖'] },
  { version: '1.1', title: '往岁乘霄醒惊蛰', start: '2024-06-28', end: '2024-08-14', featured: ['今汐', '长离'] },
  { version: '1.2', title: '天上月华人如愿', start: '2024-08-15', end: '2024-09-28', featured: ['折枝', '相里要'] },
  { version: '1.3', title: '行至海岸尽头', start: '2024-09-29', end: '2024-11-13', featured: ['守岸人'] },
  { version: '1.4', title: '暗夜叩响白昼之门', start: '2024-11-14', end: '2025-01-01', featured: ['椿'] },
  { version: '2.0', title: '致缄默以欢歌', start: '2025-01-02', end: '2025-02-12', featured: ['珂莱塔', '洛可可'] },
  { version: '2.1', title: '飞鸟轻鸣，浪涛欢唱', start: '2025-02-13', end: '2025-03-26', featured: ['菲比', '布兰特'] },
  { version: '2.2', title: '真伪倒悬于高塔', start: '2025-03-27', end: '2025-04-28', featured: ['坎特蕾拉'] },
  { version: '2.3', title: '焰行夏曲庆“团”圆', start: '2025-04-29', end: '2025-06-11', featured: ['赞妮', '夏空'] },
  { version: '2.4+', title: '轻掷欢呼之冕及后续', start: '2025-06-12', end: '2027-12-31', featured: ['卡提希娅'] }
]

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

const RESONATOR_BY_ID = new Map<string, ResonatorMeta>(RESONATOR_CATALOG.map((r) => [r.id, r]))
const RESONATOR_BY_NAME = new Map<string, ResonatorMeta>(RESONATOR_CATALOG.map((r) => [r.name, r]))
const WEAPON_BY_NAME = new Map<string, WeaponMeta>(WEAPON_CATALOG.map((w) => [w.name, w]))

export function getResonatorById(id: string): ResonatorMeta | undefined {
  return RESONATOR_BY_ID.get(id)
}

export function getResonatorByName(name: string): ResonatorMeta | undefined {
  return RESONATOR_BY_NAME.get(name)
}

export function getWeaponByName(name: string): WeaponMeta | undefined {
  return WEAPON_BY_NAME.get(name)
}
