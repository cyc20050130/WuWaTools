import {
  BANNER_LABELS,
  DEFAULT_VERSION_WINDOWS,
  STANDARD_FIVE_STAR_CHARS
} from '../data/wuwaCatalog'
import type {
  BannerAnalytics,
  BannerType,
  DistributionPoint,
  FiveStarPullItem,
  GachaAnalyticsSummary,
  GachaRecord,
  PityTier,
  VersionWindow
} from '../types/domain'

const ALL_BANNERS: BannerType[] = ['1', '2', '3', '4', '5', '6', '7']

/**
 * 鸣潮官方 5 星单抽递增概率模型 (1..80 抽)
 * 1~65: 0.8% 基础概率
 * 66~70: 每抽 +4%
 * 71~75: 每抽 +8%
 * 76~79: 每抽 +10% (上限 100%)
 * 80: 100% 硬保底
 */
export function getWuWaFiveStarRateAtPull(pull: number): number {
  if (pull <= 0) return 0
  if (pull <= 65) return 0.008
  if (pull <= 70) return Math.min(1, 0.008 + (pull - 65) * 0.04)
  if (pull <= 75) return Math.min(1, 0.208 + (pull - 70) * 0.08)
  if (pull < 80) return Math.min(1, 0.608 + (pull - 75) * 0.1)
  return 1
}

/**
 * 计算单次 5 星在每一抽 (index 1..80) 精确出货的理论 PMF
 */
export function getTheoreticalFiveStarPmf(startPity = 0): number[] {
  const remaining = Math.max(1, 80 - startPity)
  const pmf = new Array<number>(remaining + 1).fill(0)
  let survival = 1
  for (let step = 1; step <= remaining; step++) {
    const pullNumber = startPity + step
    const p = getWuWaFiveStarRateAtPull(pullNumber)
    pmf[step] = survival * p
    survival *= 1 - p
  }
  return pmf
}

export function classifyPityTier(pity: number): PityTier {
  if (pity <= 35) return 'super_lucky'
  if (pity <= 50) return 'lucky'
  if (pity <= 65) return 'normal'
  if (pity <= 75) return 'pity'
  return 'hard_pity'
}

export const PITY_TIER_META: Record<
  PityTier,
  { label: string; range: string; color: string }
> = {
  super_lucky: { label: '大欧', range: '≤35', color: '#22c55e' },
  lucky: { label: '欧', range: '36-50', color: '#2dd4bf' },
  normal: { label: '正常', range: '51-65', color: '#eab308' },
  pity: { label: '保底', range: '66-75', color: '#f97316' },
  hard_pity: { label: '吃满', range: '76+', color: '#ef4444' }
}

/**
 * 将记录按时间升序排列（相同时间戳保持原始导入顺序）
 */
export function sortRecordsChronologically(records: GachaRecord[]): GachaRecord[] {
  return records
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => {
      if (a.r.time !== b.r.time) {
        return a.r.time.localeCompare(b.r.time)
      }
      return a.idx - b.idx
    })
    .map((x) => x.r)
}

export function analyzeGachaRecords(records: GachaRecord[]): GachaAnalyticsSummary {
  const ordered = sortRecordsChronologically(records)
  const grouped = {} as Record<BannerType, GachaRecord[]>
  for (const b of ALL_BANNERS) grouped[b] = []

  for (const rec of ordered) {
    const bucket = grouped[rec.cardPoolType] ?? grouped['1']
    bucket.push(rec)
  }

  const banners = {} as Record<BannerType, BannerAnalytics>
  const allFiveStarPities: number[] = []
  let fiveStarCharCount = 0
  let fiveStarWeaponCount = 0

  for (const bannerType of ALL_BANNERS) {
    const list = grouped[bannerType]
    let pity = 0
    let fourStarCount = 0
    let isGuaranteed = false
    let win5050Count = 0
    let lose5050Count = 0
    const fiveStars: FiveStarPullItem[] = []

    list.forEach((record, index) => {
      pity += 1
      if (record.qualityLevel === 4) {
        fourStarCount += 1
      } else if (record.qualityLevel === 5) {
        const isLimitedChar = bannerType === '1'
        const isOffBanner = isLimitedChar && STANDARD_FIVE_STAR_CHARS.has(record.name)

        if (isLimitedChar) {
          if (!isGuaranteed) {
            if (isOffBanner) {
              lose5050Count += 1
            } else {
              win5050Count += 1
            }
          }
        }

        fiveStars.push({
          record,
          pity,
          tier: classifyPityTier(pity),
          isOffBanner,
          isGuaranteed: isLimitedChar ? isGuaranteed : false,
          indexInBanner: index
        })

        allFiveStarPities.push(pity)
        if (record.resourceType === '角色') fiveStarCharCount += 1
        else fiveStarWeaponCount += 1

        if (isLimitedChar) {
          isGuaranteed = isOffBanner
        }
        pity = 0
      }
    })

    const avgPity =
      fiveStars.length > 0
        ? fiveStars.reduce((sum, item) => sum + item.pity, 0) / fiveStars.length
        : 0

    const total5050 = win5050Count + lose5050Count

    banners[bannerType] = {
      bannerType,
      bannerName: BANNER_LABELS[bannerType],
      totalPulls: list.length,
      fiveStarCount: fiveStars.length,
      fourStarCount,
      currentPity: pity,
      nextGuaranteed: bannerType === '1' ? isGuaranteed : false,
      avgFiveStarPity: Number(avgPity.toFixed(1)),
      win5050Count,
      lose5050Count,
      win5050Rate: total5050 > 0 ? win5050Count / total5050 : null,
      fiveStars
    }
  }

  const fiveStarTotal = allFiveStarPities.length
  const avgFiveStarPity =
    fiveStarTotal > 0
      ? Number(
          (allFiveStarPities.reduce((sum, p) => sum + p, 0) / fiveStarTotal).toFixed(1)
        )
      : 0

  const limitedBanner = banners['1']
  const weaponBanner = banners['2']

  // 欧非综合评级（基于平均出金抽数 + 小保底不歪率）
  let luckRating: GachaAnalyticsSummary['luckRating'] = '稳健'
  if (fiveStarTotal > 0) {
    const winBonus =
      limitedBanner.win5050Rate !== null ? (limitedBanner.win5050Rate - 0.5) * 18 : 0
    const score = 54 - avgFiveStarPity + winBonus
    if (score >= 10) luckRating = '大欧皇'
    else if (score >= 3) luckRating = '欧皇'
    else if (score >= -4) luckRating = '稳健'
    else if (score >= -11) luckRating = '微非'
    else luckRating = '非酋'
  }

  // 构建「出金分布 vs 理论曲线」（每 5 抽一个桶，共 16 桶 1-5 .. 76-80）
  const pmf = getTheoreticalFiveStarPmf(0)
  const distributionCurve: DistributionPoint[] = []
  for (let start = 1; start <= 76; start += 5) {
    const end = Math.min(80, start + 4)
    const actualCount = allFiveStarPities.filter((p) => p >= start && p <= end).length
    let theoreticalRate = 0
    for (let k = start; k <= end; k++) {
      theoreticalRate += pmf[k] ?? 0
    }
    distributionCurve.push({
      pullRangeLabel: `${start}-${end}`,
      pullCenter: Math.round((start + end) / 2),
      actualCount,
      actualRate: fiveStarTotal > 0 ? actualCount / fiveStarTotal : 0,
      theoreticalRate
    })
  }

  return {
    totalPulls: ordered.length,
    fiveStarTotal,
    fiveStarCharCount,
    fiveStarWeaponCount,
    avgFiveStarPity,
    win5050Rate: limitedBanner.win5050Rate,
    currentLimitedCharPity: limitedBanner.currentPity,
    nextLimitedCharGuaranteed: limitedBanner.nextGuaranteed,
    currentLimitedWeaponPity: weaponBanner.currentPity,
    luckRating,
    banners,
    distributionCurve
  }
}

export interface VersionSummaryItem {
  version: string
  title: string
  dateRange: string
  totalPulls: number
  fiveStars: FiveStarPullItem[]
  avgPity: number
}

export function buildVersionSummaries(
  records: GachaRecord[],
  versionWindows: VersionWindow[] = DEFAULT_VERSION_WINDOWS
): VersionSummaryItem[] {
  const analytics = analyzeGachaRecords(records)
  const allFiveStars: FiveStarPullItem[] = []
  for (const b of ALL_BANNERS) {
    allFiveStars.push(...analytics.banners[b].fiveStars)
  }

  const ordered = sortRecordsChronologically(records)

  return versionWindows
    .map((win) => {
      const pullsInWindow = ordered.filter((r) => {
        const day = r.time.slice(0, 10)
        return day >= win.start && day <= win.end
      })
      const fivesInWindow = allFiveStars
        .filter((f) => {
          const day = f.record.time.slice(0, 10)
          return day >= win.start && day <= win.end
        })
        .sort((a, b) => a.record.time.localeCompare(b.record.time))

      const avgPity =
        fivesInWindow.length > 0
          ? Number(
              (
                fivesInWindow.reduce((sum, item) => sum + item.pity, 0) /
                fivesInWindow.length
              ).toFixed(1)
            )
          : 0

      return {
        version: win.version,
        title: win.title,
        dateRange: `${win.start} ~ ${win.end === '2027-12-31' ? '至今' : win.end}`,
        totalPulls: pullsInWindow.length,
        fiveStars: fivesInWindow,
        avgPity
      }
    })
    .filter((v) => v.totalPulls > 0 || v.fiveStars.length > 0)
    .reverse()
}

export interface ArchiveCollectionItem {
  name: string
  resourceType: '角色' | '武器'
  rarity: 4 | 5
  count: number
  firstObtainedAt?: string
  lastObtainedAt?: string
}

export function buildArchiveCollection(records: GachaRecord[]): {
  characters: Map<string, ArchiveCollectionItem>
  weapons: Map<string, ArchiveCollectionItem>
} {
  const ordered = sortRecordsChronologically(records)
  const characters = new Map<string, ArchiveCollectionItem>()
  const weapons = new Map<string, ArchiveCollectionItem>()

  for (const rec of ordered) {
    if (rec.qualityLevel < 4) continue
    const target = rec.resourceType === '角色' ? characters : weapons
    const existing = target.get(rec.name)
    if (existing) {
      existing.count += 1
      existing.lastObtainedAt = rec.time
    } else {
      target.set(rec.name, {
        name: rec.name,
        resourceType: rec.resourceType,
        rarity: rec.qualityLevel as 4 | 5,
        count: 1,
        firstObtainedAt: rec.time,
        lastObtainedAt: rec.time
      })
    }
  }

  return { characters, weapons }
}
