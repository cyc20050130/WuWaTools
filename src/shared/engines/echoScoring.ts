import { RESONATOR_CATALOG, SUBSTAT_META, getCatalogRevision, getResonatorById, getWeaponByName, makeWeights } from '../data/wuwaCatalog'
import type {
  BuildScoreReport, DiagnosticWarning, EchoGrade, EchoItem, EchoItemScore, EchoSubstat,
  EchoWeightConfig, EmbryoTryOnDiff, ResonatorBuild, ResonatorMeta, SubstatEvaluation, SubstatKey, TopEchoRankingItem
} from '../types/domain'

const SUBSTAT_SCORE_UNIT = 12.2
const GRADUATION_BENCHMARK = 200
const SUBSTAT_KEYS: readonly SubstatKey[] = [
  'crit_rate', 'crit_dmg', 'atk_pct', 'atk_flat', 'hp_pct', 'hp_flat',
  'def_pct', 'def_flat', 'energy_regen', 'basic_dmg', 'heavy_dmg', 'skill_dmg', 'liberation_dmg'
]
const KEY_IDX: Record<string, number> = Object.fromEntries(SUBSTAT_KEYS.map((k, i) => [k, i]))
const MAX_TIERS = Float64Array.from(SUBSTAT_KEYS, (k) => SUBSTAT_META[k].tiers[SUBSTAT_META[k].tiers.length - 1])

const clampW = (w: number | undefined): number =>
  typeof w === 'number' && Number.isFinite(w) ? (w <= 0 ? 0 : w >= 1.5 ? 1.5 : w) : 0
const r1 = (v: number): number => { const x = Math.round(v * 10) / 10; return x === 0 ? 0 : x }
const r2 = (v: number): number => { const x = Math.round(v * 100) / 100; return x === 0 ? 0 : x }

function computeMaxTheoretical(weights: EchoWeightConfig): number {
  let m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0
  for (let i = 0; i < 13; i++) {
    const w = clampW(weights[SUBSTAT_KEYS[i]])
    if (w > m4) {
      if (w > m0) { m4 = m3; m3 = m2; m2 = m1; m1 = m0; m0 = w }
      else if (w > m1) { m4 = m3; m3 = m2; m2 = m1; m1 = w }
      else if (w > m2) { m4 = m3; m3 = m2; m2 = w }
      else if (w > m3) { m4 = m3; m3 = w }
      else m4 = w
    }
  }
  return r1((m0 + m1 + m2 + m3 + m4) * SUBSTAT_SCORE_UNIT)
}

const CATALOG_MAX = new WeakMap<EchoWeightConfig, number>()
let FIVE_STAR_RES: ResonatorMeta[] = []
let W_MATRIX = new Float64Array(0)
let RAW_RES = new Float64Array(0)
let syncedCatalogRev = -1

function syncCatalogCache(): void {
  const rev = getCatalogRevision()
  if (rev === syncedCatalogRev) return
  syncedCatalogRev = rev
  FIVE_STAR_RES = RESONATOR_CATALOG.filter((r) => r.rarity >= 5)
  W_MATRIX = new Float64Array(FIVE_STAR_RES.length * 13)
  RAW_RES = new Float64Array(FIVE_STAR_RES.length)
  for (const r of RESONATOR_CATALOG) CATALOG_MAX.set(r.defaultWeights, computeMaxTheoretical(r.defaultWeights))
  for (let r = 0; r < FIVE_STAR_RES.length; r++) {
    for (let k = 0; k < 13; k++) W_MATRIX[r * 13 + k] = clampW(FIVE_STAR_RES[r].defaultWeights[SUBSTAT_KEYS[k]])
  }
}

syncCatalogCache()

export function gradeSingleEcho(score: number): EchoGrade {
  return score >= 44 ? 'ACE' : score >= 38 ? 'SSS' : score >= 32 ? 'SS' : score >= 26 ? 'S' : score >= 20 ? 'A' : score >= 14 ? 'B' : 'C'
}

export function gradeBuildTotal(totalScore: number): { grade: EchoGrade; title: string } {
  if (totalScore >= 215) return { grade: 'ACE', title: 'ACE · 完美毕业' }
  if (totalScore >= 195) return { grade: 'SSS', title: 'SSS · 深度毕业' }
  if (totalScore >= 170) return { grade: 'SS', title: 'SS · 稳定毕业' }
  if (totalScore >= 145) return { grade: 'S', title: 'S · 实战成型' }
  if (totalScore >= 115) return { grade: 'A', title: 'A · 进阶过渡' }
  if (totalScore >= 80) return { grade: 'B', title: 'B · 初具雏形' }
  return { grade: 'C', title: 'C · 亟待强化' }
}

export function evaluateSubstat(sub: EchoSubstat, weights: EchoWeightConfig): SubstatEvaluation {
  const meta = SUBSTAT_META[sub.key]
  const val = Number.isFinite(sub.value) ? sub.value : 0
  if (!meta) {
    return { key: sub.key, label: String(sub.key), value: val, isPercent: false, tierIndex: 0, tierCount: 1, tierPercent: 0, tierLabel: '低档', weight: 0, score: 0 }
  }
  const tiers = meta.tiers
  const lastIdx = tiers.length - 1
  // Binary search on sorted tiers for nearest index (ties break to lower index)
  let lo = 0, hi = lastIdx
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (tiers[mid] < val) lo = mid + 1
    else hi = mid
  }
  const nearestIdx = lo > 0 && Math.abs(val - tiers[lo - 1]) <= Math.abs(val - tiers[lo]) ? lo - 1 : lo
  const tierPercent = lastIdx > 0 ? Math.round((nearestIdx / lastIdx) * 100) : 100
  const tierLabel: SubstatEvaluation['tierLabel'] =
    nearestIdx === lastIdx ? '满档' : tierPercent >= 65 ? '高档' : tierPercent >= 35 ? '中档' : '低档'
  const weight = clampW(weights[sub.key])
  const maxT = tiers[lastIdx]
  const rawR = maxT > 0 ? val / maxT : 0
  const rollRatio = rawR <= 0 ? 0 : rawR >= 1.05 ? 1.05 : rawR
  return {
    key: sub.key, label: meta.shortLabel, value: val, isPercent: meta.isPercent,
    tierIndex: nearestIdx, tierCount: tiers.length, tierPercent, tierLabel, weight,
    score: r2(rollRatio * weight * SUBSTAT_SCORE_UNIT)
  }
}

export function scoreEchoItem(echo: EchoItem, weights: EchoWeightConfig): EchoItemScore {
  syncCatalogCache()
  const subs = echo.substats
  const substatDetails = new Array<SubstatEvaluation>(subs.length)
  let rawSum = 0, effectiveSubstatCount = 0
  for (let i = 0; i < subs.length; i++) {
    const d = evaluateSubstat(subs[i], weights)
    substatDetails[i] = d
    rawSum += d.score
    if (d.weight >= 0.35) effectiveSubstatCount++
  }
  const score = r1(rawSum)
  const maxTheoretical = CATALOG_MAX.get(weights) ?? computeMaxTheoretical(weights)
  return {
    echoId: echo.id, score, maxTheoretical,
    percent: maxTheoretical > 0 ? r1((score / maxTheoretical) * 100) : 0,
    grade: gradeSingleEcho(score), substatDetails, effectiveSubstatCount
  }
}

export function inferNewResonatorWeights(params: {
  scalingStat: 'atk' | 'hp' | 'def'
  primaryDmgType: 'basic_dmg' | 'heavy_dmg' | 'skill_dmg' | 'liberation_dmg'
  role: 'main_dps' | 'sub_dps' | 'support'
  recommendedEr: number
}): EchoWeightConfig {
  const erWeight = params.recommendedEr >= 200 ? 1.25 : params.recommendedEr >= 140 ? 0.75 : params.recommendedEr >= 125 ? 0.55 : 0.45
  const isSup = params.role === 'support'
  const crit = isSup ? 0.3 : params.role === 'main_dps' ? 1.15 : 1.05
  const pct = isSup ? 0.95 : 0.8
  const flat = isSup ? 0.35 : 0.25
  const base: Partial<EchoWeightConfig> = {
    crit_rate: crit, crit_dmg: crit, energy_regen: erWeight,
    atk_pct: params.scalingStat === 'atk' ? pct : 0, atk_flat: params.scalingStat === 'atk' ? flat : 0,
    hp_pct: params.scalingStat === 'hp' ? pct : 0, hp_flat: params.scalingStat === 'hp' ? flat : 0,
    def_pct: params.scalingStat === 'def' ? pct : 0, def_flat: params.scalingStat === 'def' ? flat : 0
  }
  if (!isSup) base[params.primaryDmgType] = params.role === 'main_dps' ? 0.75 : 0.65
  return makeWeights(base)
}

function resolveEquipped(ids: (string | null)[], inventory: EchoItem[]): (EchoItem | null)[] {
  const n = ids.length
  const out = new Array<EchoItem | null>(n).fill(null)
  let rem = 0
  for (let s = 0; s < n; s++) if (ids[s]) rem++
  for (let i = 0; i < inventory.length && rem > 0; i++) {
    const item = inventory[i]
    for (let s = 0; s < n; s++) if (out[s] === null && ids[s] === item.id) { out[s] = item; rem-- }
  }
  return out
}

function buildReport(
  build: ResonatorBuild, meta: ResonatorMeta, weights: EchoWeightConfig,
  equipped: (EchoItem | null)[], slotScores: (EchoItemScore | null)[]
): BuildScoreReport {
  let scoreSum = 0, totalCost = 0
  const setCounts = new Map<string, number>()
  const wm = getWeaponByName(build.weaponName)
  let cr = meta.baseCritRate + (build.weaponCritRateBonus ?? (wm?.substatKey === 'crit_rate' ? wm.substatValue : 0)) + (build.setCritRateBonus ?? 0)
  let cd = meta.baseCritDmg + (build.weaponCritDmgBonus ?? (wm?.substatKey === 'crit_dmg' ? wm.substatValue : 0))
  let er = 100 + (build.weaponErBonus ?? (wm?.substatKey === 'energy_regen' ? wm.substatValue : 0))

  for (let i = 0; i < equipped.length; i++) {
    const e = equipped[i]
    if (!e) continue
    scoreSum += slotScores[i]?.score ?? 0
    totalCost += e.cost
    setCounts.set(e.sonataSet, (setCounts.get(e.sonataSet) ?? 0) + 1)
    if (e.mainStatKey === 'crit_rate') cr += e.mainStatValue
    else if (e.mainStatKey === 'crit_dmg') cd += e.mainStatValue
    else if (e.mainStatKey === 'energy_regen') er += e.mainStatValue
    for (let j = 0; j < e.substats.length; j++) {
      const s = e.substats[j]
      if (!Number.isFinite(s.value)) continue
      if (s.key === 'crit_rate') cr += s.value
      else if (s.key === 'crit_dmg') cd += s.value
      else if (s.key === 'energy_regen') er += s.value
    }
  }

  const totalScore = r1(scoreSum)
  const graduationPercent = r1((totalScore / GRADUATION_BENCHMARK) * 100)
  const { grade, title: gradeTitle } = gradeBuildTotal(totalScore)
  const totalCritRate = r1(cr), totalCritDmg = r1(cd), totalEnergyRegen = r1(er)

  const activeSets = Array.from(setCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, bonus: (count >= 5 ? '5pc' : count >= 2 ? '2pc' : 'none') as '5pc' | '2pc' | 'none' }))

  const diagnostics: DiagnosticWarning[] = []
  if (totalCritRate > 100) {
    diagnostics.push({ id: 'crit_overflow', severity: 'error', title: `暴击率溢出 +${(totalCritRate - 100).toFixed(1)}%`, detail: `当前有效暴击率 ${totalCritRate}% 已超过 100% 上限，建议将 4C 主词条或高暴击副词条替换为暴击伤害。` })
  } else if (clampW(weights.crit_rate) >= 0.8 && totalCritRate < 65) {
    diagnostics.push({ id: 'crit_low', severity: 'warning', title: `暴击率偏低 (${totalCritRate}%)`, detail: '主力输出建议有效暴击率达到 70% 以上以保证期望稳定。' })
  } else {
    diagnostics.push({ id: 'crit_ok', severity: 'ok', title: `双暴配比健康 (${totalCritRate}% / ${totalCritDmg}%)`, detail: '有效暴击率未溢出且处于舒适区间。' })
  }

  diagnostics.push(totalEnergyRegen < meta.recommendedEr
    ? { id: 'er_shortage', severity: 'warning', title: `共鸣效率缺口 ${r1(meta.recommendedEr - totalEnergyRegen)}%`, detail: `当前充能 ${totalEnergyRegen}%，低于 ${meta.name} 推荐循环阈值 ${meta.recommendedEr}%，建议补 1~2 条共鸣效率副词条。` }
    : { id: 'er_ok', severity: 'ok', title: `共鸣效率达标 (${totalEnergyRegen}% / ${meta.recommendedEr}%)`, detail: '满足常规轴大招循环需求。' })

  if (totalCost > 12) {
    diagnostics.push({ id: 'cost_exceeded', severity: 'error', title: `声骸 COST 超上限 (${totalCost} / 12)`, detail: '当前 5 槽位总 COST 超过数据坞上限 12，请调整为 4-3-3-1-1 或 4-4-1-1-1 组合。' })
  }
  if (!activeSets.some((s) => s.bonus === '5pc') && activeSets.filter((s) => s.bonus === '2pc').length < 2) {
    diagnostics.push({ id: 'set_incomplete', severity: 'warning', title: '合鸣套装未完整激活', detail: `建议凑齐 5 件套（推荐：${meta.recommendedSets.join(' / ')}）以获得完整增益。` })
  }

  return {
    resonatorId: build.resonatorId, totalScore, graduationBenchmark: GRADUATION_BENCHMARK,
    graduationPercent, grade, gradeTitle, totalCost, activeSets,
    totalCritRate, totalCritDmg, totalEnergyRegen, slotScores, diagnostics
  }
}

export function evaluateResonatorBuild(build: ResonatorBuild, inventory: EchoItem[], resonatorOverride?: ResonatorMeta): BuildScoreReport {
  const meta = resonatorOverride ?? getResonatorById(build.resonatorId) ?? RESONATOR_CATALOG[0]
  const weights = build.customWeights ?? meta.defaultWeights
  const equipped = resolveEquipped(build.equippedEchoIds, inventory)
  return buildReport(build, meta, weights, equipped, equipped.map((e) => (e ? scoreEchoItem(e, weights) : null)))
}

export function compareEmbryoTryOn(build: ResonatorBuild, inventory: EchoItem[], slotIndex: number, candidateEcho: EchoItem): EmbryoTryOnDiff {
  const meta = getResonatorById(build.resonatorId) ?? RESONATOR_CATALOG[0]
  const weights = build.customWeights ?? meta.defaultWeights
  const equipped = resolveEquipped(build.equippedEchoIds, inventory)
  const slotScores = equipped.map((e) => (e ? scoreEchoItem(e, weights) : null))
  const currentReport = buildReport(build, meta, weights, equipped, slotScores)

  const safeSlot = Number.isFinite(slotIndex) ? Math.max(0, Math.min(Math.max(4, equipped.length - 1), Math.floor(slotIndex))) : 0
  const nextEq = equipped.slice(), nextSc = slotScores.slice()
  while (nextEq.length <= safeSlot) { nextEq.push(null); nextSc.push(null) }
  nextEq[safeSlot] = candidateEcho
  nextSc[safeSlot] = scoreEchoItem(candidateEcho, weights)
  const candidateReport = buildReport(build, meta, weights, nextEq, nextSc)

  return {
    slotIndex: safeSlot, currentReport, candidateReport,
    deltaScore: r1(candidateReport.totalScore - currentReport.totalScore),
    deltaGraduationPercent: r1(candidateReport.graduationPercent - currentReport.graduationPercent),
    deltaCritRate: r1(candidateReport.totalCritRate - currentReport.totalCritRate),
    deltaCritDmg: r1(candidateReport.totalCritDmg - currentReport.totalCritDmg),
    deltaEnergyRegen: r1(candidateReport.totalEnergyRegen - currentReport.totalEnergyRegen),
    currentSlotScore: currentReport.slotScores[safeSlot]?.score ?? 0,
    candidateSlotScore: candidateReport.slotScores[safeSlot]?.score ?? 0
  }
}

const SUB_IDX = new Int8Array(16)
const SUB_VAL = new Float64Array(16)

export function rankAccountTopEchoes(
  inventory: EchoItem[],
  options?: { targetResonatorId?: string; customWeights?: EchoWeightConfig; limit?: number }
): TopEchoRankingItem[] {
  syncCatalogCache()
  const limit = Math.max(0, Math.floor(options?.limit ?? 20))
  if (limit === 0 || inventory.length === 0) return []

  const targetMeta = options?.targetResonatorId ? getResonatorById(options.targetResonatorId) : undefined
  const targetWeights = targetMeta ? (options?.customWeights ?? targetMeta.defaultWeights) : undefined
  const targetVec = targetWeights ? Float64Array.from(SUBSTAT_KEYS, (k) => clampW(targetWeights[k])) : null
  const num5 = FIVE_STAR_RES.length

  const topEchoIdx: number[] = [], topResIdx: number[] = [], topScores: number[] = []
  let minPos = 0, minScore = Infinity

  for (let ei = 0; ei < inventory.length; ei++) {
    const subs = inventory[ei].substats
    let m = 0
    for (let s = 0; s < subs.length && m < 16; s++) {
      const kIdx = KEY_IDX[subs[s].key]
      if (kIdx === undefined) continue
      const v = subs[s].value, maxT = MAX_TIERS[kIdx]
      const ratio = Number.isFinite(v) && maxT > 0 ? (v <= 0 ? 0 : v / maxT >= 1.05 ? 1.05 : v / maxT) : 0
      SUB_IDX[m] = kIdx
      SUB_VAL[m] = ratio * SUBSTAT_SCORE_UNIT
      m++
    }

    const eps = m * 0.005 + 0.051
    let bestScore = -1, bestRes = 0

    if (targetVec) {
      let raw = 0
      for (let s = 0; s < m; s++) raw += SUB_VAL[s] * targetVec[SUB_IDX[s]]
      if (topScores.length === limit && raw + eps < minScore) continue
      let sum = 0
      for (let s = 0; s < m; s++) sum += r2(SUB_VAL[s] * targetVec[SUB_IDX[s]])
      bestScore = r1(sum)
    } else {
      // Exact bound-and-prune: unrolled dot product rejects ~98% of non-top-K echoes with zero rounding ops
      let rawBest = -1
      if (m === 5) {
        const i0 = SUB_IDX[0], i1 = SUB_IDX[1], i2 = SUB_IDX[2], i3 = SUB_IDX[3], i4 = SUB_IDX[4]
        const v0 = SUB_VAL[0], v1 = SUB_VAL[1], v2 = SUB_VAL[2], v3 = SUB_VAL[3], v4 = SUB_VAL[4]
        for (let r = 0, off = 0; r < num5; r++, off += 13) {
          const s = v0 * W_MATRIX[off + i0] + v1 * W_MATRIX[off + i1] + v2 * W_MATRIX[off + i2] + v3 * W_MATRIX[off + i3] + v4 * W_MATRIX[off + i4]
          RAW_RES[r] = s
          if (s > rawBest) rawBest = s
        }
      } else {
        for (let r = 0, off = 0; r < num5; r++, off += 13) {
          let s = 0
          for (let k = 0; k < m; k++) s += SUB_VAL[k] * W_MATRIX[off + SUB_IDX[k]]
          RAW_RES[r] = s
          if (s > rawBest) rawBest = s
        }
      }
      if (topScores.length === limit && rawBest + eps < minScore) continue
      const cutoff = rawBest - 2 * eps
      for (let r = 0; r < num5; r++) {
        if (RAW_RES[r] < cutoff) continue
        const off = r * 13
        let sum = 0
        for (let k = 0; k < m; k++) sum += r2(SUB_VAL[k] * W_MATRIX[off + SUB_IDX[k]])
        const sc = r1(sum)
        if (sc > bestScore) { bestScore = sc; bestRes = r }
      }
    }

    if (topScores.length < limit) {
      const pos = topScores.length
      topEchoIdx.push(ei); topResIdx.push(bestRes); topScores.push(bestScore)
      if (bestScore < minScore) { minScore = bestScore; minPos = pos }
    } else if (bestScore > minScore) {
      topEchoIdx[minPos] = ei; topResIdx[minPos] = bestRes; topScores[minPos] = bestScore
      minScore = topScores[0]; minPos = 0
      for (let k = 1; k < limit; k++) if (topScores[k] < minScore) { minScore = topScores[k]; minPos = k }
    }
  }

  return topScores
    .map((_, i) => i)
    .sort((a, b) => topScores[b] - topScores[a] || topEchoIdx[a] - topEchoIdx[b])
    .map((idx) => {
      const echo = inventory[topEchoIdx[idx]]
      const meta = targetMeta ?? FIVE_STAR_RES[topResIdx[idx]]
      const evaluation = scoreEchoItem(echo, targetWeights ?? meta.defaultWeights)
      return { echo, bestResonatorId: meta.id, bestResonatorName: meta.name, score: evaluation.score, grade: evaluation.grade, evaluation }
    })
}

export function getSubstatTierOptions(key: SubstatKey): number[] {
  return SUBSTAT_META[key].tiers
}
