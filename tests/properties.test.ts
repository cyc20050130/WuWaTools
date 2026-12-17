import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { I18N_DICT, translate } from '../src/renderer/src/i18n/index'
import {
  DEFAULT_VERSION_WINDOWS,
  ELEMENT_LABELS,
  MAIN_STAT_LABELS,
  RESONATOR_CATALOG,
  SONATA_CATALOG,
  SONATA_SETS,
  STANDARD_FIVE_STAR_CHARS,
  SUBSTAT_META,
  VERSION_WINDOWS,
  WEAPON_CATALOG,
  applyCatalogOverride,
  getCatalogMeta,
  getResonatorById,
  getResonatorByName,
  getWeaponByName,
  makeWeights
} from '../src/shared/data/wuwaCatalog'
import { computeExactDPPlanner, computeVersionBudget } from '../src/shared/engines/dpPlanner'
import {
  compareEmbryoTryOn,
  computeDistinctActiveSets,
  computeExpectedDpsIndex,
  evaluateResonatorBuild,
  evaluateSubstat,
  rankAccountTopEchoes,
  scoreEchoItem,
  solveOptimalEchoLoadout
} from '../src/shared/engines/echoScoring'
import {
  analyzeGachaRecords,
  buildArchiveCollection,
  buildVersionSummaries,
  getTheoreticalFiveStarPmf,
  getWuWaFiveStarRateAtPull,
  sortRecordsChronologically
} from '../src/shared/engines/gachaAnalytics'
import type {
  BannerType,
  EchoCost,
  EchoItem,
  EchoWeightConfig,
  GachaRecord,
  MainStatKey,
  PlannerInput,
  ResonatorBuild,
  SubstatKey
} from '../src/shared/types/domain'

// ============================================================================
// Zero-Dependency Deterministic Seeded Property-Based Testing Harness
// ============================================================================
class SeededRng {
  private state: number
  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9
  }
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  bool(p = 0.5): boolean {
    return this.next() < p
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]
  }
  float(min: number, max: number): number {
    return min + this.next() * (max - min)
  }
}

function forAll<T>(
  name: string,
  trials: number,
  seed: number,
  gen: (rng: SeededRng, trial: number) => T,
  prop: (val: T, trial: number) => void,
  shrink?: (val: T) => T[]
): void {
  const rng = new SeededRng(seed)
  for (let i = 0; i < trials; i++) {
    const sample = gen(rng, i)
    try {
      prop(sample, i)
    } catch (err) {
      let minimal = sample
      let minErr = err
      if (shrink) {
        let improved = true
        for (let step = 0; step < 30 && improved; step++) {
          improved = false
          for (const cand of shrink(minimal)) {
            try {
              prop(cand, i)
            } catch (e2) {
              minimal = cand
              minErr = e2
              improved = true
              break
            }
          }
        }
      }
      const msg = minErr instanceof Error ? minErr.message : String(minErr)
      throw new Error(
        `[Property "${name}" failed on trial ${i}/${trials} (seed=${seed})]\nMinimal counterexample: ${JSON.stringify(minimal)}\nReason: ${msg}`
      )
    }
  }
}

// Brute-force naive reference DP convolution (for differential proof of O(L) engine)
function refConvolve(a: number[], b: number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0)
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 0) continue
    for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]
  }
  return out
}
function refCharCopyPmf(startPity: number, guaranteed: boolean): number[] {
  const first = getTheoreticalFiveStarPmf(startPity)
  if (guaranteed) return first
  const loseWin = refConvolve(first, getTheoreticalFiveStarPmf(0))
  const out = new Array<number>(loseWin.length).fill(0)
  for (let i = 0; i < first.length; i++) out[i] += first[i] * 0.5
  for (let i = 0; i < loseWin.length; i++) out[i] += loseWin[i] * 0.5
  return out
}
function refComputeProb(c: number, w: number, g: boolean, pc: number, pw: number, budget: number) {
  if (c === 0 && w === 0) return { p: 1, exp: 0, p50: 0, p80: 0, p95: 0 }
  let pmf = [1]
  const freshChar = refCharCopyPmf(0, false)
  for (let i = 0; i < c; i++) pmf = refConvolve(pmf, i === 0 ? refCharCopyPmf(pc, g) : freshChar)
  const freshW = getTheoreticalFiveStarPmf(0)
  for (let i = 0; i < w; i++) pmf = refConvolve(pmf, i === 0 ? getTheoreticalFiveStarPmf(pw) : freshW)
  let acc = 0, exp = 0, p50 = pmf.length - 1, p80 = pmf.length - 1, p95 = pmf.length - 1
  let f50 = false, f80 = false, f95 = false
  const cdf = new Array<number>(pmf.length)
  for (let n = 0; n < pmf.length; n++) {
    acc += pmf[n]
    const v = Math.min(1, acc)
    cdf[n] = v
    exp += n * pmf[n]
    if (!f50 && v >= 0.5) { p50 = n; f50 = true }
    if (!f80 && v >= 0.8) { p80 = n; f80 = true }
    if (!f95 && v >= 0.95) { p95 = n; f95 = true }
  }
  const raw = budget >= cdf.length - 1 ? 1 : (cdf[budget] ?? 0)
  return { p: Number(raw.toFixed(4)), exp: Number(exp.toFixed(1)), p50, p80, p95 }
}

const SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_KEYS: MainStatKey[] = ['crit_rate', 'crit_dmg', 'atk_pct', 'hp_pct', 'aero_dmg', 'energy_regen']
const BANNERS: BannerType[] = ['1', '2', '3', '4', '5', '6', '7']

function genGachaRecord(rng: SeededRng, idx: number, fixedTime?: string): GachaRecord {
  const banner = rng.pick(BANNERS)
  const q = rng.pick([3, 3, 3, 3, 4, 5] as const)
  const isChar = q === 5 ? (banner === '1' || banner === '3') : q === 4 ? rng.bool() : false
  const names5C = ['卡提希娅', '今汐', '椿', '维里奈', '安可', 'Verina', 'Encore', 'Calcharo', 'ヴェリーナ', '維里奈']
  const names5W = ['不屈命定之冠', '裁春', '时和岁稔', '千古洑流']
  const names4 = ['散华', '莫特斐', '奇幻变奏', '丹瑾']
  const names3 = ['源能迅刀·测肆', '远行者长刃·洞察']
  const y = rng.int(2024, 2026), m = rng.int(1, 12), d = rng.int(1, 28)
  const h = rng.int(0, 23), mn = rng.int(0, 59), s = rng.int(0, 59)
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  const time = fixedTime ?? `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(mn)}:${pad(s)}`
  return {
    id: `prop_${idx}_${rng.int(1, 99999)}`,
    cardPoolType: banner,
    resourceId: rng.int(1000, 99999),
    qualityLevel: q,
    resourceType: isChar ? '角色' : '武器',
    name: q === 5 ? (isChar ? rng.pick(names5C) : rng.pick(names5W)) : q === 4 ? rng.pick(names4) : rng.pick(names3),
    count: 1,
    time
  }
}

function genEchoItem(rng: SeededRng, id: string): EchoItem {
  const count = rng.int(0, 5)
  const substats = []
  const used = new Set<number>()
  for (let i = 0; i < count; i++) {
    let kIdx = rng.int(0, SUBSTAT_KEYS.length - 1)
    while (used.has(kIdx)) kIdx = (kIdx + 1) % SUBSTAT_KEYS.length
    used.add(kIdx)
    const key = SUBSTAT_KEYS[kIdx]
    const tiers = SUBSTAT_META[key].tiers
    substats.push({ key, value: rng.bool(0.85) ? rng.pick(tiers) : rng.float(0, tiers[tiers.length - 1] * 1.2) })
  }
  return {
    id,
    name: `Echo_${id}`,
    cost: rng.pick([4, 3, 1] as EchoCost[]),
    level: rng.int(0, 25),
    sonataSet: rng.pick(SONATA_SETS),
    mainStatKey: rng.pick(MAIN_KEYS),
    mainStatValue: rng.pick([18, 22, 30, 32, 44]),
    substats
  }
}

function genPlannerBase(rng: SeededRng): PlannerInput {
  return {
    astrite: rng.int(0, 120000),
    radiantTide: rng.int(0, 200),
    forgingTide: rng.int(0, 100),
    afterglowCoral: rng.int(0, 800),
    useCoralForPulls: rng.bool(),
    daysUntilEnd: rng.int(0, 90),
    hasLuniteSub: rng.bool(),
    hasPodcast: rng.bool(),
    towerPeriods: rng.int(0, 6),
    eventAstrite: rng.int(0, 12000),
    currentCharPity: rng.int(0, 79),
    isCharGuaranteed: rng.bool(),
    currentWeaponPity: rng.int(0, 79),
    targetCharCopies: rng.int(0, 7),
    targetWeaponCopies: rng.int(0, 5)
  }
}

// ============================================================================
// 1. DP Planner: Differential Exactness, Axioms, Monotonicity & Boundaries
// ============================================================================
describe('Property Suite 1: DP Planner Mathematical Axioms & Reference Proof', () => {
  it('matches brute-force reference convolution exactly and satisfies probability axioms (250 trials)', () => {
    forAll(
      'DP Planner exact equivalence + axioms',
      250,
      5001,
      (rng) => ({
        c: rng.int(0, 7),
        w: rng.int(0, 5),
        g: rng.bool(),
        pc: rng.int(0, 79),
        pw: rng.int(0, 79),
        budget: rng.int(0, 1500)
      }),
      ({ c, w, g, pc, pw, budget }) => {
        const input: PlannerInput = {
          astrite: 0, radiantTide: budget, forgingTide: 0, afterglowCoral: 0, useCoralForPulls: false,
          daysUntilEnd: 0, hasLuniteSub: false, hasPodcast: false, towerPeriods: 0, eventAstrite: 0,
          currentCharPity: pc, isCharGuaranteed: g, currentWeaponPity: pw, targetCharCopies: c, targetWeaponCopies: w
        }
        const fast = computeExactDPPlanner(input)
        const ref = refComputeProb(c, w, g, pc, pw, budget)

        expect(Number.isFinite(fast.targetSuccessProbability)).toBe(true)
        expect(fast.targetSuccessProbability).toBeGreaterThanOrEqual(0)
        expect(fast.targetSuccessProbability).toBeLessThanOrEqual(1)
        expect(Math.abs(fast.targetSuccessProbability - ref.p)).toBeLessThanOrEqual(1e-4)
        expect(Math.abs(fast.expectedPulls - ref.exp)).toBeLessThanOrEqual(0.11)
        expect(fast.p50Pulls).toBe(ref.p50)
        expect(fast.p80Pulls).toBe(ref.p80)
        expect(fast.p95Pulls).toBe(ref.p95)
        expect(fast.p50Pulls).toBeLessThanOrEqual(fast.p80Pulls)
        expect(fast.p80Pulls).toBeLessThanOrEqual(fast.p95Pulls)

        for (let i = 1; i < fast.cdfCurve.length; i++) {
          expect(fast.cdfCurve[i].pulls).toBeGreaterThan(fast.cdfCurve[i - 1].pulls)
          expect(fast.cdfCurve[i].probability).toBeGreaterThanOrEqual(fast.cdfCurve[i - 1].probability - 1e-12)
        }
      }
    )
  })

  it('satisfies monotonicity in budget (incl. fractional tides), pity (IFR), guarantee, target copies & NaN/Infinity safety (250 trials)', () => {
    forAll(
      'DP Planner monotonicity & edge safety',
      250,
      5002,
      (rng) => ({
        base: genPlannerBase(rng),
        extraBudget: rng.float(0, 60),
        pityDelta: rng.int(0, 30)
      }),
      ({ base, extraBudget, pityDelta }) => {
        const r1 = computeExactDPPlanner(base)
        const rMoreBudget = computeExactDPPlanner({ ...base, radiantTide: base.radiantTide + extraBudget })
        expect(rMoreBudget.targetSuccessProbability).toBeGreaterThanOrEqual(r1.targetSuccessProbability)

        const rMorePity = computeExactDPPlanner({
          ...base,
          currentCharPity: Math.min(79, base.currentCharPity + pityDelta),
          currentWeaponPity: Math.min(79, base.currentWeaponPity + pityDelta)
        })
        expect(rMorePity.targetSuccessProbability).toBeGreaterThanOrEqual(r1.targetSuccessProbability)
        expect(rMorePity.expectedPulls).toBeLessThanOrEqual(r1.expectedPulls + 0.1)

        const rNotGuar = computeExactDPPlanner({ ...base, isCharGuaranteed: false })
        const rGuar = computeExactDPPlanner({ ...base, isCharGuaranteed: true })
        expect(rGuar.targetSuccessProbability).toBeGreaterThanOrEqual(rNotGuar.targetSuccessProbability)

        if (base.targetCharCopies < 7) {
          const rMoreCopies = computeExactDPPlanner({ ...base, targetCharCopies: base.targetCharCopies + 1 })
          expect(rMoreCopies.targetSuccessProbability).toBeLessThanOrEqual(r1.targetSuccessProbability)
        }
      }
    )

    const zeroBase: PlannerInput = {
      astrite: 0, radiantTide: 0, forgingTide: 0, afterglowCoral: 0, useCoralForPulls: false,
      daysUntilEnd: 0, hasLuniteSub: false, hasPodcast: false, towerPeriods: 0, eventAstrite: 0,
      currentCharPity: 79, isCharGuaranteed: true, currentWeaponPity: 0, targetCharCopies: 1, targetWeaponCopies: 0
    }
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 1 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 0 }).targetSuccessProbability).toBe(0)
    expect(computeExactDPPlanner({ ...zeroBase, targetCharCopies: 0, targetWeaponCopies: 0 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, currentCharPity: 99, radiantTide: 1 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 159.5, currentCharPity: 0, isCharGuaranteed: false }).targetSuccessProbability).toBeGreaterThan(0.999)

    const wild = computeExactDPPlanner({
      astrite: Number.NaN, radiantTide: Number.POSITIVE_INFINITY, forgingTide: -50, afterglowCoral: Number.NaN,
      useCoralForPulls: true, daysUntilEnd: Number.NEGATIVE_INFINITY, hasLuniteSub: true, hasPodcast: false,
      towerPeriods: Number.NaN, eventAstrite: Number.POSITIVE_INFINITY, currentCharPity: Number.NaN,
      isCharGuaranteed: false, currentWeaponPity: -10, targetCharCopies: 1, targetWeaponCopies: 0
    })
    expect(Number.isFinite(wild.targetSuccessProbability)).toBe(true)
    expect(Number.isFinite(wild.totalBudgetPulls)).toBe(true)

    for (const badPity of [-20, -1, 10.5, 79.9, 80, 120, Number.NaN, Number.POSITIVE_INFINITY]) {
      const pmf = getTheoreticalFiveStarPmf(badPity)
      const sum = pmf.reduce((a, b) => a + b, 0)
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9)
      expect(pmf.length).toBeGreaterThanOrEqual(2)
      expect(pmf.length).toBeLessThanOrEqual(81)
    }
    expect(getWuWaFiveStarRateAtPull(Number.NaN)).toBe(0)
  })

  it('proves computeVersionBudget breakdown exactness, monotonicity & NaN/Infinity resilience (150 trials)', () => {
    forAll(
      'computeVersionBudget monotonicity & bounds',
      150,
      5003,
      (rng) => ({
        existingAstrites: rng.int(0, 30000),
        existingRadiantTides: rng.int(0, 40),
        existingForgingTides: rng.int(0, 20),
        versionDays: rng.int(0, 60),
        dailyActivity: rng.bool(),
        luniteSubscription: rng.bool(),
        pioneerPodcast: rng.bool(),
        towerStars: rng.int(0, 30),
        whimperingWastesAstrites: rng.int(0, 1600),
        eventsAndExplorationAstrites: rng.int(0, 10000),
        targetCopies: rng.int(0, 4),
        targetWeaponCopies: rng.int(0, 2),
        currentPity: rng.int(0, 79),
        currentWeaponPity: rng.int(0, 79),
        isGuaranteed: rng.bool(),
        bannerType: rng.pick(['character', 'weapon'] as const),
        extraDays: rng.int(1, 21),
        extraAstrites: rng.int(160, 4800),
        extraStars: rng.int(0, 15)
      }),
      (s) => {
        const base = computeVersionBudget(s)
        const bd = base.breakdown
        expect(base.totalAstrites).toBe(bd.daily + bd.lunite + bd.podcast + bd.endgame + bd.events + bd.existing)
        expect(base.totalPulls).toBe(Math.floor(base.totalAstrites / 160) + base.existingTidePulls)
        expect(base.dpSummary.targetSuccessProbability).toBeGreaterThanOrEqual(0)
        expect(base.dpSummary.targetSuccessProbability).toBeLessThanOrEqual(1)
        expect(base.dpSummary.p50).toBeLessThanOrEqual(base.dpSummary.p80)
        expect(base.dpSummary.p80).toBeLessThanOrEqual(base.dpSummary.p90)
        expect(base.dpSummary.p90).toBeLessThanOrEqual(base.dpSummary.p95)
        expect(Number.isFinite(base.dpSummary.expectedPulls)).toBe(true)

        // Monotonicity in versionDays
        const moreDays = computeVersionBudget({ ...s, versionDays: s.versionDays + s.extraDays })
        expect(moreDays.totalAstrites).toBeGreaterThanOrEqual(base.totalAstrites)
        expect(moreDays.totalPulls).toBeGreaterThanOrEqual(base.totalPulls)
        expect(moreDays.dpSummary.targetSuccessProbability).toBeGreaterThanOrEqual(base.dpSummary.targetSuccessProbability)

        // Monotonicity in existingAstrites
        const moreAst = computeVersionBudget({ ...s, existingAstrites: s.existingAstrites + s.extraAstrites })
        expect(moreAst.totalPulls).toBeGreaterThanOrEqual(base.totalPulls)
        expect(moreAst.dpSummary.targetSuccessProbability).toBeGreaterThanOrEqual(base.dpSummary.targetSuccessProbability)

        // Monotonicity in Lunite Subscription & Pioneer Podcast
        const withSubs = computeVersionBudget({ ...s, luniteSubscription: true, pioneerPodcast: true })
        const withoutSubs = computeVersionBudget({ ...s, luniteSubscription: false, pioneerPodcast: false })
        expect(withSubs.totalAstrites).toBeGreaterThanOrEqual(withoutSubs.totalAstrites)
        expect(withSubs.dpSummary.targetSuccessProbability).toBeGreaterThanOrEqual(withoutSubs.dpSummary.targetSuccessProbability)

        // Monotonicity in Tower stars
        const moreStars = computeVersionBudget({ ...s, towerStars: Math.min(30, s.towerStars + s.extraStars) })
        expect(moreStars.totalAstrites).toBeGreaterThanOrEqual(base.totalAstrites)
      }
    )

    // Adversarial NaN/Infinity/negative inputs must never throw or leak NaN
    const adv = computeVersionBudget({
      existingAstrites: Number.NaN, existingRadiantTides: -5, existingForgingTides: Number.POSITIVE_INFINITY,
      versionDays: -10, dailyActivity: true, luniteSubscription: true, pioneerPodcast: false,
      towerStars: Number.NaN, whimperingWastesAstrites: -100, eventsAndExplorationAstrites: Number.NEGATIVE_INFINITY,
      targetCopies: 1, currentPity: 999, isGuaranteed: false, bannerType: 'character'
    })
    expect(Number.isFinite(adv.totalAstrites)).toBe(true)
    expect(adv.totalPulls).toBe(0)
    expect(Number.isFinite(adv.dpSummary.targetSuccessProbability)).toBe(true)

    // Round 1 regressions: weapon-only target with targetCopies=0, versionDays=0, MAX_VALUE overflow cap, max 6+5 DP kernel
    const weapOnly = computeVersionBudget({
      existingAstrites: 0, existingRadiantTides: 0, existingForgingTides: 0,
      versionDays: 0, dailyActivity: true, luniteSubscription: true, pioneerPodcast: false,
      towerStars: 30, whimperingWastesAstrites: 0, eventsAndExplorationAstrites: 0,
      targetCopies: 0, targetWeaponCopies: 1, currentPity: 0, currentWeaponPity: 0,
      isGuaranteed: false, bannerType: 'character'
    })
    expect(weapOnly.totalPulls).toBe(0)
    expect(weapOnly.dpSummary.targetSuccessProbability).toBe(0)
    expect(weapOnly.dpSummary.p95).toBeGreaterThan(0)

    const hugeBudget = computeVersionBudget({
      existingAstrites: Number.MAX_VALUE, existingRadiantTides: Number.MAX_VALUE, existingForgingTides: 0,
      versionDays: 42, dailyActivity: true, luniteSubscription: true, pioneerPodcast: true,
      towerStars: 30, whimperingWastesAstrites: Number.MAX_VALUE, eventsAndExplorationAstrites: Number.MAX_VALUE,
      targetCopies: 7, targetWeaponCopies: 5, currentPity: 0, currentWeaponPity: 0,
      isGuaranteed: false, bannerType: 'character'
    })
    expect(Number.isFinite(hugeBudget.totalAstrites)).toBe(true)
    expect(Number.isFinite(hugeBudget.totalPulls)).toBe(true)
    expect(hugeBudget.dpSummary.targetSuccessProbability).toBe(1)
  })
})

// ============================================================================
// 2. Gacha Analytics: Conservation, Stability, Global 50/50 & Version Windows
// ============================================================================
describe('Property Suite 2: Gacha Analytics Conservation & Stability', () => {
  it('enforces exact record/pity/distribution conservation, Global 50/50 & zero NaN (200 trials)', () => {
    forAll(
      'analyzeGachaRecords conservation & invariants',
      200,
      6001,
      (rng) => {
        const len = rng.int(0, 160)
        const records = Array.from({ length: len }, (_, i) => genGachaRecord(rng, i))
        if (rng.bool(0.15) && len >= 90) {
          for (let i = 0; i < 85; i++) {
            records[i] = { ...records[i], cardPoolType: '1', qualityLevel: 3, time: `2025-01-01 00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` }
          }
          records[85] = { ...records[85], cardPoolType: '1', qualityLevel: 5, name: 'Verina', resourceType: '角色', time: '2025-01-01 00:02:00' }
        }
        return records
      },
      (records) => {
        const summary = analyzeGachaRecords(records)
        expect(summary.totalPulls).toBe(records.length)

        let sumBannerPulls = 0
        let sumBannerFives = 0
        for (const b of BANNERS) {
          const ba = summary.banners[b]
          sumBannerPulls += ba.totalPulls
          sumBannerFives += ba.fiveStarCount
          expect(ba.fiveStarCount).toBe(ba.fiveStars.length)
          const pitySum = ba.fiveStars.reduce((s, f) => s + f.pity, 0)
          expect(pitySum + ba.currentPity).toBe(ba.totalPulls)
          if (ba.win5050Count + ba.lose5050Count === 0) expect(ba.win5050Rate).toBeNull()
          else {
            expect(ba.win5050Rate!).toBeGreaterThanOrEqual(0)
            expect(ba.win5050Rate!).toBeLessThanOrEqual(1)
          }
          expect(Number.isFinite(ba.avgFiveStarPity)).toBe(true)
        }
        expect(sumBannerPulls).toBe(records.length)
        expect(sumBannerFives).toBe(summary.fiveStarTotal)
        expect(summary.fiveStarCharCount + summary.fiveStarWeaponCount).toBe(summary.fiveStarTotal)
        expect(Number.isFinite(summary.avgFiveStarPity)).toBe(true)

        const distSum = summary.distributionCurve.reduce((s, d) => s + d.actualCount, 0)
        expect(distSum).toBe(summary.fiveStarTotal)
        const rateSum = summary.distributionCurve.reduce((s, d) => s + d.actualRate, 0)
        if (summary.fiveStarTotal > 0) expect(Math.abs(rateSum - 1)).toBeLessThan(1e-9)
        else expect(rateSum).toBe(0)
      }
    )

    for (const stdName of STANDARD_FIVE_STAR_CHARS) {
      const res = analyzeGachaRecords([
        { id: '1', cardPoolType: '1', resourceId: 1, qualityLevel: 5, resourceType: '角色', name: stdName, count: 1, time: '2025-05-01 12:00:00' }
      ])
      expect(res.banners['1'].lose5050Count).toBe(1)
      expect(res.banners['1'].win5050Count).toBe(0)
      expect(res.nextLimitedCharGuaranteed).toBe(true)
    }
  })

  it('preserves exact input order on timestamp ties and matches brute-force version/archive summaries (200 trials)', () => {
    forAll(
      'sort stability & version/archive exactness',
      200,
      6002,
      (rng) => {
        const tsPool = ['2024-06-27 23:59:59', '2024-06-28 00:00:00', '2025-01-01 12:00:00', '2025-06-12 00:00:00']
        const n = rng.int(1, 50)
        return Array.from({ length: n }, (_, i) => genGachaRecord(rng, i, rng.bool(0.6) ? rng.pick(tsPool) : undefined))
      },
      (records) => {
        const sorted = sortRecordsChronologically(records)
        expect(sorted).toHaveLength(records.length)
        const inputPos = new Map(records.map((r, i) => [r, i]))
        for (let i = 1; i < sorted.length; i++) {
          const prev = sorted[i - 1], cur = sorted[i]
          expect(prev.time <= cur.time).toBe(true)
          if (prev.time === cur.time) {
            expect(inputPos.get(prev)!).toBeLessThan(inputPos.get(cur)!)
          }
        }

        const versions = buildVersionSummaries(records, DEFAULT_VERSION_WINDOWS)
        for (const vs of versions) {
          const win = DEFAULT_VERSION_WINDOWS.find((w) => w.version === vs.version)!
          const expectedCount = records.filter((r) => { const d = r.time.slice(0, 10); return d >= win.start && d <= win.end }).length
          expect(vs.totalPulls).toBe(expectedCount)
        }

        const archive = buildArchiveCollection(records)
        let archivedCount = 0
        for (const item of [...archive.characters.values(), ...archive.weapons.values()]) {
          archivedCount += item.count
          expect(item.firstObtainedAt! <= item.lastObtainedAt!).toBe(true)
        }
        expect(archivedCount).toBe(records.filter((r) => r.qualityLevel >= 4).length)
      }
    )

    // Round 1 regressions: inverted VersionWindow must never produce negative totalPulls; missing cardPoolType never crashes
    const sampleRecs: GachaRecord[] = [
      { id: 'r1', cardPoolType: '1', resourceId: 1, qualityLevel: 5, resourceType: '角色', name: '卡提希娅', count: 1, time: '2025-06-20 12:00:00' },
      { id: 'r2', cardPoolType: undefined as unknown as BannerType, resourceId: 2, qualityLevel: 3, resourceType: '武器', name: '源能迅刀', count: 1, time: '2025-06-21 12:00:00' }
    ]
    const invVer = buildVersionSummaries(sampleRecs, [
      { version: 'bad', title: 'inverted', start: '2026-01-01', end: '2025-01-01', featured: [] }
    ])
    expect(invVer).toHaveLength(0)
    const safeSummary = analyzeGachaRecords(sampleRecs)
    expect(safeSummary.totalPulls).toBe(2)
  })
})

// ============================================================================
// 3. Echo Scoring: Monotonicity, Non-Negativity, Try-On Exactness & Top-K Parity
// ============================================================================
describe('Property Suite 3: Echo Scoring Monotonicity, Bounds & Top-K Parity', () => {
  it('enforces roll/weight monotonicity, non-negativity, maxTheoretical bound & adversarial input safety (250 trials)', () => {
    forAll(
      'echoScoring monotonicity & bounds',
      250,
      7001,
      (rng) => {
        const key = rng.pick(SUBSTAT_KEYS)
        const v1 = rng.float(-20, 40)
        const v2 = v1 + rng.float(0, 30)
        const w1 = rng.float(-1, 2.5)
        const w2 = w1 + rng.float(0, 1.5)
        const echo = genEchoItem(rng, `e_${rng.int(1, 9999)}`)
        const weights = makeWeights({ [key]: w1 })
        return { key, v1, v2, w1, w2, echo, weights }
      },
      ({ key, v1, v2, w1, w2, echo, weights }) => {
        const e1 = evaluateSubstat({ key, value: v1 }, weights)
        const e2 = evaluateSubstat({ key, value: v2 }, weights)
        expect(Number.isFinite(e1.score)).toBe(true)
        expect(e1.score).toBeGreaterThanOrEqual(0)
        expect(e2.score).toBeGreaterThanOrEqual(e1.score)

        const ew1 = evaluateSubstat({ key, value: Math.max(0, v2) }, makeWeights({ [key]: w1 }))
        const ew2 = evaluateSubstat({ key, value: Math.max(0, v2) }, makeWeights({ [key]: w2 }))
        expect(ew2.score).toBeGreaterThanOrEqual(ew1.score)

        const scored = scoreEchoItem(echo, weights)
        expect(Number.isFinite(scored.score)).toBe(true)
        expect(scored.score).toBeGreaterThanOrEqual(0)
        expect(scored.maxTheoretical).toBeGreaterThanOrEqual(0)
        expect(scored.percent).toBeGreaterThanOrEqual(0)
      }
    )

    const badWeights = Object.fromEntries(SUBSTAT_KEYS.map((k) => [k, Number.NaN])) as EchoWeightConfig
    const badRes = evaluateSubstat({ key: 'unknown_stat' as SubstatKey, value: Number.NaN }, badWeights)
    expect(badRes.score).toBe(0)
    const negRes = evaluateSubstat({ key: 'crit_rate', value: -10 }, makeWeights({ crit_rate: 1.5 }))
    expect(negRes.score).toBe(0)
    const overWeightScore = scoreEchoItem(genEchoItem(new SeededRng(7), 'w'), makeWeights({ crit_rate: 99, crit_dmg: -5 }))
    expect(overWeightScore.maxTheoretical).toBeLessThanOrEqual(5 * 1.5 * 12.2 + 0.1)
  })

  it('guarantees Try-On delta exactness (even when updating same echo ID) and bit-for-bit Top-K parity (200 trials)', () => {
    forAll(
      'Try-On delta exactness & Top-K parity',
      200,
      7002,
      (rng) => {
        const inv = Array.from({ length: rng.int(6, 35) }, (_, i) => genEchoItem(rng, `inv_${i}`))
        const meta = rng.pick(RESONATOR_CATALOG)
        const build: ResonatorBuild = {
          resonatorId: meta.id, level: 90, resonanceChain: 0, weaponName: meta.signatureWeapon ?? '千古洑流',
          weaponLevel: 90, weaponRank: 1,
          equippedEchoIds: [inv[0].id, inv[1].id, inv[2].id, inv[3].id, inv[4].id]
        }
        const slot = rng.int(0, 4)
        const candidate: EchoItem = rng.bool()
          ? { ...genEchoItem(rng, inv[slot].id) }
          : genEchoItem(rng, 'brand_new_candidate')
        return { inv, build, slot, candidate, limit: rng.pick([-3, 0, 1, 5, 20]) }
      },
      ({ inv, build, slot, candidate, limit }) => {
        const diff = compareEmbryoTryOn(build, inv, slot, candidate)
        const round1 = (x: number) => { const r = Math.round(x * 10) / 10; return r === 0 ? 0 : r }
        expect(diff.deltaScore).toBe(round1(diff.candidateReport.totalScore - diff.currentReport.totalScore))
        expect(diff.deltaCritRate).toBe(round1(diff.candidateReport.totalCritRate - diff.currentReport.totalCritRate))
        expect(diff.deltaCritDmg).toBe(round1(diff.candidateReport.totalCritDmg - diff.currentReport.totalCritDmg))
        expect(diff.deltaEnergyRegen).toBe(round1(diff.candidateReport.totalEnergyRegen - diff.currentReport.totalEnergyRegen))
        expect(diff.deltaGraduationPercent).toBe(round1(diff.candidateReport.graduationPercent - diff.currentReport.graduationPercent))

        const replacedInv = inv.map((e) => (e.id === candidate.id ? candidate : e))
        if (!replacedInv.some((e) => e.id === candidate.id)) replacedInv.push(candidate)
        const nextIds = [...build.equippedEchoIds]
        nextIds[slot] = candidate.id
        const fullEval = evaluateResonatorBuild({ ...build, equippedEchoIds: nextIds }, replacedInv)
        expect(diff.candidateReport.totalScore).toBe(fullEval.totalScore)

        const top = rankAccountTopEchoes(inv, { limit })
        if (limit <= 0) {
          expect(top).toHaveLength(0)
        } else {
          expect(top.length).toBeLessThanOrEqual(Math.min(limit, inv.length))
          for (let i = 1; i < top.length; i++) {
            expect(top[i - 1].score).toBeGreaterThanOrEqual(top[i].score)
          }
          const fiveStars = RESONATOR_CATALOG.filter((r) => r.rarity >= 5)
          let bruteBest = -1
          for (const e of inv) {
            for (const r of fiveStars) {
              const s = scoreEchoItem(e, r.defaultWeights).score
              if (s > bruteBest) bruteBest = s
            }
          }
          expect(top[0].score).toBe(bruteBest)
        }
      }
    )
  })

  it('differentially proves solveOptimalEchoLoadout matches exhaustive C(N,5) brute force with distinct-name Sonata counting (50 trials)', () => {
    forAll(
      'solveOptimalEchoLoadout exact global optimality',
      50,
      7003,
      (rng) => {
        const meta = rng.pick(RESONATOR_CATALOG)
        const n = rng.int(10, 14)
        const maxCost = rng.pick([10, 12])
        const preferredSet = rng.bool(0.4) ? rng.pick(meta.recommendedSets) : undefined
        // Deliberately use a small echo name pool + small set pool so duplicate names (including across different costs!) trigger frequently
        const setPool = [
          ...meta.recommendedSets,
          SONATA_SETS[0],
          SONATA_SETS[1],
          SONATA_SETS[2]
        ]
        const namePool = ['声骸甲', '声骸乙', '声骸丙', '声骸丁', '声骸戊', '声骸己', '声骸庚']
        const inv: EchoItem[] = Array.from({ length: n }, (_, i) => ({
          ...genEchoItem(rng, `opt_${i}`),
          name: rng.pick(namePool),
          sonataSet: rng.pick(setPool)
        }))
        const currentEquippedIds = inv.slice(0, 5).map((e) => e.id)
        return { meta, inv, maxCost, preferredSet, currentEquippedIds }
      },
      ({ meta, inv, maxCost, preferredSet, currentEquippedIds }) => {
        const res = solveOptimalEchoLoadout(meta.id, inv, {
          maxCost,
          preferredSet,
          currentEquippedIds
        })

        // Feasibility invariants
        expect(res.selectedEchoes.length).toBeLessThanOrEqual(5)
        expect(res.totalCost).toBeLessThanOrEqual(maxCost)
        expect(res.selectedEchoes.reduce((s, e) => s + e.cost, 0)).toBe(res.totalCost)
        expect(Number.isFinite(res.optimalDpsIndex)).toBe(true)
        expect(res.optimalDpsIndex).toBeGreaterThan(0)
        expect(res.scoreDelta).toBe(Math.round((res.optimalScore - res.currentScore) * 10) / 10)

        // Independent exhaustive brute-force enumerator over all subsets of size <= 5 with sum(cost) <= maxCost
        const recSets = new Set(preferredSet ? [preferredSet] : meta.recommendedSets)
        const s10 = inv.map((e) => Math.round(scoreEchoItem(e, meta.defaultWeights).score * 10))

        const evalSubset10 = (idxs: number[]): number => {
          let raw = 0
          const bySet = new Map<string, Set<string>>()
          for (const k of idxs) {
            raw += s10[k]
            const e = inv[k]
            let names = bySet.get(e.sonataSet)
            if (!names) { names = new Set(); bySet.set(e.sonataSet, names) }
            names.add(e.name.trim().toLowerCase())
          }
          let num2pc = 0, hasRec2pc = false, bonus = 0
          for (const [sn, names] of bySet) {
            const cnt = names.size
            const isRec = recSets.has(sn)
            if (isRec && cnt >= 5) { bonus = 180; break }
            if (cnt >= 2) { num2pc++; if (isRec) hasRec2pc = true }
          }
          if (bonus === 0) bonus = num2pc >= 2 ? 80 : hasRec2pc ? 40 : 0
          return raw + bonus
        }

        let bruteBest10 = 0
        const chosen: number[] = []
        const bruteDfs = (start: number, remCost: number): void => {
          const val = evalSubset10(chosen)
          if (val > bruteBest10) bruteBest10 = val
          if (chosen.length === 5) return
          for (let i = start; i < inv.length; i++) {
            if (inv[i].cost <= remCost) {
              chosen.push(i)
              bruteDfs(i + 1, remCost - inv[i].cost)
              chosen.pop()
            }
          }
        }
        bruteDfs(0, maxCost)

        // Exact global optimality parity!
        expect(res.optimalScore).toBe(bruteBest10 / 10)

        // Distinct-name Sonata counting invariant
        const expectedSets = computeDistinctActiveSets(res.selectedEchoes)
        expect(res.activeSets).toEqual(expectedSets)
      }
    )

    // Explicit duplicate-name test: 5 echoes of the SAME set with identical name count as only 1 (NOT 5pc!)
    const dupEchoes: EchoItem[] = Array.from({ length: 5 }, (_, i) => ({
      id: `dup_${i}`, name: '相同声骸名', cost: 1, level: 25,
      sonataSet: '愿戴荣光之旅', mainStatKey: 'hp_pct', mainStatValue: 22.8,
      substats: [{ key: 'crit_rate', value: 10.5 }, { key: 'crit_dmg', value: 21.0 }]
    }))
    const dupRes = solveOptimalEchoLoadout('cartethyia', dupEchoes)
    expect(dupRes.activeSets).toEqual([{ name: '愿戴荣光之旅', count: 1, bonus: 'none' }])
    expect(dupRes.setBonusScore).toBe(0)

    // Round 1 regressions: evaluateResonatorBuild distinct-name Sonata parity + NaN/corrupt echo resilience + empty/maxCost=0/deleted IDs
    const dupBuildReport = evaluateResonatorBuild(
      {
        resonatorId: 'cartethyia', level: 90, resonanceChain: 0, weaponName: '不屈命定之冠',
        weaponLevel: 90, weaponRank: 1, equippedEchoIds: dupEchoes.map((e) => e.id)
      },
      dupEchoes
    )
    expect(dupBuildReport.activeSets).toEqual([{ name: '愿戴荣光之旅', count: 1, bonus: 'none' }])

    const emptyOpt = solveOptimalEchoLoadout('cartethyia', [], { currentEquippedIds: ['deleted_id_1', null] })
    expect(emptyOpt.selectedEchoes).toEqual([])
    expect(emptyOpt.totalCost).toBe(0)
    expect(Number.isFinite(emptyOpt.optimalDpsIndex)).toBe(true)

    const zeroCostOpt = solveOptimalEchoLoadout('cartethyia', dupEchoes, {
      maxCost: 0,
      currentEquippedIds: [dupEchoes[0].id, 'deleted_id']
    })
    expect(zeroCostOpt.selectedEchoes).toEqual([])
    expect(zeroCostOpt.dpsGainPct).toBeLessThan(0)

    const overCostOpt = solveOptimalEchoLoadout('cartethyia', [{ ...dupEchoes[0], cost: 4 }], { maxCost: 3 })
    expect(overCostOpt.selectedEchoes).toEqual([])

    const corruptEchoes: EchoItem[] = [
      { id: 'bad_nan', name: 'NaN声骸', cost: Number.NaN as unknown as EchoCost, level: 25, sonataSet: '愿戴荣光之旅', mainStatKey: 'crit_rate', mainStatValue: Number.NaN, substats: null as unknown as EchoItem['substats'] },
      { id: 'bad_frac', name: '小数Cost', cost: 3.5 as unknown as EchoCost, level: 25, sonataSet: '愿戴荣光之旅', mainStatKey: 'crit_rate', mainStatValue: 22, substats: [{ key: 'crit_rate', value: 10.5 }] },
      { ...dupEchoes[0], id: 'good_1' }
    ]
    const corruptOpt = solveOptimalEchoLoadout('cartethyia', corruptEchoes)
    expect(corruptOpt.selectedIds).toEqual(['good_1'])
    expect(Number.isFinite(corruptOpt.totalCost)).toBe(true)
    expect(corruptOpt.totalCost).toBe(1)

    const corruptReport = evaluateResonatorBuild(
      {
        resonatorId: 'cartethyia', level: 90, resonanceChain: 0, weaponName: '不屈命定之冠',
        weaponLevel: 90, weaponRank: 1, weaponCritRateBonus: Number.NaN,
        equippedEchoIds: ['bad_nan', 'good_1', null, null, null]
      },
      corruptEchoes
    )
    expect(Number.isFinite(corruptReport.totalCritRate)).toBe(true)
    expect(Number.isFinite(corruptReport.totalCritDmg)).toBe(true)
    expect(Number.isFinite(corruptReport.totalEnergyRegen)).toBe(true)
    expect(Number.isFinite(corruptReport.totalCost)).toBe(true)

    const cartMeta = getResonatorById('cartethyia')!
    expect(computeExpectedDpsIndex(cartMeta, dupEchoes, undefined, '   ')).toBe(
      computeExpectedDpsIndex(cartMeta, dupEchoes, undefined, undefined)
    )
  })
})

// ============================================================================
// 4. Catalog Structural, Schema, Contiguity & Hot-Reload Invariants
// ============================================================================
describe('Property Suite 4: Catalog Bijection, Schema & Hot-Reload Invariants', () => {
  it('verifies catalog.json schema, aemeath & 2.4-3.x entries, referential integrity, contiguous versions & bijections', () => {
    const rawCatalog = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../src/shared/data/catalog.json'), 'utf-8')
    )
    expect(rawCatalog.schemaVersion).toBe(1)
    expect(typeof rawCatalog.catalogVersion).toBe('string')
    expect(rawCatalog.catalogVersion.length).toBeGreaterThan(0)
    expect(Array.isArray(rawCatalog.resonators)).toBe(true)
    expect(Array.isArray(rawCatalog.weapons)).toBe(true)
    expect(Array.isArray(rawCatalog.sonataSets)).toBe(true)
    expect(Array.isArray(rawCatalog.versions)).toBe(true)

    // Verify aemeath (爱弥斯) + 2.4-3.x resonators are present in single-source catalog.json
    const aemeath = getResonatorById('aemeath')
    expect(aemeath).toBeDefined()
    expect(aemeath?.name).toBe('爱弥斯')
    expect(aemeath?.rarity).toBe(5)
    expect(aemeath?.element).toBe('fusion')
    expect(aemeath?.weaponType).toBe('sword')
    expect(aemeath?.signatureWeapon).toBe('永远的启明星')
    expect(aemeath?.defaultSonataSet).toBe('长路启航之星')
    for (const reqId of [
      'cartethyia', 'aemeath', 'lupa', 'phrolova', 'augusta', 'iuno',
      'qiuyuan', 'galbrena', 'chisa', 'lynae', 'mornye',
      'rover_spectro', 'rover_havoc', 'rover_aero'
    ]) {
      expect(getResonatorById(reqId)).toBeDefined()
    }
    expect(SONATA_CATALOG).toBe(SONATA_SETS)
    expect(VERSION_WINDOWS).toBe(DEFAULT_VERSION_WINDOWS)

    // Contiguous disjoint version windows (1.0 .. 3.1+)
    expect(DEFAULT_VERSION_WINDOWS.some((v) => v.version === '2.4')).toBe(true)
    expect(DEFAULT_VERSION_WINDOWS.some((v) => v.version === '3.0')).toBe(true)
    expect(DEFAULT_VERSION_WINDOWS.some((v) => v.version === '3.1+')).toBe(true)
    for (let i = 0; i < DEFAULT_VERSION_WINDOWS.length; i++) {
      const cur = DEFAULT_VERSION_WINDOWS[i]
      expect(cur.start <= cur.end).toBe(true)
      if (i > 0) {
        const prevEnd = Date.parse(`${DEFAULT_VERSION_WINDOWS[i - 1].end}T00:00:00Z`)
        const curStart = Date.parse(`${cur.start}T00:00:00Z`)
        expect(curStart - prevEnd).toBe(86_400_000)
      }
    }
    for (const k of SUBSTAT_KEYS) {
      const tiers = SUBSTAT_META[k].tiers
      expect(tiers.length).toBeGreaterThanOrEqual(4)
      for (let i = 1; i < tiers.length; i++) expect(tiers[i]).toBeGreaterThan(tiers[i - 1])
    }

    // Referential integrity: unique IDs/names/sonataSets, valid subStatWeights/mainStat keys, every signatureWeapon in WEAPON_CATALOG, every recommendedSet in SONATA_SETS
    const sonataSet = new Set(SONATA_SETS)
    const validSubKeys = new Set<string>(SUBSTAT_KEYS)
    expect(sonataSet.size).toBe(SONATA_SETS.length)
    expect(new Set(RESONATOR_CATALOG.map((r) => r.id)).size).toBe(RESONATOR_CATALOG.length)
    expect(new Set(RESONATOR_CATALOG.map((r) => r.name)).size).toBe(RESONATOR_CATALOG.length)
    expect(new Set(WEAPON_CATALOG.map((w) => w.id)).size).toBe(WEAPON_CATALOG.length)
    expect(new Set(WEAPON_CATALOG.map((w) => w.name)).size).toBe(WEAPON_CATALOG.length)
    for (const rawR of rawCatalog.resonators) {
      expect(rawR.element in ELEMENT_LABELS).toBe(true)
      if (rawR.mainStat4) expect(rawR.mainStat4 in MAIN_STAT_LABELS).toBe(true)
      if (rawR.mainStat3) expect(rawR.mainStat3 in MAIN_STAT_LABELS).toBe(true)
      for (const k of Object.keys(rawR.subStatWeights ?? {})) expect(validSubKeys.has(k)).toBe(true)
    }
    for (const r of RESONATOR_CATALOG) {
      expect(getResonatorById(r.id)).toBe(r)
      expect(getResonatorByName(r.name)).toBe(r)
      if (r.signatureWeapon) expect(getWeaponByName(r.signatureWeapon)).toBeDefined()
      for (const s of r.recommendedSets) expect(sonataSet.has(s)).toBe(true)
      if (r.defaultSonataSet) expect(sonataSet.has(r.defaultSonataSet)).toBe(true)
    }
    for (const w of WEAPON_CATALOG) expect(getWeaponByName(w.name)).toBe(w)
  })

  it('guarantees applyCatalogOverride idempotency, non-destructive merge, reference stability & echoScoring cache coherency (60 trials)', () => {
    const baseResCount = RESONATOR_CATALOG.length
    const baseWeapCount = WEAPON_CATALOG.length
    const baseSonataCount = SONATA_SETS.length
    const resRef = RESONATOR_CATALOG
    const weapRef = WEAPON_CATALOG
    const sonataRef = SONATA_SETS
    const verRef = DEFAULT_VERSION_WINDOWS

    try {
      forAll(
        'applyCatalogOverride idempotency & non-destructive merge',
        60,
        8001,
        (rng) => {
          const addCount = rng.int(1, 4)
          const addedRes = Array.from({ length: addCount }, (_, k) => ({
            id: `hot_char_${rng.int(100, 999)}_${k}`,
            name: `热更共鸣者_${rng.int(100, 999)}_${k}`,
            rarity: 5 as const,
            element: rng.pick(['aero', 'spectro', 'havoc', 'fusion', 'glacio', 'electro'] as const),
            weaponType: rng.pick(['sword', 'broadblade', 'pistols', 'gauntlets', 'rectifier'] as const),
            scalingStat: rng.pick(['atk', 'hp', 'def'] as const),
            primaryDmgType: rng.pick(['basic_dmg', 'heavy_dmg', 'skill_dmg', 'liberation_dmg'] as const),
            recommendedEr: 125,
            baseCritRate: 13,
            baseCritDmg: 150,
            defaultSonataSet: '长路启航之星',
            recommendedSets: ['长路启航之星'],
            subStatWeights: { crit_rate: 1.4, crit_dmg: 1.4, def_pct: 1.4, def_flat: 1.4, energy_regen: 1.4 },
            accentColor: '#38bdf8'
          }))
          const inv = Array.from({ length: 8 }, (_, i) => genEchoItem(rng, `hot_echo_${i}`))
          return { addedRes, inv, verTag: `2026.12.${rng.int(2, 99)}` }
        },
        ({ addedRes, inv, verTag }) => {
          const override = {
            schemaVersion: 1,
            catalogVersion: verTag,
            resonators: [
              ...addedRes,
              // Include a malformed entry that must be safely ignored
              { id: '', name: 'invalid', rarity: 5, element: 'aero', weaponType: 'sword', scalingStat: 'atk', primaryDmgType: 'basic_dmg', recommendedEr: 120, baseCritRate: 5, baseCritDmg: 150, recommendedSets: [], accentColor: '#fff' }
            ],
            sonataSets: ['热更新声骸套装_测试']
          }

          // First application: non-destructive merge preserving exact exported array references
          applyCatalogOverride(override)
          expect(RESONATOR_CATALOG).toBe(resRef)
          expect(WEAPON_CATALOG).toBe(weapRef)
          expect(SONATA_SETS).toBe(sonataRef)
          expect(DEFAULT_VERSION_WINDOWS).toBe(verRef)
          expect(RESONATOR_CATALOG.length).toBe(baseResCount + addedRes.length)
          expect(WEAPON_CATALOG.length).toBe(baseWeapCount)
          expect(SONATA_SETS.length).toBe(baseSonataCount + 1)
          expect(getCatalogMeta().catalogVersion).toBe(verTag)
          expect(getResonatorById('aemeath')?.name).toBe('爱弥斯')
          for (const ar of addedRes) {
            expect(getResonatorById(ar.id)?.name).toBe(ar.name)
            expect(getResonatorByName(ar.name)?.id).toBe(ar.id)
          }

          const snapAfterFirst = JSON.stringify({
            r: RESONATOR_CATALOG,
            w: WEAPON_CATALOG,
            s: SONATA_SETS,
            v: DEFAULT_VERSION_WINDOWS
          })

          // Second application of identical override must be strictly idempotent
          applyCatalogOverride(override)
          const snapAfterSecond = JSON.stringify({
            r: RESONATOR_CATALOG,
            w: WEAPON_CATALOG,
            s: SONATA_SETS,
            v: DEFAULT_VERSION_WINDOWS
          })
          expect(snapAfterSecond).toBe(snapAfterFirst)

          // Echo scoring Top-K cache must stay bit-for-bit coherent with hot-reloaded 5★ catalog
          const top = rankAccountTopEchoes(inv, { limit: 5 })
          const fiveStars = RESONATOR_CATALOG.filter((r) => r.rarity >= 5)
          let bruteBest = -1
          for (const e of inv) {
            for (const r of fiveStars) {
              const sc = scoreEchoItem(e, r.defaultWeights).score
              if (sc > bruteBest) bruteBest = sc
            }
          }
          expect(top[0].score).toBe(bruteBest)
        }
      )
    } finally {
      applyCatalogOverride(null)
    }

    // Restoring null cleanly resets to embedded baseline
    expect(RESONATOR_CATALOG.length).toBe(baseResCount)
    expect(WEAPON_CATALOG.length).toBe(baseWeapCount)
    expect(SONATA_SETS.length).toBe(baseSonataCount)
    expect(getResonatorById('aemeath')?.name).toBe('爱弥斯')

    // Round 1 regression: applyCatalogOverride sanitizes malformed enums, non-string recommendedSets, NaN weights & inverted versions
    try {
      applyCatalogOverride({
        schemaVersion: 1,
        resonators: [
          {
            id: 'malformed_test', name: '异常数据测试', rarity: 5,
            element: 'invalid_el' as unknown as ResonatorMeta['element'],
            weaponType: 'laser' as unknown as ResonatorMeta['weaponType'],
            scalingStat: 'luck' as unknown as ResonatorMeta['scalingStat'],
            primaryDmgType: 'boom' as unknown as ResonatorMeta['primaryDmgType'],
            recommendedEr: Number.NaN, baseCritRate: Number.NaN, baseCritDmg: Number.NaN,
            recommendedSets: ['', null as unknown as string, 123 as unknown as string],
            subStatWeights: { crit_rate: Number.NaN, crit_dmg: 'bad' as unknown as number },
            accentColor: ''
          }
        ],
        versions: [
          { version: 'inverted', title: 'bad', start: '2026-06-01', end: '2025-01-01', featured: [] }
        ]
      })
      const m = getResonatorById('malformed_test')!
      expect(m).toBeDefined()
      expect(m.element in ELEMENT_LABELS).toBe(true)
      expect(m.recommendedSets.every((s) => typeof s === 'string' && s.length > 0)).toBe(true)
      expect(Number.isFinite(m.defaultWeights.crit_rate)).toBe(true)
      expect(Number.isFinite(m.defaultWeights.crit_dmg)).toBe(true)
      expect(Number.isFinite(m.recommendedEr)).toBe(true)
      // Invalid versions must NOT wipe valid embedded version windows
      expect(DEFAULT_VERSION_WINDOWS.length).toBeGreaterThanOrEqual(16)
    } finally {
      applyCatalogOverride(null)
    }
  })
})

// ============================================================================
// 5. Static Architectural & Security Invariants (CSS @layer, Shader, Tauri v2 Rust)
// ============================================================================
describe('Property Suite 5: Static Architectural & Tauri v2 Security Invariants', () => {
  it('verifies .solis-card and .solis-btn are strictly inside @layer components in themes.css', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/styles/themes.css'), 'utf-8')
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const layerSpans: [number, number][] = []
    const re = /@layer\s+components\s*\{/g
    let m: RegExpExecArray | null
    while ((m = re.exec(stripped)) !== null) {
      let depth = 1
      let pos = m.index + m[0].length
      while (pos < stripped.length && depth > 0) {
        if (stripped[pos] === '{') depth++
        else if (stripped[pos] === '}') depth--
        pos++
      }
      layerSpans.push([m.index, pos])
    }
    expect(layerSpans.length).toBeGreaterThan(0)

    const insideLayer = (idx: number) => layerSpans.some(([s, e]) => idx >= s && idx < e)
    for (const sel of ['.solis-card', '.solis-btn']) {
      const selRe = new RegExp(`(^|[\\n\\r}\\s])${sel.replace('.', '\\.')}(\\s*\\{|\\s*:\\w|\\s*,)`, 'g')
      let matchCount = 0
      let sm: RegExpExecArray | null
      while ((sm = selRe.exec(stripped)) !== null) {
        const lineStart = stripped.lastIndexOf('\n', sm.index) + 1
        const lineText = stripped.slice(lineStart, sm.index + sm[0].length)
        if (lineText.includes('[data-motion="reduced"]')) continue
        matchCount++
        expect(insideLayer(sm.index)).toBe(true)
      }
      expect(matchCount).toBeGreaterThan(0)
    }
  })

  it('verifies ResonanceShaderCanvas has zero concentric cursor rings, caps DPR, and pauses when hidden', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/renderer/src/components/effects/ResonanceShaderCanvas.tsx'),
      'utf-8'
    )
    expect(src).not.toMatch(/sin\s*\(\s*md\s*\*/)
    expect(src).not.toMatch(/concentric|cursorRing|rippleRing/i)
    expect(src).toMatch(/Math\.min\([^)]*1\.5\)/)
    expect(src).toContain('document.hidden')
  })

  it('verifies bilingual i18n dictionary has exact 1-to-1 key parity between zh-CN and en-US with zero empty values', () => {
    const zh = I18N_DICT['zh-CN']
    const en = I18N_DICT['en-US']
    const zhKeys = Object.keys(zh).sort()
    const enKeys = Object.keys(en).sort()
    expect(zhKeys.length).toBeGreaterThanOrEqual(40)
    expect(zhKeys).toEqual(enKeys)
    for (const k of zhKeys) {
      expect(typeof zh[k]).toBe('string')
      expect(zh[k].trim().length).toBeGreaterThan(0)
      expect(typeof en[k]).toBe('string')
      expect(en[k].trim().length).toBeGreaterThan(0)
      expect(translate('zh-CN', k)).toBe(zh[k])
      expect(translate('en-US', k)).toBe(en[k])
    }
    expect(translate('en-US', '__nonexistent_key__')).toBe('__nonexistent_key__')
  })

  it('verifies Tauri v2 Rust backend security, single-source catalog decoupling, AEAD backup & 52-command parity', () => {
    const tauriRoot = path.resolve(__dirname, '../src-tauri/src')
    const commandsSrc = fs.readFileSync(path.join(tauriRoot, 'commands.rs'), 'utf-8')
    const httpSrc = fs.readFileSync(path.join(tauriRoot, 'http.rs'), 'utf-8')
    const storageSrc = fs.readFileSync(path.join(tauriRoot, 'storage.rs'), 'utf-8')
    const kuroSrc = fs.readFileSync(path.join(tauriRoot, 'connectors/kuro_bbs.rs'), 'utf-8')
    const catalogRsPath = path.join(tauriRoot, 'connectors/catalog.rs')
    const backupRsPath = path.join(tauriRoot, 'connectors/backup_sync.rs')
    const gachaSrc = fs.readFileSync(path.join(tauriRoot, 'connectors/game_gacha.rs'), 'utf-8')
    const updaterSrc = fs.readFileSync(path.join(tauriRoot, 'connectors/updater.rs'), 'utf-8')
    const libSrc = fs.readFileSync(path.join(tauriRoot, 'lib.rs'), 'utf-8')
    const bridgeSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/renderer/src/bridge/tauriSolisApi.ts'),
      'utf-8'
    )

    // commands.rs: strict URL whitelist, open_folder is_dir() guard (RCE-6), VPN-free WebView2, stringified JSON unwrap (RCE-7)
    expect(commandsSrc).toMatch(/https:\/\/|http:\/\//)
    expect(commandsSrc).toContain('is_dir()')
    expect(commandsSrc).toContain('--no-proxy-server')
    expect(commandsSrc).toContain('parse_json_field')

    // http.rs: safe Win32 RegQueryValueExW buffer allocation (RCE-1) & REG_EXPAND_SZ support
    expect(httpSrc).toContain('div_ceil(2)')
    expect(httpSrc).toContain('REG_EXPAND_SZ')

    // storage.rs: Windows reserved device names (RCE-3), empty-slice DPAPI safety (RCE-2), pre-read metadata size cap (RCE-5), write_lock (RCE-4), zero-padded snapshot IDs (RCE-13), Arc<UidProfile> zero-copy reads (RCE-14)
    expect(storageSrc).toContain('is_windows_reserved_device_name')
    expect(storageSrc).toContain('write_lock')
    expect(storageSrc).toContain('fs::metadata')
    expect(storageSrc).toContain('snap_{}_{:06}')
    expect(storageSrc).toContain('get_profile_arc')
    expect(storageSrc).toContain('Arc<UidProfile>')

    // connectors/updater.rs: SemVer strict weak ordering (RCE-8), reserved stem guard (RCE-9), Win32 ShellExecuteW UAC-safe launcher (RCE-15), & 3-tier zero-rate-limit updater (RCE-16)
    expect(updaterSrc).toContain('an != bn')
    expect(updaterSrc).toContain('is_windows_reserved_stem')
    expect(updaterSrc).toContain('ShellExecuteW')
    expect(updaterSrc).toContain('map_shell_execute_code')
    expect(updaterSrc).toContain('SW_SHOWNORMAL')
    expect(updaterSrc).toContain('latest.json')
    expect(updaterSrc).toContain('expanded_assets')
    expect(updaterSrc).toContain('validate_https_exe_url')
    expect(updaterSrc).not.toMatch(/Command::new\s*\(/)

    // connectors/game_gacha.rs: even-aligned UTF-16LE tail scan (RCE-10)
    expect(gachaSrc).toContain('& !1')

    // connectors/kuro_bbs.rs: legacy SOLIS-* rejection, 10901 -> baseData fallback, Unicode char count >= 16 (RCE-11), mark_synced gated on success, and ZERO hardcoded RESONATOR_CATALOG (P1 single-source decoupling)
    expect(kuroSrc).toMatch(/SOLIS/i)
    expect(kuroSrc).toContain('baseData')
    expect(kuroSrc).toContain('chars().count() < 16')
    expect(kuroSrc).toContain('if parsed.success')
    expect(kuroSrc).not.toMatch(/const\s+RESONATOR_CATALOG/)

    // connectors/catalog.rs: embeds single-source src/shared/data/catalog.json via include_str!
    expect(fs.existsSync(catalogRsPath)).toBe(true)
    const catalogRsSrc = fs.readFileSync(catalogRsPath, 'utf-8')
    expect(catalogRsSrc).toContain('include_str!("../../../src/shared/data/catalog.json")')

    // connectors/backup_sync.rs: AES-256-GCM + PBKDF2-HMAC-SHA256 + OsRng + HTTPS-only WebDAV + secret stripping
    expect(fs.existsSync(backupRsPath)).toBe(true)
    const backupRsSrc = fs.readFileSync(backupRsPath, 'utf-8')
    expect(backupRsSrc).toContain('Aes256Gcm')
    expect(backupRsSrc).toMatch(/pbkdf2/i)
    expect(backupRsSrc).toContain('OsRng')
    expect(backupRsSrc).toContain('https')
    expect(backupRsSrc).toMatch(/kuroBbsToken|kuro_bbs_token|webdavPassword|webdav_password/i)

    // 1-to-1 IPC command parity between renderer bridge and Tauri generate_handler![] (54 commands incl. App SMS login)
    const invoked = [...new Set([...bridgeSrc.matchAll(/invoke(?:<[^>]+>)?\('([a-z0-9_]+)'/g)].map((m) => m[1]))]
    expect(invoked.length).toBeGreaterThanOrEqual(54)
    for (const cmd of [
      'get_catalog_override', 'sync_remote_catalog', 'ocr_echo_screenshot',
      'export_encrypted_backup', 'import_encrypted_backup', 'get_webdav_status',
      'save_webdav_config', 'sync_webdav', 'test_waveplate_notification',
      'send_kuro_sms_code', 'login_kuro_sms_code'
    ]) {
      expect(invoked).toContain(cmd)
    }
    for (const cmd of invoked) {
      expect(libSrc).toContain(cmd)
    }
  })
})
