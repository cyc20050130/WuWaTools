import type {
  BannerType,
  EchoWeightConfig,
  MainStatKey,
  ResonatorMeta,
  SubstatKey,
  ThemeId,
  VersionWindow,
  WeaponMeta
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

export const STANDARD_FIVE_STAR_CHARS = new Set([
  '维里奈',
  '安可',
  '鉴心',
  '凌阳',
  '卡卡罗'
])

export const SUBSTAT_META: Record<
  SubstatKey,
  {
    label: string
    shortLabel: string
    isPercent: boolean
    tiers: number[]
  }
> = {
  crit_rate: {
    label: '暴击',
    shortLabel: '暴击率',
    isPercent: true,
    tiers: [6.3, 6.9, 7.5, 8.1, 8.7, 9.3, 9.9, 10.5]
  },
  crit_dmg: {
    label: '暴击伤害',
    shortLabel: '暴击伤害',
    isPercent: true,
    tiers: [12.6, 13.8, 15.0, 16.2, 17.4, 18.6, 19.8, 21.0]
  },
  atk_pct: {
    label: '攻击百分比',
    shortLabel: '攻击%',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  },
  atk_flat: {
    label: '固定攻击',
    shortLabel: '小攻击',
    isPercent: false,
    tiers: [30, 40, 50, 60]
  },
  hp_pct: {
    label: '生命百分比',
    shortLabel: '生命%',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  },
  hp_flat: {
    label: '固定生命',
    shortLabel: '小生命',
    isPercent: false,
    tiers: [320, 360, 390, 430, 470, 510, 540, 580]
  },
  def_pct: {
    label: '防御百分比',
    shortLabel: '防御%',
    isPercent: true,
    tiers: [8.1, 9.0, 10.0, 10.9, 11.8, 12.8, 13.8, 14.7]
  },
  def_flat: {
    label: '固定防御',
    shortLabel: '小防御',
    isPercent: false,
    tiers: [40, 50, 60, 70]
  },
  energy_regen: {
    label: '共鸣效率',
    shortLabel: '共鸣效率',
    isPercent: true,
    tiers: [6.8, 7.6, 8.4, 9.2, 10.0, 10.8, 11.6, 12.4]
  },
  basic_dmg: {
    label: '普攻伤害加成',
    shortLabel: '普攻加成',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  },
  heavy_dmg: {
    label: '重击伤害加成',
    shortLabel: '重击加成',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  },
  skill_dmg: {
    label: '共鸣技能伤害加成',
    shortLabel: '共鸣技能',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  },
  liberation_dmg: {
    label: '共鸣解放伤害加成',
    shortLabel: '共鸣解放',
    isPercent: true,
    tiers: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6]
  }
}

export const MAIN_STAT_LABELS: Record<MainStatKey, string> = {
  crit_rate: '暴击',
  crit_dmg: '暴击伤害',
  atk_pct: '攻击%',
  hp_pct: '生命%',
  def_pct: '防御%',
  energy_regen: '共鸣效率',
  healing_bonus: '治疗效果加成',
  aero_dmg: '气动伤害加成',
  spectro_dmg: '衍射伤害加成',
  havoc_dmg: '湮灭伤害加成',
  fusion_dmg: '热熔伤害加成',
  glacio_dmg: '冷凝伤害加成',
  electro_dmg: '导电伤害加成'
}

export const SONATA_SETS = [
  '愿戴荣光之旅',
  '啸谷长风',
  '沉日劫明',
  '浮星祛暗',
  '熔山裂谷',
  '凝夜白霜',
  '彻空冥雷',
  '凌冽决断之心',
  '此间永驻之光',
  '幽夜隐匿之帷',
  '无惧浪涛之勇',
  '流云逝尽之空',
  '轻云出月',
  '隐世回光'
] as const

export function makeWeights(partial: Partial<EchoWeightConfig>): EchoWeightConfig {
  return {
    crit_rate: 1.0,
    crit_dmg: 1.0,
    atk_pct: 0.7,
    atk_flat: 0.25,
    hp_pct: 0.0,
    hp_flat: 0.0,
    def_pct: 0.0,
    def_flat: 0.0,
    energy_regen: 0.45,
    basic_dmg: 0.0,
    heavy_dmg: 0.0,
    skill_dmg: 0.0,
    liberation_dmg: 0.0,
    ...partial
  }
}

export const RESONATOR_CATALOG: ResonatorMeta[] = [
  {
    id: 'cartethyia',
    name: '卡提希娅',
    rarity: 5,
    element: 'aero',
    weaponType: 'sword',
    scalingStat: 'hp',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 120,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '不屈命定之冠',
    recommendedSets: ['愿戴荣光之旅', '啸谷长风'],
    accentColor: '#38bdf8',
    defaultWeights: makeWeights({
      crit_rate: 1.15,
      crit_dmg: 1.15,
      hp_pct: 0.85,
      hp_flat: 0.3,
      atk_pct: 0.0,
      atk_flat: 0.0,
      basic_dmg: 0.65,
      liberation_dmg: 0.35,
      energy_regen: 0.5
    })
  },
  {
    id: 'camellya',
    name: '椿',
    rarity: 5,
    element: 'havoc',
    weaponType: 'sword',
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 120,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    signatureWeapon: '裁春',
    recommendedSets: ['沉日劫明'],
    accentColor: '#f43f5e',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      atk_flat: 0.25,
      basic_dmg: 0.75,
      energy_regen: 0.4
    })
  },
  {
    id: 'carlotta',
    name: '珂莱塔',
    rarity: 5,
    element: 'glacio',
    weaponType: 'pistols',
    scalingStat: 'atk',
    primaryDmgType: 'skill_dmg',
    recommendedEr: 120,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '死与舞',
    recommendedSets: ['凌冽决断之心', '凝夜白霜'],
    accentColor: '#60a5fa',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      atk_flat: 0.25,
      skill_dmg: 0.8,
      energy_regen: 0.45
    })
  },
  {
    id: 'jinhsi',
    name: '今汐',
    rarity: 5,
    element: 'spectro',
    weaponType: 'broadblade',
    scalingStat: 'atk',
    primaryDmgType: 'skill_dmg',
    recommendedEr: 125,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '时和岁稔',
    recommendedSets: ['浮星祛暗'],
    accentColor: '#f59e0b',
    defaultWeights: makeWeights({
      crit_rate: 1.15,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      atk_flat: 0.25,
      skill_dmg: 0.85,
      energy_regen: 0.45
    })
  },
  {
    id: 'shorekeeper',
    name: '守岸人',
    rarity: 5,
    element: 'spectro',
    weaponType: 'rectifier',
    scalingStat: 'hp',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 230,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    signatureWeapon: '星序协响',
    recommendedSets: ['隐世回光'],
    accentColor: '#2dd4bf',
    defaultWeights: makeWeights({
      crit_rate: 0.0,
      crit_dmg: 0.85,
      atk_pct: 0.0,
      atk_flat: 0.0,
      hp_pct: 0.85,
      hp_flat: 0.35,
      energy_regen: 1.25,
      liberation_dmg: 0.2
    })
  },
  {
    id: 'changli',
    name: '长离',
    rarity: 5,
    element: 'fusion',
    weaponType: 'sword',
    scalingStat: 'atk',
    primaryDmgType: 'skill_dmg',
    recommendedEr: 125,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '赫奕流明',
    recommendedSets: ['熔山裂谷'],
    accentColor: '#fb7185',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      skill_dmg: 0.75,
      liberation_dmg: 0.35,
      energy_regen: 0.55
    })
  },
  {
    id: 'zani',
    name: '赞妮',
    rarity: 5,
    element: 'spectro',
    weaponType: 'gauntlets',
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 120,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '焰光裁定',
    recommendedSets: ['此间永驻之光'],
    accentColor: '#eab308',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.15,
      atk_pct: 0.75,
      heavy_dmg: 0.8,
      energy_regen: 0.45
    })
  },
  {
    id: 'phoebe',
    name: '菲比',
    rarity: 5,
    element: 'spectro',
    weaponType: 'rectifier',
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 120,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    signatureWeapon: '和光回唱',
    recommendedSets: ['此间永驻之光'],
    accentColor: '#facc15',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      heavy_dmg: 0.7,
      energy_regen: 0.45
    })
  },
  {
    id: 'brant',
    name: '布兰特',
    rarity: 5,
    element: 'fusion',
    weaponType: 'sword',
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 250,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '不灭航路',
    recommendedSets: ['无惧浪涛之勇'],
    accentColor: '#a855f7',
    defaultWeights: makeWeights({
      crit_rate: 1.05,
      crit_dmg: 1.05,
      atk_pct: 0.6,
      basic_dmg: 0.65,
      energy_regen: 1.35
    })
  },
  {
    id: 'ciaccona',
    name: '夏空',
    rarity: 5,
    element: 'aero',
    weaponType: 'pistols',
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 130,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    signatureWeapon: '林间的咏叹调',
    recommendedSets: ['流云逝尽之空'],
    accentColor: '#34d399',
    defaultWeights: makeWeights({
      crit_rate: 1.05,
      crit_dmg: 1.05,
      atk_pct: 0.75,
      liberation_dmg: 0.6,
      energy_regen: 0.65
    })
  },
  {
    id: 'jiyan',
    name: '忌炎',
    rarity: 5,
    element: 'aero',
    weaponType: 'broadblade',
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 125,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '苍鳞千嶂',
    recommendedSets: ['啸谷长风'],
    accentColor: '#10b981',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      heavy_dmg: 0.85,
      energy_regen: 0.6
    })
  },
  {
    id: 'yinlin',
    name: '吟霖',
    rarity: 5,
    element: 'electro',
    weaponType: 'rectifier',
    scalingStat: 'atk',
    primaryDmgType: 'skill_dmg',
    recommendedEr: 125,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '掣傀之手',
    recommendedSets: ['彻空冥雷', '轻云出月'],
    accentColor: '#c084fc',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      skill_dmg: 0.65,
      liberation_dmg: 0.45,
      energy_regen: 0.5
    })
  },
  {
    id: 'xiangliyao',
    name: '相里要',
    rarity: 5,
    element: 'electro',
    weaponType: 'gauntlets',
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 120,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    signatureWeapon: '诸方玄枢',
    recommendedSets: ['彻空冥雷'],
    accentColor: '#818cf8',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      liberation_dmg: 0.85,
      energy_regen: 0.5
    })
  },
  {
    id: 'zhezhi',
    name: '折枝',
    rarity: 5,
    element: 'glacio',
    weaponType: 'rectifier',
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 130,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '琼枝冰绡',
    recommendedSets: ['轻云出月', '凝夜白霜'],
    accentColor: '#38bdf8',
    defaultWeights: makeWeights({
      crit_rate: 1.05,
      crit_dmg: 1.05,
      atk_pct: 0.75,
      basic_dmg: 0.75,
      energy_regen: 0.65
    })
  },
  {
    id: 'cantarella',
    name: '坎特蕾拉',
    rarity: 5,
    element: 'havoc',
    weaponType: 'rectifier',
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 130,
    baseCritRate: 13.0,
    baseCritDmg: 150.0,
    signatureWeapon: '海的呢喃',
    recommendedSets: ['幽夜隐匿之帷', '沉日劫明'],
    accentColor: '#c084fc',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      basic_dmg: 0.75,
      energy_regen: 0.65
    })
  },
  {
    id: 'roccia',
    name: '洛可可',
    rarity: 5,
    element: 'havoc',
    weaponType: 'gauntlets',
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 125,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    signatureWeapon: '悲喜剧',
    recommendedSets: ['幽夜隐匿之帷'],
    accentColor: '#e879f9',
    defaultWeights: makeWeights({
      crit_rate: 1.15,
      crit_dmg: 1.05,
      atk_pct: 0.75,
      heavy_dmg: 0.7,
      energy_regen: 0.55
    })
  },
  {
    id: 'verina',
    name: '维里奈',
    rarity: 5,
    element: 'spectro',
    weaponType: 'rectifier',
    isStandard: true,
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 180,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['隐世回光'],
    accentColor: '#fde047',
    defaultWeights: makeWeights({
      crit_rate: 0.2,
      crit_dmg: 0.2,
      atk_pct: 0.9,
      atk_flat: 0.35,
      energy_regen: 1.25
    })
  },
  {
    id: 'encore',
    name: '安可',
    rarity: 5,
    element: 'fusion',
    weaponType: 'rectifier',
    isStandard: true,
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 120,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['熔山裂谷'],
    accentColor: '#fb923c',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      basic_dmg: 0.75,
      energy_regen: 0.45
    })
  },
  {
    id: 'jianxin',
    name: '鉴心',
    rarity: 5,
    element: 'aero',
    weaponType: 'gauntlets',
    isStandard: true,
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 140,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['轻云出月'],
    accentColor: '#4ade80',
    defaultWeights: makeWeights({
      crit_rate: 0.9,
      crit_dmg: 0.9,
      atk_pct: 0.85,
      heavy_dmg: 0.6,
      energy_regen: 0.85
    })
  },
  {
    id: 'calcharo',
    name: '卡卡罗',
    rarity: 5,
    element: 'electro',
    weaponType: 'broadblade',
    isStandard: true,
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 125,
    baseCritRate: 5.0,
    baseCritDmg: 166.0,
    recommendedSets: ['彻空冥雷'],
    accentColor: '#a78bfa',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      liberation_dmg: 0.8,
      energy_regen: 0.55
    })
  },
  {
    id: 'lingyang',
    name: '凌阳',
    rarity: 5,
    element: 'glacio',
    weaponType: 'gauntlets',
    isStandard: true,
    scalingStat: 'atk',
    primaryDmgType: 'basic_dmg',
    recommendedEr: 125,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['凝夜白霜'],
    accentColor: '#7dd3fc',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      basic_dmg: 0.7,
      skill_dmg: 0.45,
      energy_regen: 0.55
    })
  },
  {
    id: 'sanhua',
    name: '散华',
    rarity: 4,
    element: 'glacio',
    weaponType: 'sword',
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 120,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['轻云出月'],
    accentColor: '#93c5fd',
    defaultWeights: makeWeights({
      crit_rate: 1.0,
      crit_dmg: 1.0,
      atk_pct: 0.75,
      liberation_dmg: 0.65,
      energy_regen: 0.5
    })
  },
  {
    id: 'mortefi',
    name: '莫特斐',
    rarity: 4,
    element: 'fusion',
    weaponType: 'pistols',
    scalingStat: 'atk',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 135,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['轻云出月'],
    accentColor: '#f87171',
    defaultWeights: makeWeights({
      crit_rate: 1.0,
      crit_dmg: 1.0,
      atk_pct: 0.75,
      liberation_dmg: 0.75,
      energy_regen: 0.75
    })
  },
  {
    id: 'danjin',
    name: '丹瑾',
    rarity: 4,
    element: 'havoc',
    weaponType: 'sword',
    scalingStat: 'atk',
    primaryDmgType: 'heavy_dmg',
    recommendedEr: 115,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['沉日劫明'],
    accentColor: '#e11d48',
    defaultWeights: makeWeights({
      crit_rate: 1.1,
      crit_dmg: 1.1,
      atk_pct: 0.75,
      heavy_dmg: 0.7,
      energy_regen: 0.3
    })
  },
  {
    id: 'baizhi',
    name: '白芷',
    rarity: 4,
    element: 'glacio',
    weaponType: 'rectifier',
    scalingStat: 'hp',
    primaryDmgType: 'liberation_dmg',
    recommendedEr: 190,
    baseCritRate: 5.0,
    baseCritDmg: 150.0,
    recommendedSets: ['隐世回光'],
    accentColor: '#bae6fd',
    defaultWeights: makeWeights({
      crit_rate: 0.0,
      crit_dmg: 0.0,
      atk_pct: 0.0,
      hp_pct: 1.0,
      hp_flat: 0.4,
      energy_regen: 1.3
    })
  }
]

export const WEAPON_CATALOG: WeaponMeta[] = [
  { id: 'defiers_thorn', name: '不屈命定之冠', rarity: 5, weaponType: 'sword', substatKey: 'hp_pct', substatValue: 72.2 },
  { id: 'red_spring', name: '裁春', rarity: 5, weaponType: 'sword', substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'the_last_dance', name: '死与舞', rarity: 5, weaponType: 'pistols', substatKey: 'crit_dmg', substatValue: 72.0 },
  { id: 'ages_of_harvest', name: '时和岁稔', rarity: 5, weaponType: 'broadblade', substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'stellar_symphony', name: '星序协响', rarity: 5, weaponType: 'rectifier', substatKey: 'energy_regen', substatValue: 77.0 },
  { id: 'blazing_brilliance', name: '赫奕流明', rarity: 5, weaponType: 'sword', substatKey: 'crit_dmg', substatValue: 48.6 },
  { id: 'blazing_justice', name: '焰光裁定', rarity: 5, weaponType: 'gauntlets', substatKey: 'crit_dmg', substatValue: 48.6 },
  { id: 'luminous_hymn', name: '和光回唱', rarity: 5, weaponType: 'rectifier', substatKey: 'crit_rate', substatValue: 36.0 },
  { id: 'unflickering_valor', name: '不灭航路', rarity: 5, weaponType: 'sword', substatKey: 'energy_regen', substatValue: 77.0 },
  { id: 'woodland_aria', name: '林间的咏叹调', rarity: 5, weaponType: 'pistols', substatKey: 'crit_rate', substatValue: 36.0 },
  { id: 'verdant_summit', name: '苍鳞千嶂', rarity: 5, weaponType: 'broadblade', substatKey: 'crit_dmg', substatValue: 48.6 },
  { id: 'stringmaster', name: '掣傀之手', rarity: 5, weaponType: 'rectifier', substatKey: 'crit_rate', substatValue: 36.0 },
  { id: 'veritys_handle', name: '诸方玄枢', rarity: 5, weaponType: 'gauntlets', substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'rime_draped_sprouts', name: '琼枝冰绡', rarity: 5, weaponType: 'rectifier', substatKey: 'crit_dmg', substatValue: 72.0 },
  { id: 'tragicomedy', name: '悲喜剧', rarity: 5, weaponType: 'gauntlets', substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'emerald_of_genesis', name: '千古洑流', rarity: 5, weaponType: 'sword', isStandard: true, substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'static_mist', name: '停驻之烟', rarity: 5, weaponType: 'pistols', isStandard: true, substatKey: 'crit_rate', substatValue: 24.3 },
  { id: 'cosmic_ripples', name: '漪澜浮录', rarity: 5, weaponType: 'rectifier', isStandard: true, substatKey: 'atk_pct', substatValue: 54.0 },
  { id: 'lustrous_razor', name: '浩境粼光', rarity: 5, weaponType: 'broadblade', isStandard: true, substatKey: 'atk_pct', substatValue: 36.4 },
  { id: 'abyss_surges', name: '擎渊怒涛', rarity: 5, weaponType: 'gauntlets', isStandard: true, substatKey: 'atk_pct', substatValue: 36.4 },
  { id: 'variation', name: '奇幻变奏', rarity: 4, weaponType: 'rectifier', substatKey: 'energy_regen', substatValue: 51.8 },
  { id: 'overture', name: '行进序曲', rarity: 4, weaponType: 'sword', substatKey: 'energy_regen', substatValue: 51.8 },
  { id: 'discord', name: '异响空灵', rarity: 4, weaponType: 'broadblade', substatKey: 'energy_regen', substatValue: 51.8 },
  { id: 'cadenza', name: '华彩乐段', rarity: 4, weaponType: 'pistols', substatKey: 'energy_regen', substatValue: 51.8 }
]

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
  id: ThemeId
  name: string
  englishName: string
  mode: 'dark' | 'light'
  previewBg: string
  previewAccent: string
  previewSecondary: string
}[] = [
  {
    id: 'solis-obsidian',
    name: '鸣潮·终端',
    englishName: 'SOLIS OBSIDIAN',
    mode: 'dark',
    previewBg: '#0b0d12',
    previewAccent: '#eab308',
    previewSecondary: '#2dd4bf'
  },
  {
    id: 'sonar-teal',
    name: '声呐·深青',
    englishName: 'SONAR TEAL',
    mode: 'dark',
    previewBg: '#071318',
    previewAccent: '#22d3ee',
    previewSecondary: '#34d399'
  },
  {
    id: 'reverb-gold',
    name: '残响·暗金',
    englishName: 'REVERB GOLD',
    mode: 'dark',
    previewBg: '#12100c',
    previewAccent: '#f59e0b',
    previewSecondary: '#fbbf24'
  },
  {
    id: 'void-violet',
    name: '虚质·紫夜',
    englishName: 'VOID VIOLET',
    mode: 'dark',
    previewBg: '#0d0a16',
    previewAccent: '#a78bfa',
    previewSecondary: '#f472b6'
  },
  {
    id: 'ember-crimson',
    name: '炽痕·绯红',
    englishName: 'EMBER CRIMSON',
    mode: 'dark',
    previewBg: '#14090c',
    previewAccent: '#f43f5e',
    previewSecondary: '#fb923c'
  },
  {
    id: 'astral-cobalt',
    name: '星穹·极蓝',
    englishName: 'ASTRAL COBALT',
    mode: 'dark',
    previewBg: '#08101e',
    previewAccent: '#3b82f6',
    previewSecondary: '#38bdf8'
  },
  {
    id: 'daybreak-light',
    name: '晨曦·浅色',
    englishName: 'DAYBREAK LIGHT',
    mode: 'light',
    previewBg: '#f4f6f9',
    previewAccent: '#d97706',
    previewSecondary: '#0d9488'
  }
]

export const ELEMENT_LABELS: Record<string, { label: string; color: string }> = {
  aero: { label: '气动', color: '#34d399' },
  spectro: { label: '衍射', color: '#facc15' },
  havoc: { label: '湮灭', color: '#f43f5e' },
  fusion: { label: '热熔', color: '#fb923c' },
  glacio: { label: '冷凝', color: '#60a5fa' },
  electro: { label: '导电', color: '#c084fc' }
}

export function getResonatorById(id: string): ResonatorMeta | undefined {
  return RESONATOR_CATALOG.find((r) => r.id === id)
}

export function getResonatorByName(name: string): ResonatorMeta | undefined {
  return RESONATOR_CATALOG.find((r) => r.name === name)
}

export function getWeaponByName(name: string): WeaponMeta | undefined {
  return WEAPON_CATALOG.find((w) => w.name === name)
}
