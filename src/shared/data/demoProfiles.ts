import type {
  BannerType,
  EchoItem,
  GachaRecord,
  ResonatorBuild,
  UidProfile
} from '../types/domain'

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

const FOUR_STAR_POOL: { name: string; type: '角色' | '武器'; id: number }[] = [
  { name: '散华', type: '角色', id: 1102 },
  { name: '莫特斐', type: '角色', id: 1204 },
  { name: '丹瑾', type: '角色', id: 1602 },
  { name: '白芷', type: '角色', id: 1103 },
  { name: '桃祈', type: '角色', id: 1601 },
  { name: '秧秧', type: '角色', id: 1402 },
  { name: '炽霞', type: '角色', id: 1202 },
  { name: '奇幻变奏', type: '武器', id: 21050024 },
  { name: '行进序曲', type: '武器', id: 21020024 },
  { name: '异响空灵', type: '武器', id: 21010024 },
  { name: '华彩乐段', type: '武器', id: 21030024 }
]

const THREE_STAR_WEAPONS = [
  { name: '源能迅刀·测肆', id: 21020013 },
  { name: '远行者长刃·洞察', id: 21010013 },
  { name: '戍关佩枪·平澜', id: 21030013 },
  { name: '源能臂铠·测肆', id: 21040013 },
  { name: '远行者音感仪·探知', id: 21050013 }
]

interface ScriptedFiveStar {
  banner: BannerType
  name: string
  resourceType: '角色' | '武器'
  pity: number
  date: string
}

function generateBannerRecords(
  uidSeed: number,
  scripted: ScriptedFiveStar[],
  trailingPity: Partial<Record<BannerType, { count: number; date: string }>>
): GachaRecord[] {
  const rand = createSeededRandom(uidSeed)
  const records: GachaRecord[] = []
  let seq = 1

  const formatTime = (dateStr: string, offsetSec: number): string => {
    const base = new Date(`${dateStr}T12:00:00Z`).getTime() + offsetSec * 1000
    const d = new Date(base)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  }

  const pushFiller = (banner: BannerType, count: number, dateStr: string) => {
    for (let i = 0; i < count; i++) {
      const isFourStar = (i + 1) % 10 === 0 || rand() < 0.08
      const time = formatTime(dateStr, seq * 2)
      if (isFourStar) {
        const pick = FOUR_STAR_POOL[Math.floor(rand() * FOUR_STAR_POOL.length)]
        records.push({
          id: `demo_${uidSeed}_${seq++}`,
          cardPoolType: banner,
          resourceId: pick.id,
          qualityLevel: 4,
          resourceType: pick.type,
          name: pick.name,
          count: 1,
          time
        })
      } else {
        const pick = THREE_STAR_WEAPONS[Math.floor(rand() * THREE_STAR_WEAPONS.length)]
        records.push({
          id: `demo_${uidSeed}_${seq++}`,
          cardPoolType: banner,
          resourceId: pick.id,
          qualityLevel: 3,
          resourceType: '武器',
          name: pick.name,
          count: 1,
          time
        })
      }
    }
  }

  for (const item of scripted) {
    if (item.pity > 1) {
      pushFiller(item.banner, item.pity - 1, item.date)
    }
    records.push({
      id: `demo_${uidSeed}_${seq++}`,
      cardPoolType: item.banner,
      resourceId: 1000 + seq,
      qualityLevel: 5,
      resourceType: item.resourceType,
      name: item.name,
      count: 1,
      time: formatTime(item.date, seq * 2)
    })
  }

  for (const [bannerKey, trail] of Object.entries(trailingPity) as [
    BannerType,
    { count: number; date: string }
  ][]) {
    if (trail && trail.count > 0) {
      pushFiller(bannerKey, trail.count, trail.date)
    }
  }

  return records
}

function buildDemoEchoInventoryCN(): {
  inventory: EchoItem[]
  builds: Record<string, ResonatorBuild>
} {
  const inventory: EchoItem[] = [
    // 卡提希娅 (5x Lv.25 毕业 ACE 套装)
    {
      id: 'echo_cart_1',
      name: '芙露德莉斯·共鸣核',
      cost: 4,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'crit_dmg',
      mainStatValue: 44.0,
      equippedBy: 'cartethyia',
      slotIndex: 0,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 9.9 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'hp_pct', value: 10.1 },
        { key: 'basic_dmg', value: 9.4 },
        { key: 'energy_regen', value: 9.2 }
      ]
    },
    {
      id: 'echo_cart_2',
      name: '荣光狮鹫·风鸣',
      cost: 3,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'aero_dmg',
      mainStatValue: 30.0,
      equippedBy: 'cartethyia',
      slotIndex: 1,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 9.3 },
        { key: 'crit_dmg', value: 18.6 },
        { key: 'hp_pct', value: 10.9 },
        { key: 'basic_dmg', value: 10.1 },
        { key: 'hp_flat', value: 470 }
      ]
    },
    {
      id: 'echo_cart_3',
      name: '凯尔匹·潮汐使者',
      cost: 3,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'hp_pct',
      mainStatValue: 30.0,
      equippedBy: 'cartethyia',
      slotIndex: 2,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 8.7 },
        { key: 'crit_dmg', value: 21.0 },
        { key: 'hp_pct', value: 9.4 },
        { key: 'energy_regen', value: 10.8 },
        { key: 'liberation_dmg', value: 8.6 }
      ]
    },
    {
      id: 'echo_cart_4',
      name: '巡风幼隼',
      cost: 1,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'hp_pct',
      mainStatValue: 22.8,
      equippedBy: 'cartethyia',
      slotIndex: 3,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 10.5 },
        { key: 'crit_dmg', value: 17.4 },
        { key: 'hp_pct', value: 11.6 },
        { key: 'basic_dmg', value: 8.6 },
        { key: 'def_flat', value: 50 }
      ]
    },
    {
      id: 'echo_cart_5',
      name: '风蚀晶蝶',
      cost: 1,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'hp_pct',
      mainStatValue: 22.8,
      equippedBy: 'cartethyia',
      slotIndex: 4,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 9.3 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'hp_pct', value: 9.4 },
        { key: 'basic_dmg', value: 10.9 },
        { key: 'energy_regen', value: 8.4 }
      ]
    },

    // 椿 (沉日劫明 5件套)
    {
      id: 'echo_cam_1',
      name: '梦魇·无冠者',
      cost: 4,
      level: 25,
      sonataSet: '沉日劫明',
      mainStatKey: 'crit_rate',
      mainStatValue: 22.0,
      equippedBy: 'camellya',
      slotIndex: 0,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 8.7 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'atk_pct', value: 10.1 },
        { key: 'basic_dmg', value: 10.9 },
        { key: 'atk_flat', value: 50 }
      ]
    },
    {
      id: 'echo_cam_2',
      name: '暗鬃狼',
      cost: 3,
      level: 25,
      sonataSet: '沉日劫明',
      mainStatKey: 'havoc_dmg',
      mainStatValue: 30.0,
      equippedBy: 'camellya',
      slotIndex: 1,
      substats: [
        { key: 'crit_rate', value: 9.3 },
        { key: 'crit_dmg', value: 16.2 },
        { key: 'basic_dmg', value: 9.4 },
        { key: 'energy_regen', value: 9.2 },
        { key: 'def_pct', value: 10.0 }
      ]
    },
    {
      id: 'echo_cam_3',
      name: '振铎乐师',
      cost: 3,
      level: 25,
      sonataSet: '沉日劫明',
      mainStatKey: 'havoc_dmg',
      mainStatValue: 30.0,
      equippedBy: 'camellya',
      slotIndex: 2,
      substats: [
        { key: 'crit_rate', value: 7.5 },
        { key: 'crit_dmg', value: 18.6 },
        { key: 'atk_pct', value: 9.4 },
        { key: 'basic_dmg', value: 8.6 },
        { key: 'hp_flat', value: 390 }
      ]
    },
    {
      id: 'echo_cam_4',
      name: '寂寞小姐',
      cost: 1,
      level: 25,
      sonataSet: '沉日劫明',
      mainStatKey: 'atk_pct',
      mainStatValue: 18.0,
      equippedBy: 'camellya',
      slotIndex: 3,
      substats: [
        { key: 'crit_rate', value: 9.9 },
        { key: 'crit_dmg', value: 17.4 },
        { key: 'atk_pct', value: 8.6 },
        { key: 'energy_regen', value: 10.0 },
        { key: 'def_flat', value: 40 }
      ]
    },
    {
      id: 'echo_cam_5',
      name: '呜咔咔',
      cost: 1,
      level: 25,
      sonataSet: '沉日劫明',
      mainStatKey: 'atk_pct',
      mainStatValue: 18.0,
      equippedBy: 'camellya',
      slotIndex: 4,
      substats: [
        { key: 'crit_rate', value: 8.1 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'basic_dmg', value: 10.1 },
        { key: 'atk_flat', value: 40 },
        { key: 'hp_pct', value: 7.9 }
      ]
    },

    // 珂莱塔 (凌冽决断之心 5件套 - 故意带有充能略偏低供诊断演示)
    {
      id: 'echo_carl_1',
      name: '异构武装',
      cost: 4,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'crit_rate',
      mainStatValue: 22.0,
      equippedBy: 'carlotta',
      slotIndex: 0,
      locked: true,
      substats: [
        { key: 'crit_rate', value: 10.5 },
        { key: 'crit_dmg', value: 21.0 },
        { key: 'atk_pct', value: 9.4 },
        { key: 'skill_dmg', value: 10.1 },
        { key: 'hp_flat', value: 360 }
      ]
    },
    {
      id: 'echo_carl_2',
      name: '冰棱构造体',
      cost: 3,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'glacio_dmg',
      mainStatValue: 30.0,
      equippedBy: 'carlotta',
      slotIndex: 1,
      substats: [
        { key: 'crit_rate', value: 8.7 },
        { key: 'crit_dmg', value: 17.4 },
        { key: 'skill_dmg', value: 10.9 },
        { key: 'atk_pct', value: 8.6 },
        { key: 'def_pct', value: 9.0 }
      ]
    },
    {
      id: 'echo_carl_3',
      name: '凛霜骑士',
      cost: 3,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'glacio_dmg',
      mainStatValue: 30.0,
      equippedBy: 'carlotta',
      slotIndex: 2,
      substats: [
        { key: 'crit_rate', value: 8.1 },
        { key: 'crit_dmg', value: 18.6 },
        { key: 'atk_pct', value: 10.1 },
        { key: 'energy_regen', value: 8.4 },
        { key: 'atk_flat', value: 50 }
      ]
    },
    {
      id: 'echo_carl_4',
      name: '寒霜幼灵',
      cost: 1,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'atk_pct',
      mainStatValue: 18.0,
      equippedBy: 'carlotta',
      slotIndex: 3,
      substats: [
        { key: 'crit_rate', value: 9.3 },
        { key: 'crit_dmg', value: 16.2 },
        { key: 'skill_dmg', value: 9.4 },
        { key: 'hp_pct', value: 7.1 },
        { key: 'def_flat', value: 50 }
      ]
    },
    {
      id: 'echo_carl_5',
      name: '镜面晶核',
      cost: 1,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'atk_pct',
      mainStatValue: 18.0,
      equippedBy: 'carlotta',
      slotIndex: 4,
      substats: [
        { key: 'crit_rate', value: 7.5 },
        { key: 'crit_dmg', value: 17.4 },
        { key: 'atk_pct', value: 9.4 },
        { key: 'skill_dmg', value: 8.6 },
        { key: 'energy_regen', value: 7.6 }
      ]
    },

    // 守岸人 (隐世回光 5件套)
    {
      id: 'echo_sk_1',
      name: '无归的谬误',
      cost: 4,
      level: 25,
      sonataSet: '隐世回光',
      mainStatKey: 'crit_dmg',
      mainStatValue: 44.0,
      equippedBy: 'shorekeeper',
      slotIndex: 0,
      locked: true,
      substats: [
        { key: 'energy_regen', value: 12.4 },
        { key: 'hp_pct', value: 10.9 },
        { key: 'crit_dmg', value: 18.6 },
        { key: 'hp_flat', value: 510 },
        { key: 'def_pct', value: 9.0 }
      ]
    },
    {
      id: 'echo_sk_2',
      name: '磐石守卫',
      cost: 3,
      level: 25,
      sonataSet: '隐世回光',
      mainStatKey: 'energy_regen',
      mainStatValue: 32.0,
      equippedBy: 'shorekeeper',
      slotIndex: 1,
      substats: [
        { key: 'energy_regen', value: 11.6 },
        { key: 'hp_pct', value: 10.1 },
        { key: 'crit_dmg', value: 17.4 },
        { key: 'hp_flat', value: 470 },
        { key: 'atk_flat', value: 40 }
      ]
    },
    {
      id: 'echo_sk_3',
      name: '巡哨机傀',
      cost: 3,
      level: 25,
      sonataSet: '隐世回光',
      mainStatKey: 'energy_regen',
      mainStatValue: 32.0,
      equippedBy: 'shorekeeper',
      slotIndex: 2,
      substats: [
        { key: 'energy_regen', value: 10.8 },
        { key: 'hp_pct', value: 9.4 },
        { key: 'crit_dmg', value: 16.2 },
        { key: 'hp_flat', value: 430 },
        { key: 'liberation_dmg', value: 7.9 }
      ]
    },
    {
      id: 'echo_sk_4',
      name: '呼咻咻',
      cost: 1,
      level: 25,
      sonataSet: '隐世回光',
      mainStatKey: 'hp_pct',
      mainStatValue: 22.8,
      equippedBy: 'shorekeeper',
      slotIndex: 3,
      substats: [
        { key: 'energy_regen', value: 10.0 },
        { key: 'hp_pct', value: 11.6 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'hp_flat', value: 540 },
        { key: 'def_flat', value: 50 }
      ]
    },
    {
      id: 'echo_sk_5',
      name: '游弋蝶',
      cost: 1,
      level: 25,
      sonataSet: '隐世回光',
      mainStatKey: 'hp_pct',
      mainStatValue: 22.8,
      equippedBy: 'shorekeeper',
      slotIndex: 4,
      substats: [
        { key: 'energy_regen', value: 10.8 },
        { key: 'hp_pct', value: 9.4 },
        { key: 'crit_dmg', value: 15.0 },
        { key: 'hp_flat', value: 390 },
        { key: 'atk_pct', value: 7.1 }
      ]
    },

    // 仓库极品胚子 / 候选声骸（供「胚子试穿对比」与「Top 20 榜」）
    {
      id: 'echo_bag_1',
      name: '芙露德莉斯·候选胚子',
      cost: 4,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'crit_rate',
      mainStatValue: 22.0,
      note: '满暴高爆伤试穿胚子',
      substats: [
        { key: 'crit_rate', value: 10.5 },
        { key: 'crit_dmg', value: 21.0 },
        { key: 'hp_pct', value: 11.6 },
        { key: 'basic_dmg', value: 10.9 },
        { key: 'energy_regen', value: 10.0 }
      ]
    },
    {
      id: 'echo_bag_2',
      name: '凯尔匹·双暴充能胚子',
      cost: 3,
      level: 25,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'aero_dmg',
      mainStatValue: 30.0,
      note: '高充能气动3C候选',
      substats: [
        { key: 'crit_rate', value: 9.9 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'energy_regen', value: 12.4 },
        { key: 'basic_dmg', value: 10.1 },
        { key: 'hp_pct', value: 8.6 }
      ]
    },
    {
      id: 'echo_bag_3',
      name: '角·极品衍射4C',
      cost: 4,
      level: 25,
      sonataSet: '浮星祛暗',
      mainStatKey: 'crit_rate',
      mainStatValue: 22.0,
      note: '今汐极品毕业胚',
      substats: [
        { key: 'crit_rate', value: 10.5 },
        { key: 'crit_dmg', value: 21.0 },
        { key: 'atk_pct', value: 10.9 },
        { key: 'skill_dmg', value: 11.6 },
        { key: 'energy_regen', value: 9.2 }
      ]
    },
    {
      id: 'echo_bag_4',
      name: '梦魇·燎照之骑',
      cost: 4,
      level: 25,
      sonataSet: '熔山裂谷',
      mainStatKey: 'crit_dmg',
      mainStatValue: 44.0,
      substats: [
        { key: 'crit_rate', value: 9.9 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'atk_pct', value: 10.1 },
        { key: 'skill_dmg', value: 9.4 },
        { key: 'energy_regen', value: 10.0 }
      ]
    },
    {
      id: 'echo_bag_5',
      name: '凛霜骑士·高充能替换件',
      cost: 3,
      level: 25,
      sonataSet: '凌冽决断之心',
      mainStatKey: 'glacio_dmg',
      mainStatValue: 30.0,
      note: '补足珂莱塔充能阈值',
      substats: [
        { key: 'crit_rate', value: 9.3 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'energy_regen', value: 12.4 },
        { key: 'skill_dmg', value: 10.1 },
        { key: 'atk_pct', value: 8.6 }
      ]
    },
    {
      id: 'echo_bag_6',
      name: '巡风幼隼·半成品胚子',
      cost: 1,
      level: 15,
      sonataSet: '愿戴荣光之旅',
      mainStatKey: 'hp_pct',
      mainStatValue: 15.2,
      note: '+15 三词条高roll胚子',
      substats: [
        { key: 'crit_rate', value: 9.9 },
        { key: 'crit_dmg', value: 19.8 },
        { key: 'hp_pct', value: 10.9 }
      ]
    }
  ]

  const builds: Record<string, ResonatorBuild> = {
    cartethyia: {
      resonatorId: 'cartethyia',
      level: 90,
      resonanceChain: 2,
      weaponName: '不屈命定之冠',
      weaponLevel: 90,
      weaponRank: 1,
      setCritRateBonus: 10.0,
      equippedEchoIds: ['echo_cart_1', 'echo_cart_2', 'echo_cart_3', 'echo_cart_4', 'echo_cart_5']
    },
    camellya: {
      resonatorId: 'camellya',
      level: 90,
      resonanceChain: 1,
      weaponName: '裁春',
      weaponLevel: 90,
      weaponRank: 1,
      weaponCritRateBonus: 24.3,
      equippedEchoIds: ['echo_cam_1', 'echo_cam_2', 'echo_cam_3', 'echo_cam_4', 'echo_cam_5']
    },
    carlotta: {
      resonatorId: 'carlotta',
      level: 90,
      resonanceChain: 0,
      weaponName: '死与舞',
      weaponLevel: 90,
      weaponRank: 1,
      weaponCritDmgBonus: 72.0,
      equippedEchoIds: ['echo_carl_1', 'echo_carl_2', 'echo_carl_3', 'echo_carl_4', 'echo_carl_5']
    },
    shorekeeper: {
      resonatorId: 'shorekeeper',
      level: 90,
      resonanceChain: 1,
      weaponName: '星序协响',
      weaponLevel: 90,
      weaponRank: 1,
      weaponErBonus: 77.0,
      equippedEchoIds: ['echo_sk_1', 'echo_sk_2', 'echo_sk_3', 'echo_sk_4', 'echo_sk_5']
    }
  }

  return { inventory, builds }
}

export function createDemoProfiles(): UidProfile[] {
  // 国服主号: 总计 1,280 抽 · 24 金 (与视频演示口径一致)
  const cnScripted: ScriptedFiveStar[] = [
    // 角色活动唤取 (15 金, 共 728 抽 + 37 已垫 = 765 抽)
    { banner: '1', name: '忌炎', resourceType: '角色', pity: 42, date: '2024-05-26' },
    { banner: '1', name: '吟霖', resourceType: '角色', pity: 68, date: '2024-06-10' },
    { banner: '1', name: '维里奈', resourceType: '角色', pity: 31, date: '2024-07-02' },
    { banner: '1', name: '今汐', resourceType: '角色', pity: 71, date: '2024-07-05' },
    { banner: '1', name: '长离', resourceType: '角色', pity: 27, date: '2024-07-24' },
    { banner: '1', name: '守岸人', resourceType: '角色', pity: 54, date: '2024-10-03' },
    { banner: '1', name: '守岸人', resourceType: '角色', pity: 19, date: '2024-10-08' },
    { banner: '1', name: '椿', resourceType: '角色', pity: 67, date: '2024-11-16' },
    { banner: '1', name: '安可', resourceType: '角色', pity: 73, date: '2024-11-22' },
    { banner: '1', name: '椿', resourceType: '角色', pity: 44, date: '2024-11-25' },
    { banner: '1', name: '珂莱塔', resourceType: '角色', pity: 58, date: '2025-01-05' },
    { banner: '1', name: '菲比', resourceType: '角色', pity: 33, date: '2025-02-18' },
    { banner: '1', name: '赞妮', resourceType: '角色', pity: 69, date: '2025-05-03' },
    { banner: '1', name: '卡提希娅', resourceType: '角色', pity: 48, date: '2025-06-15' },
    { banner: '1', name: '卡提希娅', resourceType: '角色', pity: 24, date: '2025-06-16' },
    // 武器活动唤取 (6 金, 共 317 抽 + 22 已垫 = 339 抽)
    { banner: '2', name: '时和岁稔', resourceType: '武器', pity: 62, date: '2024-07-06' },
    { banner: '2', name: '星序协响', resourceType: '武器', pity: 49, date: '2024-10-04' },
    { banner: '2', name: '裁春', resourceType: '武器', pity: 68, date: '2024-11-17' },
    { banner: '2', name: '死与舞', resourceType: '武器', pity: 36, date: '2025-01-06' },
    { banner: '2', name: '焰光裁定', resourceType: '武器', pity: 71, date: '2025-05-04' },
    { banner: '2', name: '不屈命定之冠', resourceType: '武器', pity: 31, date: '2025-06-15' },
    // 常驻武器/角色 (3 金, 共 166 抽 + 10 已垫 = 176 抽)
    { banner: '4', name: '千古洑流', resourceType: '武器', pity: 66, date: '2024-08-20' },
    { banner: '4', name: '停驻之烟', resourceType: '武器', pity: 52, date: '2024-12-12' },
    { banner: '3', name: '维里奈', resourceType: '角色', pity: 48, date: '2025-03-11' }
  ]

  const cnRecords = generateBannerRecords(108429301, cnScripted, {
    '1': { count: 37, date: '2025-06-22' },
    '2': { count: 22, date: '2025-06-22' },
    '4': { count: 10, date: '2025-06-20' }
  })

  const { inventory: cnInventory, builds: cnBuilds } = buildDemoEchoInventoryCN()

  // 亚服小号: 642 抽 · 11 金
  const globalScripted: ScriptedFiveStar[] = [
    { banner: '1', name: '今汐', resourceType: '角色', pity: 56, date: '2024-07-10' },
    { banner: '1', name: '卡卡罗', resourceType: '角色', pity: 72, date: '2024-10-05' },
    { banner: '1', name: '守岸人', resourceType: '角色', pity: 64, date: '2024-10-12' },
    { banner: '1', name: '椿', resourceType: '角色', pity: 38, date: '2024-11-20' },
    { banner: '1', name: '珂莱塔', resourceType: '角色', pity: 71, date: '2025-01-12' },
    { banner: '1', name: '凌阳', resourceType: '角色', pity: 29, date: '2025-03-01' },
    { banner: '1', name: '卡提希娅', resourceType: '角色', pity: 67, date: '2025-06-18' },
    { banner: '2', name: '裁春', resourceType: '武器', pity: 64, date: '2024-11-21' },
    { banner: '2', name: '死与舞', resourceType: '武器', pity: 45, date: '2025-01-13' },
    { banner: '2', name: '不屈命定之冠', resourceType: '武器', pity: 51, date: '2025-06-19' },
    { banner: '4', name: '千古洑流', resourceType: '武器', pity: 58, date: '2025-04-04' }
  ]

  const globalRecords = generateBannerRecords(702918442, globalScripted, {
    '1': { count: 19, date: '2025-06-25' },
    '2': { count: 8, date: '2025-06-25' }
  })

  const now = new Date().toISOString()

  return [
    {
      uid: '108429301',
      label: '国服主号 (演示)',
      region: 'cn',
      isDemo: true,
      createdAt: now,
      updatedAt: now,
      records: cnRecords,
      echoInventory: cnInventory,
      builds: cnBuilds,
      plannerDraft: {
        astrite: 14880,
        radiantTide: 18,
        forgingTide: 12,
        afterglowCoral: 200,
        useCoralForPulls: true,
        daysUntilEnd: 21,
        hasLuniteSub: true,
        hasPodcast: true,
        towerPeriods: 2,
        eventAstrite: 2400,
        targetCharCopies: 1,
        targetWeaponCopies: 1
      }
    },
    {
      uid: '702918442',
      label: '亚服小号 (演示)',
      region: 'global',
      isDemo: true,
      createdAt: now,
      updatedAt: now,
      records: globalRecords,
      echoInventory: cnInventory.slice(0, 10),
      builds: {
        cartethyia: cnBuilds.cartethyia,
        camellya: cnBuilds.camellya
      },
      plannerDraft: {
        astrite: 8200,
        radiantTide: 10,
        forgingTide: 5,
        afterglowCoral: 80,
        useCoralForPulls: false,
        daysUntilEnd: 14,
        hasLuniteSub: true,
        hasPodcast: false,
        towerPeriods: 1,
        eventAstrite: 1600,
        targetCharCopies: 1,
        targetWeaponCopies: 0
      }
    }
  ]
}
