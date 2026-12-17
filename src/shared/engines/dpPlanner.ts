import { getTheoreticalFiveStarPmfF64, SURVIVAL_FROM_ZERO } from './gachaAnalytics'
import type {
  PlannerCdfPoint, PlannerDPResult, PlannerInput,
  VersionBudgetInput, VersionBudgetSummary
} from '../types/domain'

const BASE_RATE = 0.008
const BASE_KEEP = 0.992
const F0 = getTheoreticalFiveStarPmfF64(0)
const EXPECTED_F = new Float64Array(80)
const INV_SURV = new Float64Array(80)
const KEEP_POW = new Float64Array(66)
KEEP_POW[0] = 1
for (let p = 1; p <= 65; p++) KEEP_POW[p] = KEEP_POW[p - 1] * BASE_KEEP
for (let p = 0; p < 80; p++) {
  INV_SURV[p] = 1 / SURVIVAL_FROM_ZERO[p]
  const fp = getTheoreticalFiveStarPmfF64(p)
  let e = 0
  for (let k = 1; k < fp.length; k++) e += k * fp[k]
  EXPECTED_F[p] = e
}
const EXPECTED_M = 0.5 * EXPECTED_F[0]

// Algebraic kernel cache: KERNEL_CACHE[a*8 + b] = exact PMF of (F0^a * M^b), a in 0..19, b in 0..7
const KERNEL_CACHE: (Float64Array | undefined)[] = new Array(160)
KERNEL_CACHE[0] = Float64Array.of(1)

function convolveInto(a: Float64Array, lenA: number, b: Float64Array, lenB: number, out: Float64Array): number {
  const outLen = lenA + lenB - 1
  out.fill(0, 0, outLen)
  for (let i = 0; i < lenA; i++) {
    const ai = a[i]
    if (ai === 0) continue
    for (let j = 0; j < lenB; j++) out[i + j] += ai * b[j]
  }
  return outLen
}

function getKernel(a: number, b: number): Float64Array {
  const idx = a * 8 + b
  const hit = KERNEL_CACHE[idx]
  if (hit) return hit
  let res: Float64Array
  if (b > 0) {
    // K(a, b) = 0.5 * K(a, b-1) + 0.5 * K(a+1, b-1) -> O(L) linear blend
    const prev = getKernel(a, b - 1), shifted = getKernel(a + 1, b - 1)
    res = new Float64Array(shifted.length)
    for (let i = 0; i < prev.length; i++) res[i] = 0.5 * (prev[i] + shifted[i])
    for (let i = prev.length; i < shifted.length; i++) res[i] = 0.5 * shifted[i]
  } else {
    const prev = getKernel(a - 1, 0)
    res = new Float64Array(prev.length + 80)
    convolveInto(prev, prev.length, F0, 81, res)
  }
  KERNEL_CACHE[idx] = res
  return res
}

// O(L) exact shift-scale convolution: (K * F_p)[n] = ((K * F0)[n + p] - G_p[n + p]) / S0(p)
function convolveKernelFp(a: number, b: number, p: number, out: Float64Array): number {
  const kPmf = getKernel(a, b)
  if (p > 65) return convolveInto(kPmf, kPmf.length, getTheoreticalFiveStarPmfF64(p), 81 - p, out)
  const kf0 = getKernel(a + 1, b), lenK = kPmf.length, drop = BASE_RATE * KEEP_POW[p], invS = INV_SURV[p]
  let g = 0
  for (let j = 0; j < lenK + 80; j++) {
    const enter = j >= 1 && j - 1 < lenK ? kPmf[j - 1] : 0
    const exit = j - 1 - p >= 0 && j - 1 - p < lenK ? kPmf[j - 1 - p] : 0
    g = BASE_KEEP * g + BASE_RATE * enter - drop * exit
    if (j >= p) { const v = (kf0[j] - g) * invS; out[j - p] = v > 0 ? v : 0 }
  }
  return lenK + 80 - p
}

// O(L) exact split convolution for second arbitrary F_p: 3-term geometric prefix + <=15-tap tail
function convolveFpLinear(src: Float64Array, len: number, p: number, out: Float64Array): number {
  const fp = getTheoreticalFiveStarPmfF64(p), fpLen = fp.length, outLen = len + fpLen - 1
  const geoLen = 65 - p
  if (geoLen > 0) {
    const drop = BASE_RATE * KEEP_POW[geoLen]
    let g = 0
    for (let n = 0; n < outLen; n++) {
      const enter = n >= 1 && n - 1 < len ? src[n - 1] : 0
      const exit = n - 1 - geoLen >= 0 && n - 1 - geoLen < len ? src[n - 1 - geoLen] : 0
      g = BASE_KEEP * g + BASE_RATE * enter - drop * exit
      out[n] = g > 0 ? g : 0
    }
  } else {
    out.fill(0, 0, outLen)
  }
  const tailStart = geoLen > 0 ? geoLen + 1 : 1
  for (let i = 0; i < len; i++) {
    const ai = src[i]
    if (ai === 0) continue
    for (let k = tailStart; k < fpLen; k++) out[i + k] += ai * fp[k]
  }
  return outLen
}

const SCRATCH_A = new Float64Array(2048)
const SCRATCH_B = new Float64Array(2048)
interface CachedDist { cdf: Float64Array; p50: number; p80: number; p90: number; p95: number; expectedPulls: number }
const DIST_CACHE = new Map<number, CachedDist>()

function getDistribution(c: number, w: number, g: boolean, pc: number, pw: number): CachedDist {
  const key = (((c * 6 + w) * 2 + (g ? 1 : 0)) * 80 + pc) * 80 + pw
  const hit = DIST_CACHE.get(key)
  if (hit) return hit

  let a = (c > 1 ? c - 1 : 0) + (w > 1 ? w - 1 : 0)
  const b = c > 0 ? c - (g ? 1 : 0) : 0
  let p1 = 0, p2 = 0
  if (c > 0) { if (pc === 0) a++; else p1 = pc }
  if (w > 0) { if (pw === 0) a++; else if (p1 === 0) p1 = pw; else p2 = pw }

  let pmf: Float64Array, pmfLen: number
  if (p1 === 0) { pmf = getKernel(a, b); pmfLen = pmf.length }
  else if (p2 === 0) { pmfLen = convolveKernelFp(a, b, p1, SCRATCH_A); pmf = SCRATCH_A }
  else { pmfLen = convolveFpLinear(SCRATCH_A, convolveKernelFp(a, b, p1, SCRATCH_A), p2, SCRATCH_B); pmf = SCRATCH_B }

  const cdf = new Float64Array(pmfLen)
  let acc = 0, p50 = pmfLen - 1, p80 = pmfLen - 1, p90 = pmfLen - 1, p95 = pmfLen - 1
  let f50 = false, f80 = false, f90 = false, f95 = false
  for (let n = 0; n < pmfLen; n++) {
    acc += pmf[n]
    const v = acc > 1 ? 1 : acc
    cdf[n] = v
    if (!f50 && v >= 0.5) { p50 = n; f50 = true }
    if (!f80 && v >= 0.8) { p80 = n; f80 = true }
    if (!f90 && v >= 0.9) { p90 = n; f90 = true }
    if (!f95 && v >= 0.95) { p95 = n; f95 = true }
  }
  cdf[pmfLen - 1] = 1

  const expectedPulls =
    (c > 0 ? EXPECTED_F[pc] : 0) + (w > 0 ? EXPECTED_F[pw] : 0) +
    ((c > 1 ? c - 1 : 0) + (w > 1 ? w - 1 : 0)) * EXPECTED_F[0] + b * EXPECTED_M

  const dist: CachedDist = { cdf, p50, p80, p90, p95, expectedPulls: Math.round(expectedPulls * 10) / 10 }
  if (DIST_CACHE.size >= 256) {
    const oldest = DIST_CACHE.keys().next().value
    if (oldest !== undefined) DIST_CACHE.delete(oldest)
  }
  DIST_CACHE.set(key, dist)
  return dist
}

const MAX_FINITE_NUM = 1e12
const MAX_FINITE_INT = 1e9
const nonNegInt = (v: number): number => (Number.isFinite(v) && v > 0 ? Math.min(MAX_FINITE_INT, Math.floor(v)) : 0)
const nonNegNum = (v: number): number => (Number.isFinite(v) && v > 0 ? Math.min(MAX_FINITE_NUM, v) : 0)

export function computeExactDPPlanner(input: PlannerInput): PlannerDPResult {
  const t0 = performance.now()
  const coralPulls = input.useCoralForPulls ? Math.floor(nonNegNum(input.afterglowCoral) / 8) : 0
  const currentResourcePulls =
    Math.floor(nonNegNum(input.astrite) / 160) + nonNegInt(input.radiantTide) + nonNegInt(input.forgingTide) + coralPulls
  const periodicAstrite =
    nonNegNum(input.daysUntilEnd) * (60 + (input.hasLuniteSub ? 90 : 0)) +
    (input.hasPodcast ? 1480 : 0) + nonNegNum(input.towerPeriods) * 700 + nonNegNum(input.eventAstrite)
  const periodicIncomePulls = Math.floor(periodicAstrite / 160)
  const totalBudgetPulls = currentResourcePulls + periodicIncomePulls
  const targetChars = Math.min(7, nonNegInt(input.targetCharCopies))
  const targetWeapons = Math.min(5, nonNegInt(input.targetWeaponCopies))

  if (targetChars === 0 && targetWeapons === 0) {
    return {
      totalBudgetPulls, currentResourcePulls, periodicIncomePulls,
      targetSuccessProbability: 1, p50Pulls: 0, p80Pulls: 0, p95Pulls: 0, expectedPulls: 0,
      cdfCurve: [{ pulls: 0, probability: 1 }],
      computeTimeMs: Math.round((performance.now() - t0) * 100) / 100
    }
  }

  const dist = getDistribution(
    targetChars, targetWeapons, Boolean(input.isCharGuaranteed),
    Math.min(79, nonNegInt(input.currentCharPity)), Math.min(79, nonNegInt(input.currentWeaponPity))
  )
  const { cdf } = dist, maxSup = cdf.length - 1
  const rawProb = totalBudgetPulls >= maxSup ? 1 : (cdf[totalBudgetPulls] ?? 0)
  const maxPlot = Math.max(maxSup, totalBudgetPulls)
  const step = Math.max(1, Math.floor(maxPlot / 90))
  const cdfCurve: PlannerCdfPoint[] = []
  for (let p = 0; p <= maxPlot; p += step) {
    cdfCurve.push({ pulls: p, probability: p >= maxSup ? 1 : cdf[p] })
    if (p + step <= p) break
  }
  if (cdfCurve[cdfCurve.length - 1]?.pulls !== maxPlot) {
    cdfCurve.push({ pulls: maxPlot, probability: maxPlot >= maxSup ? 1 : cdf[maxPlot] })
  }

  return {
    totalBudgetPulls, currentResourcePulls, periodicIncomePulls,
    targetSuccessProbability: Math.round(rawProb * 10000) / 10000,
    p50Pulls: dist.p50, p80Pulls: dist.p80, p95Pulls: dist.p95, expectedPulls: dist.expectedPulls,
    cdfCurve, computeTimeMs: Math.round((performance.now() - t0) * 100) / 100
  }
}

export const runDpPlanner = computeExactDPPlanner

/**
 * Version Astrite Budget Calculator linked directly to the exact DP Planner.
 * Strictly monotone in versionDays, astrites, tides, subscriptions, and towerStars.
 */
export function computeVersionBudget(input: VersionBudgetInput): VersionBudgetSummary {
  const days = nonNegInt(input.versionDays)
  const existing = Math.round(nonNegNum(input.existingAstrites))
  const daily = input.dailyActivity ? days * 60 : 0
  const lunite = input.luniteSubscription ? days * 90 : 0
  const podcast = input.pioneerPodcast ? 1480 : 0
  const clampedStars = Math.min(30, nonNegNum(input.towerStars))
  const towerResets = days === 0 ? 0 : Math.max(1, Math.floor((days + 13) / 28))
  const towerAstrites = towerResets * Math.round((clampedStars / 30) * 700)
  const endgame = towerAstrites + Math.round(nonNegNum(input.whimperingWastesAstrites))
  const events = Math.round(nonNegNum(input.eventsAndExplorationAstrites))

  const totalAstrites = existing + daily + lunite + podcast + endgame + events
  const astritePulls = Math.floor(totalAstrites / 160)
  const radiantTides = nonNegInt(input.existingRadiantTides)
  const forgingTides = nonNegInt(input.existingForgingTides)
  const existingTidePulls = radiantTides + forgingTides
  const totalPulls = astritePulls + existingTidePulls

  const isWeaponOnly = input.bannerType === 'weapon'
  const targetChars = isWeaponOnly ? 0 : Math.min(7, nonNegInt(input.targetCopies))
  const targetWeapons = isWeaponOnly
    ? Math.min(5, nonNegInt(input.targetCopies))
    : Math.min(5, nonNegInt(input.targetWeaponCopies ?? 0))
  const charPity = isWeaponOnly ? 0 : Math.min(79, nonNegInt(input.currentPity))
  const weaponPity = isWeaponOnly
    ? Math.min(79, nonNegInt(input.currentPity))
    : Math.min(79, nonNegInt(input.currentWeaponPity ?? 0))

  const dp = computeExactDPPlanner({
    astrite: totalAstrites,
    radiantTide: radiantTides,
    forgingTide: forgingTides,
    afterglowCoral: 0,
    useCoralForPulls: false,
    daysUntilEnd: 0,
    hasLuniteSub: false,
    hasPodcast: false,
    towerPeriods: 0,
    eventAstrite: 0,
    currentCharPity: charPity,
    isCharGuaranteed: Boolean(input.isGuaranteed),
    currentWeaponPity: weaponPity,
    targetCharCopies: targetChars,
    targetWeaponCopies: targetWeapons
  })

  const p90 = targetChars === 0 && targetWeapons === 0
    ? 0
    : getDistribution(targetChars, targetWeapons, Boolean(input.isGuaranteed), charPity, weaponPity).p90

  return {
    breakdown: { daily, lunite, podcast, endgame, events, existing },
    totalAstrites,
    existingTidePulls,
    astritePulls,
    totalPulls,
    dpSummary: {
      targetSuccessProbability: dp.targetSuccessProbability,
      expectedPulls: dp.expectedPulls,
      p50: dp.p50Pulls,
      p80: dp.p80Pulls,
      p90,
      p95: dp.p95Pulls,
      cdfCurve: dp.cdfCurve
    }
  }
}
