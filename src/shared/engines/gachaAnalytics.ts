import { BANNER_LABELS, DEFAULT_VERSION_WINDOWS, STANDARD_FIVE_STAR_CHARS } from '../data/wuwaCatalog'
import type {
  BannerAnalytics, BannerType, DistributionPoint, FiveStarPullItem,
  GachaAnalyticsSummary, GachaRecord, PityTier, VersionWindow
} from '../types/domain'

const ALL_BANNERS: readonly BannerType[] = ['1', '2', '3', '4', '5', '6', '7']
const RATE_TABLE = new Float64Array(81)
const PMF_ZERO = new Float64Array(81)
export const SURVIVAL_FROM_ZERO = new Float64Array(81)
const THEORETICAL_BUCKET_RATES = new Float64Array(16)
const PMF_CACHE: (Float64Array | undefined)[] = new Array(80)

{
  SURVIVAL_FROM_ZERO[0] = 1
  let surv = 1
  for (let p = 1; p <= 80; p++) {
    const r = p <= 65 ? 0.008 : p <= 70 ? Math.min(1, 0.008 + (p - 65) * 0.04) : p <= 75 ? Math.min(1, 0.208 + (p - 70) * 0.08) : p < 80 ? Math.min(1, 0.608 + (p - 75) * 0.1) : 1
    RATE_TABLE[p] = r
    PMF_ZERO[p] = surv * r
    surv *= 1 - r
    SURVIVAL_FROM_ZERO[p] = surv
  }
  PMF_CACHE[0] = PMF_ZERO
  for (let b = 0; b < 16; b++) {
    let s = 0
    for (let k = b * 5 + 1; k <= b * 5 + 5; k++) s += PMF_ZERO[k]
    THEORETICAL_BUCKET_RATES[b] = s
  }
}

export function getWuWaFiveStarRateAtPull(pull: number): number {
  if (!Number.isFinite(pull) || pull <= 0) return 0
  if (pull >= 80) return 1
  const i = pull | 0
  if (i === pull) return RATE_TABLE[i]
  if (pull <= 65) return 0.008
  if (pull <= 70) return Math.min(1, 0.008 + (pull - 65) * 0.04)
  if (pull <= 75) return Math.min(1, 0.208 + (pull - 70) * 0.08)
  return Math.min(1, 0.608 + (pull - 75) * 0.1)
}

export function getTheoreticalFiveStarPmfF64(startPity = 0): Float64Array {
  const p0 = Number.isFinite(startPity) ? Math.max(0, Math.min(79, Math.floor(startPity))) : 0
  let cached = PMF_CACHE[p0]
  if (!cached) {
    const rem = 80 - p0
    cached = new Float64Array(rem + 1)
    let surv = 1
    for (let step = 1; step <= rem; step++) {
      const rate = RATE_TABLE[p0 + step]
      cached[step] = surv * rate
      surv *= 1 - rate
    }
    PMF_CACHE[p0] = cached
  }
  return cached
}

export function getTheoreticalFiveStarPmf(startPity = 0): number[] {
  const f64 = getTheoreticalFiveStarPmfF64(startPity)
  const out = new Array<number>(f64.length)
  for (let i = 0; i < f64.length; i++) out[i] = f64[i]
  return out
}

export function classifyPityTier(pity: number): PityTier {
  return pity <= 35 ? 'super_lucky' : pity <= 50 ? 'lucky' : pity <= 65 ? 'normal' : pity <= 75 ? 'pity' : 'hard_pity'
}

export const PITY_TIER_META: Record<PityTier, { label: string; range: string; color: string }> = {
  super_lucky: { label: '大欧', range: '≤35', color: '#22c55e' },
  lucky: { label: '欧', range: '36-50', color: '#2dd4bf' },
  normal: { label: '正常', range: '51-65', color: '#eab308' },
  pity: { label: '保底', range: '66-75', color: '#f97316' },
  hard_pity: { label: '吃满', range: '76+', color: '#ef4444' }
}

function parseTimestampU32(s: string): number {
  if (s.length < 19 || s.charCodeAt(4) !== 45 || s.charCodeAt(7) !== 45) return -1
  const sep = s.charCodeAt(10)
  if ((sep !== 32 && sep !== 84) || s.charCodeAt(13) !== 58 || s.charCodeAt(16) !== 58) return -1
  const y0 = s.charCodeAt(0) - 48, y1 = s.charCodeAt(1) - 48, y2 = s.charCodeAt(2) - 48, y3 = s.charCodeAt(3) - 48
  const m0 = s.charCodeAt(5) - 48, m1 = s.charCodeAt(6) - 48, d0 = s.charCodeAt(8) - 48, d1 = s.charCodeAt(9) - 48
  const h0 = s.charCodeAt(11) - 48, h1 = s.charCodeAt(12) - 48, n0 = s.charCodeAt(14) - 48, n1 = s.charCodeAt(15) - 48
  const c0 = s.charCodeAt(17) - 48, c1 = s.charCodeAt(18) - 48
  if ((y0 | y1 | y2 | y3 | m0 | m1 | d0 | d1 | h0 | h1 | n0 | n1 | c0 | c1) < 0) return -1
  if (y0 > 9 || y1 > 9 || y2 > 9 || y3 > 9 || m0 > 9 || m1 > 9 || d0 > 9 || d1 > 9 || h0 > 9 || h1 > 9 || n0 > 9 || n1 > 9 || c0 > 9 || c1 > 9) return -1
  const y = y0 * 1000 + y1 * 100 + y2 * 10 + y3, mo = m0 * 10 + m1, dy = d0 * 10 + d1
  const hr = h0 * 10 + h1, mn = n0 * 10 + n1, sc = c0 * 10 + c1
  if (y < 2000 || y > 2109 || mo < 1 || mo > 12 || dy < 1 || dy > 31 || hr > 23 || mn > 59 || sc > 59) return -1
  return (((y - 2000) * 384 + (mo - 1) * 32 + (dy - 1)) * 86400 + hr * 3600 + mn * 60 + sc) >>> 0
}

// Reusable growable scratch buffers for zero-allocation O(N) stable 3-pass LSB radix sort
const RADIX_COUNTS = new Int32Array(2048)
let scratchCap = 0
let sKeysA = new Uint32Array(0), sKeysB = new Uint32Array(0)
let sIdxA = new Int32Array(0), sIdxB = new Int32Array(0)

function ensureScratch(n: number): void {
  if (n <= scratchCap) return
  scratchCap = Math.max(n, scratchCap * 2, 1024)
  sKeysA = new Uint32Array(scratchCap); sKeysB = new Uint32Array(scratchCap)
  sIdxA = new Int32Array(scratchCap); sIdxB = new Int32Array(scratchCap)
}

function sortChronoInternal(records: GachaRecord[], copyIfSorted: boolean): GachaRecord[] {
  const n = records.length
  if (n <= 1) return copyIfSorted ? records.slice() : records

  let fastSorted = records[0].time.length === 19 && records[0].time.charCodeAt(10) === 32
  if (fastSorted) {
    for (let i = 1; i < n; i++) {
      const cur = records[i].time
      if (cur.length !== 19 || cur.charCodeAt(10) !== 32 || records[i - 1].time > cur) {
        fastSorted = false
        break
      }
    }
    if (fastSorted) return copyIfSorted ? records.slice() : records
  }

  ensureScratch(n)
  let prev = 0, sorted = true
  for (let i = 0; i < n; i++) {
    const k = parseTimestampU32(records[i].time)
    if (k < 0) return records.slice().sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
    sKeysA[i] = k
    if (k < prev) sorted = false
    prev = k
  }
  if (sorted) return copyIfSorted ? records.slice() : records

  // 3-pass stable LSB radix sort (11 + 11 + 10 bits): O(N) time, preserves exact input order on ties
  RADIX_COUNTS.fill(0)
  for (let i = 0; i < n; i++) RADIX_COUNTS[sKeysA[i] & 0x7ff]++
  for (let b = 0, s = 0; b < 2048; b++) { const c = RADIX_COUNTS[b]; RADIX_COUNTS[b] = s; s += c }
  for (let i = 0; i < n; i++) { const k = sKeysA[i], p = RADIX_COUNTS[k & 0x7ff]++; sIdxB[p] = i; sKeysB[p] = k }

  RADIX_COUNTS.fill(0)
  for (let i = 0; i < n; i++) RADIX_COUNTS[(sKeysB[i] >>> 11) & 0x7ff]++
  for (let b = 0, s = 0; b < 2048; b++) { const c = RADIX_COUNTS[b]; RADIX_COUNTS[b] = s; s += c }
  for (let i = 0; i < n; i++) { const k = sKeysB[i], p = RADIX_COUNTS[(k >>> 11) & 0x7ff]++; sIdxA[p] = sIdxB[i]; sKeysA[p] = k }

  RADIX_COUNTS.fill(0, 0, 1024)
  for (let i = 0; i < n; i++) RADIX_COUNTS[sKeysA[i] >>> 22]++
  for (let b = 0, s = 0; b < 1024; b++) { const c = RADIX_COUNTS[b]; RADIX_COUNTS[b] = s; s += c }
  const out = new Array<GachaRecord>(n)
  for (let i = 0; i < n; i++) out[RADIX_COUNTS[sKeysA[i] >>> 22]++] = records[sIdxA[i]]
  return out
}

export function sortRecordsChronologically(records: GachaRecord[]): GachaRecord[] {
  return sortChronoInternal(records, true)
}

const bannerIdx = (pool: string): number => {
  if (typeof pool !== 'string' || pool.length !== 1) return 0
  const i = pool.charCodeAt(0) - 49
  return i >= 0 && i < 7 ? i : 0
}

export function analyzeGachaRecords(records: GachaRecord[]): GachaAnalyticsSummary {
  const ordered = sortChronoInternal(records, false)
  const totals = new Int32Array(7), pities = new Int32Array(7), fourStars = new Int32Array(7)
  const pitySums = new Int32Array(7), wins = new Int32Array(7), loses = new Int32Array(7), dist = new Int32Array(16)
  const fiveLists: FiveStarPullItem[][] = [[], [], [], [], [], [], []]
  let charGuar = false, fiveTotal = 0, fivePitySum = 0, fiveChar = 0, fiveWeap = 0

  for (let i = 0; i < ordered.length; i++) {
    const rec = ordered[i], bi = bannerIdx(rec.cardPoolType), idx = totals[bi]++, pity = ++pities[bi]
    if (rec.qualityLevel === 4) { fourStars[bi]++; continue }
    if (rec.qualityLevel !== 5) continue

    const isLim = bi === 0
    const isOff = isLim && STANDARD_FIVE_STAR_CHARS.has(rec.name)
    const wasGuar = isLim && charGuar
    if (isLim) {
      if (!charGuar) { if (isOff) loses[0]++; else wins[0]++ }
      charGuar = isOff
    }
    fiveLists[bi].push({ record: rec, pity, tier: classifyPityTier(pity), isOffBanner: isOff, isGuaranteed: wasGuar, indexInBanner: idx })
    pitySums[bi] += pity; fiveTotal++; fivePitySum += pity
    dist[pity >= 76 ? 15 : ((pity - 1) / 5) | 0]++
    if (rec.resourceType === '角色') fiveChar++; else fiveWeap++
    pities[bi] = 0
  }

  const banners = {} as Record<BannerType, BannerAnalytics>
  for (let bi = 0; bi < 7; bi++) {
    const bt = ALL_BANNERS[bi], fives = fiveLists[bi], t50 = wins[bi] + loses[bi]
    banners[bt] = {
      bannerType: bt, bannerName: BANNER_LABELS[bt], totalPulls: totals[bi], fiveStarCount: fives.length,
      fourStarCount: fourStars[bi], currentPity: pities[bi], nextGuaranteed: bi === 0 ? charGuar : false,
      avgFiveStarPity: fives.length > 0 ? Math.round((pitySums[bi] / fives.length) * 10) / 10 : 0,
      win5050Count: wins[bi], lose5050Count: loses[bi], win5050Rate: t50 > 0 ? wins[bi] / t50 : null, fiveStars: fives
    }
  }

  const avgFiveStarPity = fiveTotal > 0 ? Math.round((fivePitySum / fiveTotal) * 10) / 10 : 0
  const lim = banners['1'], wep = banners['2']
  let luckRating: GachaAnalyticsSummary['luckRating'] = '稳健'
  if (fiveTotal > 0) {
    const sc = 54 - avgFiveStarPity + (lim.win5050Rate !== null ? (lim.win5050Rate - 0.5) * 18 : 0)
    luckRating = sc >= 10 ? '大欧皇' : sc >= 3 ? '欧皇' : sc >= -4 ? '稳健' : sc >= -11 ? '微非' : '非酋'
  }

  const distributionCurve: DistributionPoint[] = Array.from({ length: 16 }, (_, b) => ({
    pullRangeLabel: `${b * 5 + 1}-${b * 5 + 5}`, pullCenter: b * 5 + 3,
    actualCount: dist[b], actualRate: fiveTotal > 0 ? dist[b] / fiveTotal : 0, theoreticalRate: THEORETICAL_BUCKET_RATES[b]
  }))

  return {
    totalPulls: ordered.length, fiveStarTotal: fiveTotal, fiveStarCharCount: fiveChar, fiveStarWeaponCount: fiveWeap,
    avgFiveStarPity, win5050Rate: lim.win5050Rate, currentLimitedCharPity: lim.currentPity,
    nextLimitedCharGuaranteed: lim.nextGuaranteed, currentLimitedWeaponPity: wep.currentPity,
    luckRating, banners, distributionCurve
  }
}

export interface VersionSummaryItem {
  version: string; title: string; dateRange: string; totalPulls: number; fiveStars: FiveStarPullItem[]; avgPity: number
}

function lowerBoundTime(arr: GachaRecord[], target: string): number {
  let lo = 0, hi = arr.length
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (arr[mid].time < target) lo = mid + 1; else hi = mid }
  return lo
}

function lowerBoundFiveTime(arr: FiveStarPullItem[], target: string): number {
  let lo = 0, hi = arr.length
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (arr[mid].record.time < target) lo = mid + 1; else hi = mid }
  return lo
}

export function buildVersionSummaries(records: GachaRecord[], versionWindows: VersionWindow[] = DEFAULT_VERSION_WINDOWS): VersionSummaryItem[] {
  const ordered = sortChronoInternal(records, false)
  const totals = new Int32Array(7), pities = new Int32Array(7)
  let charGuar = false
  const allFives: FiveStarPullItem[] = []

  for (let i = 0; i < ordered.length; i++) {
    const rec = ordered[i], bi = bannerIdx(rec.cardPoolType), idx = totals[bi]++, pity = ++pities[bi]
    if (rec.qualityLevel !== 5) continue
    const isLim = bi === 0, isOff = isLim && STANDARD_FIVE_STAR_CHARS.has(rec.name), wasGuar = isLim && charGuar
    if (isLim) charGuar = isOff
    allFives.push({ record: rec, pity, tier: classifyPityTier(pity), isOffBanner: isOff, isGuaranteed: wasGuar, indexInBanner: idx })
    pities[bi] = 0
  }

  const result: VersionSummaryItem[] = []
  for (let w = versionWindows.length - 1; w >= 0; w--) {
    const win = versionWindows[w]
    if (!win || typeof win.start !== 'string' || typeof win.end !== 'string' || win.start > win.end) continue
    const endBound = `${win.end}~`
    const totalPulls = Math.max(0, lowerBoundTime(ordered, endBound) - lowerBoundTime(ordered, win.start))
    const fLo = lowerBoundFiveTime(allFives, win.start)
    const fHi = lowerBoundFiveTime(allFives, endBound)
    const fives = fHi > fLo ? allFives.slice(fLo, fHi) : []
    if (totalPulls === 0 && fives.length === 0) continue
    let ps = 0
    for (let i = 0; i < fives.length; i++) ps += fives[i].pity
    result.push({
      version: win.version, title: win.title, dateRange: `${win.start} ~ ${win.end === '2027-12-31' ? '至今' : win.end}`,
      totalPulls, fiveStars: fives, avgPity: fives.length > 0 ? Math.round((ps / fives.length) * 10) / 10 : 0
    })
  }
  return result
}

export interface ArchiveCollectionItem {
  name: string; resourceType: '角色' | '武器'; rarity: 4 | 5; count: number; firstObtainedAt?: string; lastObtainedAt?: string
}

export function buildArchiveCollection(records: GachaRecord[]): {
  characters: Map<string, ArchiveCollectionItem>; weapons: Map<string, ArchiveCollectionItem>
} {
  const characters = new Map<string, ArchiveCollectionItem>(), weapons = new Map<string, ArchiveCollectionItem>()
  const cMM = new Map<string, [number, number]>(), wMM = new Map<string, [number, number]>()
  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    if (rec.qualityLevel < 4) continue
    const isChar = rec.resourceType === '角色', target = isChar ? characters : weapons, mmMap = isChar ? cMM : wMM
    const ex = target.get(rec.name), tk = parseTimestampU32(rec.time)
    if (ex) {
      ex.count++
      const mm = mmMap.get(rec.name)!
      if (tk >= 0 && mm[0] >= 0) {
        if (tk < mm[0]) { mm[0] = tk; ex.firstObtainedAt = rec.time }
        if (tk > mm[1]) { mm[1] = tk; ex.lastObtainedAt = rec.time }
      } else {
        mm[0] = -1
        if (rec.time < ex.firstObtainedAt!) ex.firstObtainedAt = rec.time
        if (rec.time > ex.lastObtainedAt!) ex.lastObtainedAt = rec.time
      }
    } else {
      target.set(rec.name, { name: rec.name, resourceType: rec.resourceType, rarity: rec.qualityLevel as 4 | 5, count: 1, firstObtainedAt: rec.time, lastObtainedAt: rec.time })
      mmMap.set(rec.name, [tk, tk])
    }
  }
  return { characters, weapons }
}
