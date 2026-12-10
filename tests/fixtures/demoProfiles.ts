import type {
  BannerType,
  EchoCost,
  EchoItem,
  GachaRecord,
  MainStatKey,
  ResonatorBuild,
  SubstatKey,
  UidProfile
} from '../../src/shared/types/domain'

const FOUR_STARS: [string, '角色' | '武器', number][] = [
  ['散华', '角色', 1102], ['莫特斐', '角色', 1204], ['丹瑾', '角色', 1602], ['白芷', '角色', 1103],
  ['桃祈', '角色', 1601], ['秧秧', '角色', 1402], ['炽霞', '角色', 1202],
  ['奇幻变奏', '武器', 21050024], ['行进序曲', '武器', 21020024], ['异响空灵', '武器', 21010024], ['华彩乐段', '武器', 21030024]
]
const THREE_STARS: [string, number][] = [
  ['源能迅刀·测肆', 21020013], ['远行者长刃·洞察', 21010013], ['戍关佩枪·平澜', 21030013],
  ['源能臂铠·测肆', 21040013], ['远行者音感仪·探知', 21050013]
]

type FiveStarSpec = [BannerType, string, '角色' | '武器', number, string]

function generateRecords(
  seed: number,
  scripted: FiveStarSpec[],
  trailing: Partial<Record<BannerType, [number, string]>>
): GachaRecord[] {
  let state = seed >>> 0
  const rand = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296)
  const records: GachaRecord[] = []
  let seq = 1
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  const fmt = (date: string, sec: number) => {
    const d = new Date(Date.parse(`${date}T12:00:00Z`) + sec * 1000)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  }
  const pushFiller = (banner: BannerType, count: number, date: string) => {
    for (let i = 0; i < count; i++) {
      const is4 = (i + 1) % 10 === 0 || rand() < 0.08
      const time = fmt(date, seq * 2)
      if (is4) {
        const [name, resourceType, resourceId] = FOUR_STARS[Math.floor(rand() * FOUR_STARS.length)]
        records.push({ id: `demo_${seed}_${seq++}`, cardPoolType: banner, resourceId, qualityLevel: 4, resourceType, name, count: 1, time })
      } else {
        const [name, resourceId] = THREE_STARS[Math.floor(rand() * THREE_STARS.length)]
        records.push({ id: `demo_${seed}_${seq++}`, cardPoolType: banner, resourceId, qualityLevel: 3, resourceType: '武器', name, count: 1, time })
      }
    }
  }
  for (const [banner, name, resourceType, pity, date] of scripted) {
    if (pity > 1) pushFiller(banner, pity - 1, date)
    records.push({ id: `demo_${seed}_${seq++}`, cardPoolType: banner, resourceId: 1000 + seq, qualityLevel: 5, resourceType, name, count: 1, time: fmt(date, seq * 2) })
  }
  for (const [b, t] of Object.entries(trailing) as [BannerType, [number, string]][]) {
    if (t && t[0] > 0) pushFiller(b, t[0], t[1])
  }
  return records
}

type EchoSpec = [
  string, string, EchoCost, number, string, MainStatKey, number, [SubstatKey, number][],
  string?, number?, boolean?, string?
]

const ECHO_SPECS: EchoSpec[] = [
  ['echo_cart_1', '芙露德莉斯·共鸣核', 4, 25, '愿戴荣光之旅', 'crit_dmg', 44, [['crit_rate', 9.9], ['crit_dmg', 19.8], ['hp_pct', 10.1], ['basic_dmg', 9.4], ['energy_regen', 9.2]], 'cartethyia', 0, true],
  ['echo_cart_2', '荣光狮鹫·风鸣', 3, 25, '愿戴荣光之旅', 'aero_dmg', 30, [['crit_rate', 9.3], ['crit_dmg', 18.6], ['hp_pct', 10.9], ['basic_dmg', 10.1], ['hp_flat', 470]], 'cartethyia', 1, true],
  ['echo_cart_3', '凯尔匹·潮汐使者', 3, 25, '愿戴荣光之旅', 'hp_pct', 30, [['crit_rate', 8.7], ['crit_dmg', 21], ['hp_pct', 9.4], ['energy_regen', 10.8], ['liberation_dmg', 8.6]], 'cartethyia', 2, true],
  ['echo_cart_4', '巡风幼隼', 1, 25, '愿戴荣光之旅', 'hp_pct', 22.8, [['crit_rate', 10.5], ['crit_dmg', 17.4], ['hp_pct', 11.6], ['basic_dmg', 8.6], ['def_flat', 50]], 'cartethyia', 3, true],
  ['echo_cart_5', '风蚀晶蝶', 1, 25, '愿戴荣光之旅', 'hp_pct', 22.8, [['crit_rate', 9.3], ['crit_dmg', 19.8], ['hp_pct', 9.4], ['basic_dmg', 10.9], ['energy_regen', 8.4]], 'cartethyia', 4, true],
  ['echo_cam_1', '梦魇·无冠者', 4, 25, '沉日劫明', 'crit_rate', 22, [['crit_rate', 8.7], ['crit_dmg', 19.8], ['atk_pct', 10.1], ['basic_dmg', 10.9], ['atk_flat', 50]], 'camellya', 0, true],
  ['echo_cam_2', '暗鬃狼', 3, 25, '沉日劫明', 'havoc_dmg', 30, [['crit_rate', 9.3], ['crit_dmg', 16.2], ['basic_dmg', 9.4], ['energy_regen', 9.2], ['def_pct', 10]], 'camellya', 1],
  ['echo_cam_3', '振铎乐师', 3, 25, '沉日劫明', 'havoc_dmg', 30, [['crit_rate', 7.5], ['crit_dmg', 18.6], ['atk_pct', 9.4], ['basic_dmg', 8.6], ['hp_flat', 390]], 'camellya', 2],
  ['echo_cam_4', '寂寞小姐', 1, 25, '沉日劫明', 'atk_pct', 18, [['crit_rate', 9.9], ['crit_dmg', 17.4], ['atk_pct', 8.6], ['energy_regen', 10], ['def_flat', 40]], 'camellya', 3],
  ['echo_cam_5', '呜咔咔', 1, 25, '沉日劫明', 'atk_pct', 18, [['crit_rate', 8.1], ['crit_dmg', 19.8], ['basic_dmg', 10.1], ['atk_flat', 40], ['hp_pct', 7.9]], 'camellya', 4],
  ['echo_carl_1', '异构武装', 4, 25, '凌冽决断之心', 'crit_rate', 22, [['crit_rate', 10.5], ['crit_dmg', 21], ['atk_pct', 9.4], ['skill_dmg', 10.1], ['hp_flat', 360]], 'carlotta', 0, true],
  ['echo_carl_2', '冰棱构造体', 3, 25, '凌冽决断之心', 'glacio_dmg', 30, [['crit_rate', 8.7], ['crit_dmg', 17.4], ['skill_dmg', 10.9], ['atk_pct', 8.6], ['def_pct', 9]], 'carlotta', 1],
  ['echo_carl_3', '凛霜骑士', 3, 25, '凌冽决断之心', 'glacio_dmg', 30, [['crit_rate', 8.1], ['crit_dmg', 18.6], ['atk_pct', 10.1], ['energy_regen', 8.4], ['atk_flat', 50]], 'carlotta', 2],
  ['echo_carl_4', '寒霜幼灵', 1, 25, '凌冽决断之心', 'atk_pct', 18, [['crit_rate', 9.3], ['crit_dmg', 16.2], ['skill_dmg', 9.4], ['hp_pct', 7.1], ['def_flat', 50]], 'carlotta', 3],
  ['echo_carl_5', '镜面晶核', 1, 25, '凌冽决断之心', 'atk_pct', 18, [['crit_rate', 7.5], ['crit_dmg', 17.4], ['atk_pct', 9.4], ['skill_dmg', 8.6], ['energy_regen', 7.6]], 'carlotta', 4],
  ['echo_sk_1', '无归的谬误', 4, 25, '隐世回光', 'crit_dmg', 44, [['energy_regen', 12.4], ['hp_pct', 10.9], ['crit_dmg', 18.6], ['hp_flat', 510], ['def_pct', 9]], 'shorekeeper', 0, true],
  ['echo_sk_2', '磐石守卫', 3, 25, '隐世回光', 'energy_regen', 32, [['energy_regen', 11.6], ['hp_pct', 10.1], ['crit_dmg', 17.4], ['hp_flat', 470], ['atk_flat', 40]], 'shorekeeper', 1],
  ['echo_sk_3', '巡哨机傀', 3, 25, '隐世回光', 'energy_regen', 32, [['energy_regen', 10.8], ['hp_pct', 9.4], ['crit_dmg', 16.2], ['hp_flat', 430], ['liberation_dmg', 7.9]], 'shorekeeper', 2],
  ['echo_sk_4', '呼咻咻', 1, 25, '隐世回光', 'hp_pct', 22.8, [['energy_regen', 10], ['hp_pct', 11.6], ['crit_dmg', 19.8], ['hp_flat', 540], ['def_flat', 50]], 'shorekeeper', 3],
  ['echo_sk_5', '游弋蝶', 1, 25, '隐世回光', 'hp_pct', 22.8, [['energy_regen', 10.8], ['hp_pct', 9.4], ['crit_dmg', 15], ['hp_flat', 390], ['atk_pct', 7.1]], 'shorekeeper', 4],
  ['echo_bag_1', '芙露德莉斯·候选胚子', 4, 25, '愿戴荣光之旅', 'crit_rate', 22, [['crit_rate', 10.5], ['crit_dmg', 21], ['hp_pct', 11.6], ['basic_dmg', 10.9], ['energy_regen', 10]], undefined, undefined, undefined, '满暴高爆伤试穿胚子'],
  ['echo_bag_2', '凯尔匹·双暴充能胚子', 3, 25, '愿戴荣光之旅', 'aero_dmg', 30, [['crit_rate', 9.9], ['crit_dmg', 19.8], ['energy_regen', 12.4], ['basic_dmg', 10.1], ['hp_pct', 8.6]], undefined, undefined, undefined, '高充能气动3C候选'],
  ['echo_bag_3', '角·极品衍射4C', 4, 25, '浮星祛暗', 'crit_rate', 22, [['crit_rate', 10.5], ['crit_dmg', 21], ['atk_pct', 10.9], ['skill_dmg', 11.6], ['energy_regen', 9.2]], undefined, undefined, undefined, '今汐极品毕业胚'],
  ['echo_bag_4', '梦魇·燎照之骑', 4, 25, '熔山裂谷', 'crit_dmg', 44, [['crit_rate', 9.9], ['crit_dmg', 19.8], ['atk_pct', 10.1], ['skill_dmg', 9.4], ['energy_regen', 10]]],
  ['echo_bag_5', '凛霜骑士·高充能替换件', 3, 25, '凌冽决断之心', 'glacio_dmg', 30, [['crit_rate', 9.3], ['crit_dmg', 19.8], ['energy_regen', 12.4], ['skill_dmg', 10.1], ['atk_pct', 8.6]], undefined, undefined, undefined, '补足珂莱塔充能阈值'],
  ['echo_bag_6', '巡风幼隼·半成品胚子', 1, 15, '愿戴荣光之旅', 'hp_pct', 15.2, [['crit_rate', 9.9], ['crit_dmg', 19.8], ['hp_pct', 10.9]], undefined, undefined, undefined, '+15 三词条高roll胚子']
]

function buildDemoEchoes(): { inventory: EchoItem[]; builds: Record<string, ResonatorBuild> } {
  const inventory: EchoItem[] = ECHO_SPECS.map(([id, name, cost, level, sonataSet, mainStatKey, mainStatValue, subs, equippedBy, slotIndex, locked, note]) => ({
    id, name, cost, level, sonataSet, mainStatKey, mainStatValue,
    substats: subs.map(([key, value]) => ({ key, value })),
    ...(equippedBy ? { equippedBy } : {}),
    ...(slotIndex !== undefined ? { slotIndex } : {}),
    ...(locked ? { locked } : {}),
    ...(note ? { note } : {})
  }))
  const builds: Record<string, ResonatorBuild> = {
    cartethyia: { resonatorId: 'cartethyia', level: 90, resonanceChain: 2, weaponName: '不屈命定之冠', weaponLevel: 90, weaponRank: 1, setCritRateBonus: 10, equippedEchoIds: ['echo_cart_1', 'echo_cart_2', 'echo_cart_3', 'echo_cart_4', 'echo_cart_5'] },
    camellya: { resonatorId: 'camellya', level: 90, resonanceChain: 1, weaponName: '裁春', weaponLevel: 90, weaponRank: 1, weaponCritRateBonus: 24.3, equippedEchoIds: ['echo_cam_1', 'echo_cam_2', 'echo_cam_3', 'echo_cam_4', 'echo_cam_5'] },
    carlotta: { resonatorId: 'carlotta', level: 90, resonanceChain: 0, weaponName: '死与舞', weaponLevel: 90, weaponRank: 1, weaponCritDmgBonus: 72, equippedEchoIds: ['echo_carl_1', 'echo_carl_2', 'echo_carl_3', 'echo_carl_4', 'echo_carl_5'] },
    shorekeeper: { resonatorId: 'shorekeeper', level: 90, resonanceChain: 1, weaponName: '星序协响', weaponLevel: 90, weaponRank: 1, weaponErBonus: 77, equippedEchoIds: ['echo_sk_1', 'echo_sk_2', 'echo_sk_3', 'echo_sk_4', 'echo_sk_5'] }
  }
  return { inventory, builds }
}

const CN_SCRIPTED: FiveStarSpec[] = [
  ['1', '忌炎', '角色', 42, '2024-05-26'], ['1', '吟霖', '角色', 68, '2024-06-10'], ['1', '维里奈', '角色', 31, '2024-07-02'],
  ['1', '今汐', '角色', 71, '2024-07-05'], ['1', '长离', '角色', 27, '2024-07-24'], ['1', '守岸人', '角色', 54, '2024-10-03'],
  ['1', '守岸人', '角色', 19, '2024-10-08'], ['1', '椿', '角色', 67, '2024-11-16'], ['1', '安可', '角色', 73, '2024-11-22'],
  ['1', '椿', '角色', 44, '2024-11-25'], ['1', '珂莱塔', '角色', 58, '2025-01-05'], ['1', '菲比', '角色', 33, '2025-02-18'],
  ['1', '赞妮', '角色', 69, '2025-05-03'], ['1', '卡提希娅', '角色', 48, '2025-06-15'], ['1', '卡提希娅', '角色', 24, '2025-06-16'],
  ['2', '时和岁稔', '武器', 62, '2024-07-06'], ['2', '星序协响', '武器', 49, '2024-10-04'], ['2', '裁春', '武器', 68, '2024-11-17'],
  ['2', '死与舞', '武器', 36, '2025-01-06'], ['2', '焰光裁定', '武器', 71, '2025-05-04'], ['2', '不屈命定之冠', '武器', 31, '2025-06-15'],
  ['4', '千古洑流', '武器', 66, '2024-08-20'], ['4', '停驻之烟', '武器', 52, '2024-12-12'], ['3', '维里奈', '角色', 48, '2025-03-11']
]

const GLOBAL_SCRIPTED: FiveStarSpec[] = [
  ['1', '今汐', '角色', 56, '2024-07-10'], ['1', '卡卡罗', '角色', 72, '2024-10-05'], ['1', '守岸人', '角色', 64, '2024-10-12'],
  ['1', '椿', '角色', 38, '2024-11-20'], ['1', '珂莱塔', '角色', 71, '2025-01-12'], ['1', '凌阳', '角色', 29, '2025-03-01'],
  ['1', '卡提希娅', '角色', 67, '2025-06-18'], ['2', '裁春', '武器', 64, '2024-11-21'], ['2', '死与舞', '武器', 45, '2025-01-13'],
  ['2', '不屈命定之冠', '武器', 51, '2025-06-19'], ['4', '千古洑流', '武器', 58, '2025-04-04']
]

export function createDemoProfiles(): UidProfile[] {
  const cnRecords = generateRecords(108429301, CN_SCRIPTED, { '1': [37, '2025-06-22'], '2': [22, '2025-06-22'], '4': [10, '2025-06-20'] })
  const globalRecords = generateRecords(702918442, GLOBAL_SCRIPTED, { '1': [19, '2025-06-25'], '2': [8, '2025-06-25'] })
  const { inventory: cnInventory, builds: cnBuilds } = buildDemoEchoes()
  const now = new Date().toISOString()

  return [
    {
      uid: '108429301', label: '国服主号 (演示)', region: 'cn', isDemo: true, createdAt: now, updatedAt: now,
      records: cnRecords, echoInventory: cnInventory, builds: cnBuilds,
      plannerDraft: { astrite: 14880, radiantTide: 18, forgingTide: 12, afterglowCoral: 200, useCoralForPulls: true, daysUntilEnd: 21, hasLuniteSub: true, hasPodcast: true, towerPeriods: 2, eventAstrite: 2400, targetCharCopies: 1, targetWeaponCopies: 1 }
    },
    {
      uid: '702918442', label: '亚服小号 (演示)', region: 'global', isDemo: true, createdAt: now, updatedAt: now,
      records: globalRecords, echoInventory: cnInventory.slice(0, 10),
      builds: { cartethyia: cnBuilds.cartethyia, camellya: cnBuilds.camellya },
      plannerDraft: { astrite: 8200, radiantTide: 10, forgingTide: 5, afterglowCoral: 80, useCoralForPulls: false, daysUntilEnd: 14, hasLuniteSub: true, hasPodcast: false, towerPeriods: 1, eventAstrite: 1600, targetCharCopies: 1, targetWeaponCopies: 0 }
    }
  ]
}
