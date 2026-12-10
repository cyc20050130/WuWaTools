import { getTheoreticalFiveStarPmf } from './gachaAnalytics'
import type { PlannerCdfPoint, PlannerDPResult, PlannerInput } from '../types/domain'

function convolvePmf(a: number[], b: number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0)
  for (let i = 0; i < a.length; i++) {
    const ai = a[i]
    if (ai === 0) continue
    for (let j = 0; j < b.length; j++) {
      const bj = b[j]
      if (bj === 0) continue
      out[i + j] += ai * bj
    }
  }
  return out
}

function addWeightedPmf(a: number[], weightA: number, b: number[], weightB: number): number[] {
  const len = Math.max(a.length, b.length)
  const out = new Array<number>(len).fill(0)
  for (let i = 0; i < a.length; i++) out[i] += a[i] * weightA
  for (let i = 0; i < b.length; i++) out[i] += b[i] * weightB
  return out
}

/**
 * 计算获取「单只限定 UP 角色」的精确抽数 PMF（含 50/50 歪池逻辑）
 */
function getFeaturedCharCopyPmf(startPity: number, guaranteed: boolean): number[] {
  const firstFiveStar = getTheoreticalFiveStarPmf(startPity)
  if (guaranteed) {
    return firstFiveStar
  }
  const freshFiveStar = getTheoreticalFiveStarPmf(0)
  const loseThenWin = convolvePmf(firstFiveStar, freshFiveStar)
  return addWeightedPmf(firstFiveStar, 0.5, loseThenWin, 0.5)
}

/**
 * 鸣潮精确动态规划（卷积等价 Exact DP）攒抽概率推演引擎
 * - 角色活动池：80 硬保底、66+ 软保底递增、50/50 大小保底继承
 * - 武器活动池：80 硬保底、66+ 软保底递增、100% 不歪
 */
export function computeExactDPPlanner(input: PlannerInput): PlannerDPResult {
  const startTime = performance.now()

  // 1. 统计当前资源与周期收入折算抽数
  const coralPulls = input.useCoralForPulls ? Math.floor(Math.max(0, input.afterglowCoral) / 8) : 0
  const currentResourcePulls =
    Math.floor(Math.max(0, input.astrite) / 160) +
    Math.max(0, input.radiantTide) +
    Math.max(0, input.forgingTide) +
    coralPulls

  const dailyAstrite = Math.max(0, input.daysUntilEnd) * (60 + (input.hasLuniteSub ? 90 : 0))
  const podcastAstrite = input.hasPodcast ? 680 + 5 * 160 : 0
  const towerAstrite = Math.max(0, input.towerPeriods) * 700
  const periodicAstrite = dailyAstrite + podcastAstrite + towerAstrite + Math.max(0, input.eventAstrite)
  const periodicIncomePulls = Math.floor(periodicAstrite / 160)
  const totalBudgetPulls = currentResourcePulls + periodicIncomePulls

  const targetChars = Math.max(0, Math.min(7, Math.floor(input.targetCharCopies)))
  const targetWeapons = Math.max(0, Math.min(5, Math.floor(input.targetWeaponCopies)))

  // 若未设定任何目标，达成概率 100%
  if (targetChars === 0 && targetWeapons === 0) {
    return {
      totalBudgetPulls,
      currentResourcePulls,
      periodicIncomePulls,
      targetSuccessProbability: 1,
      p50Pulls: 0,
      p80Pulls: 0,
      p95Pulls: 0,
      expectedPulls: 0,
      cdfCurve: [{ pulls: 0, probability: 1 }],
      computeTimeMs: Number((performance.now() - startTime).toFixed(2))
    }
  }

  // 2. 精确卷积角色目标 PMF
  let totalPmf: number[] = [1]
  const freshCharCopyPmf = getFeaturedCharCopyPmf(0, false)
  for (let c = 0; c < targetChars; c++) {
    const copyPmf =
      c === 0
        ? getFeaturedCharCopyPmf(
            Math.max(0, Math.min(79, Math.floor(input.currentCharPity))),
            input.isCharGuaranteed
          )
        : freshCharCopyPmf
    totalPmf = convolvePmf(totalPmf, copyPmf)
  }

  // 3. 精确卷积专武目标 PMF（100% 不歪）
  const freshWeaponCopyPmf = getTheoreticalFiveStarPmf(0)
  for (let w = 0; w < targetWeapons; w++) {
    const copyPmf =
      w === 0
        ? getTheoreticalFiveStarPmf(
            Math.max(0, Math.min(79, Math.floor(input.currentWeaponPity)))
          )
        : freshWeaponCopyPmf
    totalPmf = convolvePmf(totalPmf, copyPmf)
  }

  // 4. 构建精确 CDF 与分位点 P50 / P80 / P95
  const cdf = new Array<number>(totalPmf.length).fill(0)
  let acc = 0
  let expectedPulls = 0
  let p50Pulls = totalPmf.length - 1
  let p80Pulls = totalPmf.length - 1
  let p95Pulls = totalPmf.length - 1
  let found50 = false
  let found80 = false
  let found95 = false

  for (let n = 0; n < totalPmf.length; n++) {
    acc += totalPmf[n]
    const clamped = Math.min(1, acc)
    cdf[n] = clamped
    expectedPulls += n * totalPmf[n]
    if (!found50 && clamped >= 0.5) {
      p50Pulls = n
      found50 = true
    }
    if (!found80 && clamped >= 0.8) {
      p80Pulls = n
      found80 = true
    }
    if (!found95 && clamped >= 0.95) {
      p95Pulls = n
      found95 = true
    }
  }

  const targetSuccessProbability =
    totalBudgetPulls >= cdf.length - 1 ? 1 : (cdf[Math.max(0, totalBudgetPulls)] ?? 0)

  // 采样 CDF 曲线点（确保图表渲染点位流畅且包含预算点与起止点）
  const maxPlotPulls = Math.max(totalPmf.length - 1, totalBudgetPulls)
  const step = Math.max(1, Math.floor(maxPlotPulls / 90))
  const cdfCurve: PlannerCdfPoint[] = []
  for (let p = 0; p <= maxPlotPulls; p += step) {
    cdfCurve.push({
      pulls: p,
      probability: p >= cdf.length - 1 ? 1 : (cdf[p] ?? 0)
    })
  }
  if (cdfCurve[cdfCurve.length - 1]?.pulls !== maxPlotPulls) {
    cdfCurve.push({
      pulls: maxPlotPulls,
      probability: maxPlotPulls >= cdf.length - 1 ? 1 : (cdf[maxPlotPulls] ?? 0)
    })
  }

  return {
    totalBudgetPulls,
    currentResourcePulls,
    periodicIncomePulls,
    targetSuccessProbability: Number(targetSuccessProbability.toFixed(4)),
    p50Pulls,
    p80Pulls,
    p95Pulls,
    expectedPulls: Number(expectedPulls.toFixed(1)),
    cdfCurve,
    computeTimeMs: Number((performance.now() - startTime).toFixed(2))
  }
}
