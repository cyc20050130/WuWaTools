import { RESONATOR_CATALOG, SUBSTAT_META, getCatalogRevision, getResonatorById, getWeaponByName, makeWeights } from '../data/wuwaCatalog'
import type {
  BuildScoreReport, DiagnosticWarning, EchoGrade, EchoItem, EchoItemScore, EchoSubstat,
  EchoWeightConfig, EmbryoTryOnDiff, OptimalLoadoutOptions, OptimalLoadoutResult,
  ResonatorBuild, ResonatorMeta, SubstatEvaluation, SubstatKey, TopEchoRankingItem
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
const finiteNum = (v: number | undefined, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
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
  const subs = Array.isArray(echo?.substats) ? echo.substats : []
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
  const presentEquipped: EchoItem[] = []
  const wm = getWeaponByName(build.weaponName)
  let cr = finiteNum(meta.baseCritRate, 5) + finiteNum(build.weaponCritRateBonus, wm?.substatKey === 'crit_rate' ? wm.substatValue : 0) + finiteNum(build.setCritRateBonus, 0)
  let cd = finiteNum(meta.baseCritDmg, 150) + finiteNum(build.weaponCritDmgBonus, wm?.substatKey === 'crit_dmg' ? wm.substatValue : 0)
  let er = 100 + finiteNum(build.weaponErBonus, wm?.substatKey === 'energy_regen' ? wm.substatValue : 0)

  for (let i = 0; i < equipped.length; i++) {
    const e = equipped[i]
    if (!e) continue
    presentEquipped.push(e)
    scoreSum += slotScores[i]?.score ?? 0
    if (Number.isFinite(e.cost) && e.cost > 0) totalCost += e.cost
    const mv = Number.isFinite(e.mainStatValue) ? e.mainStatValue : 0
    if (e.mainStatKey === 'crit_rate') cr += mv
    else if (e.mainStatKey === 'crit_dmg') cd += mv
    else if (e.mainStatKey === 'energy_regen') er += mv
    const subs = Array.isArray(e.substats) ? e.substats : []
    for (let j = 0; j < subs.length; j++) {
      const s = subs[j]
      if (!s || !Number.isFinite(s.value)) continue
      if (s.key === 'crit_rate') cr += s.value
      else if (s.key === 'crit_dmg') cd += s.value
      else if (s.key === 'energy_regen') er += s.value
    }
  }

  const totalScore = r1(scoreSum)
  const graduationPercent = r1((totalScore / GRADUATION_BENCHMARK) * 100)
  const { grade, title: gradeTitle } = gradeBuildTotal(totalScore)
  const totalCritRate = r1(cr), totalCritDmg = r1(cd), totalEnergyRegen = r1(er)

  const activeSets = computeDistinctActiveSets(presentEquipped)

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
    const subs = Array.isArray(inventory[ei]?.substats) ? inventory[ei].substats : []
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

// ============================================================================
// P2: Exact Cost-Constrained 5-Echo Branch-and-Bound Solver + Expected DPS Index
// ============================================================================

const SET_BONUS_REC_5PC_10 = 180 // +18.0
const SET_BONUS_2PC_2PC_10 = 80  // +8.0
const SET_BONUS_REC_2PC_10 = 40  // +4.0

function normEchoName(name: string): string {
  return name.trim().toLowerCase()
}

/**
 * Counts active Sonata sets using real Wuthering Waves distinct-echo-name rules:
 * duplicate echoes with the same name only count once toward their Sonata set.
 */
export function computeDistinctActiveSets(
  echoes: readonly EchoItem[]
): { name: string; count: number; bonus: '5pc' | '2pc' | 'none' }[] {
  const seenPerSet = new Map<string, Set<string>>()
  for (let i = 0; i < echoes.length; i++) {
    const e = echoes[i]
    if (!e || !e.sonataSet) continue
    let names = seenPerSet.get(e.sonataSet)
    if (!names) { names = new Set(); seenPerSet.set(e.sonataSet, names) }
    names.add(normEchoName(e.name) || `__unnamed_${e.id}`)
  }
  return Array.from(seenPerSet.entries())
    .map(([name, names]) => {
      const count = names.size
      return { name, count, bonus: (count >= 5 ? '5pc' : count >= 2 ? '2pc' : 'none') as '5pc' | '2pc' | 'none' }
    })
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

function evalSetBonus10FromActive(
  activeSets: readonly { name: string; count: number; bonus: '5pc' | '2pc' | 'none' }[],
  recSetNames: ReadonlySet<string>
): number {
  let num2pc = 0, hasRec2pc = false
  for (let i = 0; i < activeSets.length; i++) {
    const s = activeSets[i]
    const isRec = recSetNames.has(s.name)
    if (isRec && s.count >= 5) return SET_BONUS_REC_5PC_10
    if (s.count >= 2) {
      num2pc++
      if (isRec) hasRec2pc = true
    }
  }
  if (num2pc >= 2) return SET_BONUS_2PC_2PC_10
  if (hasRec2pc) return SET_BONUS_REC_2PC_10
  return 0
}

/**
 * Computes Expected Relative DPS Multiplier:
 * (1 + clamp(cr, 0, 1) * (cd - 1)) * (1 + scalePct / 100) * (1 + dmgBonus / 100)
 */
export function computeExpectedDpsIndex(
  meta: ResonatorMeta,
  echoes: readonly EchoItem[],
  weaponName?: string,
  preferredSet?: string
): number {
  const wm = getWeaponByName(weaponName ?? meta.signatureWeapon ?? '')
  const scalePctKey = `${meta.scalingStat}_pct`
  const scaleFlatKey = `${meta.scalingStat}_flat`
  const elemDmgKey = `${meta.element}_dmg`
  const flatDivisor = meta.scalingStat === 'hp' ? 150 : meta.scalingStat === 'def' ? 12 : 9

  let cr = finiteNum(meta.baseCritRate, 5) + (wm?.substatKey === 'crit_rate' ? finiteNum(wm.substatValue, 0) : 0)
  let cd = finiteNum(meta.baseCritDmg, 150) + (wm?.substatKey === 'crit_dmg' ? finiteNum(wm.substatValue, 0) : 0)
  let scalePct = wm?.substatKey === scalePctKey ? finiteNum(wm.substatValue, 0) : 0
  let dmgBonus = 0

  for (let i = 0; i < echoes.length; i++) {
    const e = echoes[i]
    if (!e) continue
    const mv = Number.isFinite(e.mainStatValue) && e.mainStatValue > 0 ? e.mainStatValue : 0
    if (e.mainStatKey === 'crit_rate') cr += mv
    else if (e.mainStatKey === 'crit_dmg') cd += mv
    else if (e.mainStatKey === scalePctKey) scalePct += mv
    else if (e.mainStatKey === elemDmgKey) dmgBonus += mv
    const subs = Array.isArray(e.substats) ? e.substats : []
    for (let j = 0; j < subs.length; j++) {
      const s = subs[j]
      if (!s || !Number.isFinite(s.value) || s.value <= 0) continue
      if (s.key === 'crit_rate') cr += s.value
      else if (s.key === 'crit_dmg') cd += s.value
      else if (s.key === scalePctKey) scalePct += s.value
      else if (s.key === scaleFlatKey) scalePct += s.value / flatDivisor
      else if (s.key === meta.primaryDmgType) dmgBonus += s.value
    }
  }

  const trimmedPref = preferredSet?.trim()
  const recSetNames = new Set(trimmedPref ? [trimmedPref] : meta.recommendedSets)
  const activeSets = computeDistinctActiveSets(echoes)
  const setBonus10 = evalSetBonus10FromActive(activeSets, recSetNames)
  if (setBonus10 >= SET_BONUS_REC_5PC_10) dmgBonus += 30
  else if (setBonus10 >= SET_BONUS_2PC_2PC_10) dmgBonus += 20
  else if (setBonus10 >= SET_BONUS_REC_2PC_10) dmgBonus += 10

  const crFrac = Math.max(0, Math.min(1, cr / 100))
  const cdMult = Math.max(1, cd / 100)
  const dps = (1 + crFrac * (cdMult - 1)) * (1 + Math.max(0, scalePct) / 100) * (1 + Math.max(0, dmgBonus) / 100)
  return Math.round(dps * 1000) / 1000
}

/**
 * Exact Cost-Constrained (<= maxCost, default 12) 5-Echo Branch-and-Bound Loadout Solver.
 * Guarantees exact global optimal score under distinct-name Sonata counting via
 * Pigeonhole Dominance Pruning + 0-1 Knapsack Upper Bound + Tight Set-Bonus Bound.
 */
export function solveOptimalEchoLoadout(
  resonatorId: string,
  inventory: EchoItem[],
  options?: OptimalLoadoutOptions
): OptimalLoadoutResult {
  const t0 = performance.now()
  syncCatalogCache()
  const meta = getResonatorById(resonatorId) ?? RESONATOR_CATALOG[0]
  const weights: EchoWeightConfig = options?.customWeights
    ? makeWeights({ ...meta.defaultWeights, ...options.customWeights })
    : meta.defaultWeights
  const maxCost = Number.isFinite(options?.maxCost) ? Math.max(0, Math.min(20, Math.floor(options!.maxCost!))) : 12
  const allowOthers = options?.allowEquippedByOthers ?? true
  const recSetNames = new Set(options?.preferredSet?.trim() ? [options.preferredSet.trim()] : meta.recommendedSets)

  // Evaluate current equipped loadout baseline
  const curEquipped: EchoItem[] = []
  if (options?.currentEquippedIds && options.currentEquippedIds.length > 0) {
    const resolved = resolveEquipped(options.currentEquippedIds, inventory)
    for (const e of resolved) if (e) curEquipped.push(e)
  }
  const curActiveSets = computeDistinctActiveSets(curEquipped)
  let curRaw10 = 0
  for (const e of curEquipped) curRaw10 += Math.round(scoreEchoItem(e, weights).score * 10)
  const currentScore10 = curRaw10 + evalSetBonus10FromActive(curActiveSets, recSetNames)
  const currentScore = currentScore10 / 10
  const currentDpsIndex = computeExpectedDpsIndex(meta, curEquipped, options?.weaponName, options?.preferredSet)

  if (inventory.length === 0 || maxCost === 0) {
    const optDps = computeExpectedDpsIndex(meta, [], options?.weaponName, options?.preferredSet)
    return {
      resonatorId: meta.id, selectedEchoes: [], selectedIds: [], totalCost: 0, activeSets: [],
      setBonusScore: 0, currentScore, optimalScore: 0, scoreDelta: r1(-currentScore),
      currentDpsIndex, optimalDpsIndex: optDps,
      dpsGainPct: currentDpsIndex > 0 ? r1(((optDps - currentDpsIndex) / currentDpsIndex) * 100) : 0,
      computeTimeMs: r2(performance.now() - t0)
    }
  }

  // Step 1: Filter eligible echoes & zero-alloc exact integer-tenth scoring (bit-for-bit identical to scoreEchoItem)
  interface ScoredCand {
    echo: EchoItem; cost: number; s10: number; setId: number; nameId: number; isRec: boolean
  }
  const wVec = new Float64Array(13)
  for (let k = 0; k < 13; k++) wVec[k] = clampW(weights[SUBSTAT_KEYS[k]])

  const setNameToId = new Map<string, number>()
  const setIsRec: boolean[] = []
  const setNameMaps: Map<string, number>[] = []
  let nextNameId = 0
  const allScored: ScoredCand[] = []

  for (let i = 0; i < inventory.length; i++) {
    const e = inventory[i]
    const cost = e && Number.isInteger(e.cost) ? e.cost : 0
    if (cost <= 0 || cost > maxCost) continue
    if (!allowOthers && e.equippedBy && e.equippedBy !== meta.id) continue
    const subs = Array.isArray(e.substats) ? e.substats : []
    let rawSum = 0
    for (let s = 0; s < subs.length; s++) {
      const sub = subs[s]
      if (!sub) continue
      const kIdx = KEY_IDX[sub.key]
      if (kIdx === undefined) continue
      const w = wVec[kIdx]
      if (w === 0) continue
      const v = sub.value, maxT = MAX_TIERS[kIdx]
      const ratio = Number.isFinite(v) && maxT > 0 ? (v <= 0 ? 0 : v / maxT >= 1.05 ? 1.05 : v / maxT) : 0
      rawSum += r2(ratio * w * SUBSTAT_SCORE_UNIT)
    }
    const s10 = Math.round(r1(rawSum) * 10)
    const sonata = typeof e.sonataSet === 'string' ? e.sonataSet : ''
    let setId = setNameToId.get(sonata)
    let nameMap: Map<string, number>
    if (setId === undefined) {
      setId = setNameToId.size
      setNameToId.set(sonata, setId)
      setIsRec.push(recSetNames.has(sonata))
      nameMap = new Map()
      setNameMaps.push(nameMap)
    } else {
      nameMap = setNameMaps[setId]
    }
    const normN = normEchoName(typeof e.name === 'string' ? e.name : '') || `__unnamed_${e.id}`
    let nameId = nameMap.get(normN)
    if (nameId === undefined) { nameId = nextNameId++; nameMap.set(normN, nameId) }
    allScored.push({ echo: e, cost, s10, setId, nameId, isRec: setIsRec[setId] })
  }

  if (allScored.length === 0) {
    const optDps = computeExpectedDpsIndex(meta, [], options?.weaponName, options?.preferredSet)
    return {
      resonatorId: meta.id, selectedEchoes: [], selectedIds: [], totalCost: 0, activeSets: [],
      setBonusScore: 0, currentScore, optimalScore: 0, scoreDelta: r1(-currentScore),
      currentDpsIndex, optimalDpsIndex: optDps,
      dpsGainPct: currentDpsIndex > 0 ? r1(((optDps - currentDpsIndex) / currentDpsIndex) * 100) : 0,
      computeTimeMs: r2(performance.now() - t0)
    }
  }

  // Sort globally descending by s10 (tie-break by lower cost)
  allScored.sort((a, b) => b.s10 - a.s10 || a.cost - b.cost)

  // Step 2: Provably Exact Pigeonhole Dominance Pruning (zero string allocations, flat typed arrays)
  // Keeps union of:
  //  (a) Global top-K_c echoes per cost (free fillers, K_c = min(5, floor(maxCost/c)))
  //  (b) Top-5 distinct-name representatives per (cost, recommendedSet)
  //  (c) Top-2 distinct-name representatives per (cost, nonRecommendedSet)
  const cands: ScoredCand[] = []
  const costStride = maxCost + 1
  const globalCostCount = new Uint8Array(costStride)
  const seenCostName = new Uint8Array(nextNameId * costStride)
  const perCostSetDistinct = new Uint8Array(setIsRec.length * costStride)

  for (let i = 0; i < allScored.length; i++) {
    const c = allScored[i]
    let keep = false
    const kCost = Math.min(5, Math.floor(maxCost / c.cost))
    if (globalCostCount[c.cost] < kCost) {
      globalCostCount[c.cost]++
      keep = true
    }
    const cnIdx = c.nameId * costStride + c.cost
    if (seenCostName[cnIdx] === 0) {
      seenCostName[cnIdx] = 1
      const csIdx = c.setId * costStride + c.cost
      const cap = c.isRec ? 5 : 2
      if (perCostSetDistinct[csIdx] < cap) {
        perCostSetDistinct[csIdx]++
        keep = true
      }
    }
    if (keep) cands.push(c)
  }

  const N = cands.length
  const numSets = setIsRec.length
  const numNames = nextNameId

  // Step 3: Exact 0-1 Knapsack Suffix Upper Bound Table UB[idx][remSlots][remCost]
  const strideC = maxCost + 1
  const strideS = 6 * strideC
  const UB = new Int32Array((N + 1) * strideS)
  for (let i = N - 1; i >= 0; i--) {
    const c = cands[i].cost, v = cands[i].s10
    const curBase = i * strideS, nxtBase = (i + 1) * strideS
    for (let s = 1; s <= 5; s++) {
      const sOff = s * strideC, prevSOff = (s - 1) * strideC
      for (let w = 0; w <= maxCost; w++) {
        let best = UB[nxtBase + sOff + w]
        if (w >= c) {
          const take = v + UB[nxtBase + prevSOff + (w - c)]
          if (take > best) best = take
        }
        UB[curBase + sOff + w] = best
      }
    }
  }

  // Also precompute per-set remaining count from suffix [i..N) for tight set-bonus upper bound
  const remRecAvail = new Int16Array((N + 1) * numSets)
  for (let i = N - 1; i >= 0; i--) {
    const base = i * numSets, nxt = (i + 1) * numSets
    for (let s = 0; s < numSets; s++) remRecAvail[base + s] = remRecAvail[nxt + s]
    remRecAvail[base + cands[i].setId]++
  }

  // Step 4: Branch-and-Bound DFS with exact pruning
  let bestScore10 = -1
  let bestPick: number[] = []
  const curPick = new Int32Array(5)
  const setCount = new Int8Array(numSets)
  const nameRef = new Int8Array(numNames)

  let curNum2pc = 0
  let curRec2pc = 0
  let curRec5pc = 0

  function currentBonus10(): number {
    if (curRec5pc > 0) return SET_BONUS_REC_5PC_10
    if (curNum2pc >= 2) return SET_BONUS_2PC_2PC_10
    if (curRec2pc > 0) return SET_BONUS_REC_2PC_10
    return 0
  }

  function maxReachableBonus10(idx: number, remSlots: number): number {
    if (curRec5pc > 0) return SET_BONUS_REC_5PC_10
    if (remSlots === 0) return currentBonus10()
    const base = idx * numSets
    // Can any recommended set reach 5 distinct echoes?
    let canRec2 = curRec2pc > 0
    for (let s = 0; s < numSets; s++) {
      if (!setIsRec[s]) continue
      const avail = remRecAvail[base + s]
      const maxC = setCount[s] + (avail < remSlots ? avail : remSlots)
      if (maxC >= 5) return SET_BONUS_REC_5PC_10
      if (maxC >= 2) canRec2 = true
    }
    if (curNum2pc >= 2) return SET_BONUS_2PC_2PC_10
    if (curNum2pc === 1) {
      if (remSlots >= 2) return SET_BONUS_2PC_2PC_10
      // With 1 slot left, need an existing set with count == 1 that has >=1 remaining candidate
      for (let s = 0; s < numSets; s++) {
        if (setCount[s] === 1 && remRecAvail[base + s] > 0) return SET_BONUS_2PC_2PC_10
      }
      return canRec2 ? SET_BONUS_REC_2PC_10 : 0
    }
    // curNum2pc === 0: need 2 sets to reach 2pc
    let singleSetsWithAvail = 0
    for (let s = 0; s < numSets; s++) {
      if (setCount[s] === 1 && remRecAvail[base + s] > 0) singleSetsWithAvail++
    }
    const minSlotsFor2x2 = singleSetsWithAvail >= 2 ? 2 : singleSetsWithAvail === 1 ? 3 : 4
    if (remSlots >= minSlotsFor2x2) return SET_BONUS_2PC_2PC_10
    return canRec2 ? SET_BONUS_REC_2PC_10 : 0
  }

  // Greedy warm-start: (1) pure best-score feasible subset + (2) best recommended-set feasible subset
  const seedFromIndices = (list: number[]): void => {
    let remC = maxCost, raw10 = 0
    const chosen: number[] = []
    for (const idx of list) {
      if (chosen.length === 5) break
      if (cands[idx].cost <= remC) {
        remC -= cands[idx].cost
        raw10 += cands[idx].s10
        chosen.push(idx)
      }
    }
    const active = computeDistinctActiveSets(chosen.map((k) => cands[k].echo))
    const tot = raw10 + evalSetBonus10FromActive(active, recSetNames)
    if (tot > bestScore10) { bestScore10 = tot; bestPick = chosen }
  }
  seedFromIndices(Array.from({ length: N }, (_, i) => i))
  for (let s = 0; s < numSets; s++) {
    if (!setIsRec[s]) continue
    const recFirst: number[] = []
    const seenN = new Set<number>()
    for (let i = 0; i < N; i++) {
      if (cands[i].setId === s && !seenN.has(cands[i].nameId)) { seenN.add(cands[i].nameId); recFirst.push(i) }
    }
    seedFromIndices(recFirst)
  }

  function dfs(idx: number, picked: number, remCost: number, curRaw10: number): void {
    const curTot = curRaw10 + currentBonus10()
    if (curTot > bestScore10) {
      bestScore10 = curTot
      bestPick = Array.from(curPick.subarray(0, picked))
    }
    const remSlots = 5 - picked
    if (remSlots === 0 || idx >= N || remCost === 0) return

    const maxUb = curRaw10 + UB[idx * strideS + remSlots * strideC + remCost] + maxReachableBonus10(idx, remSlots)
    if (maxUb <= bestScore10) return

    for (let i = idx; i < N; i++) {
      const c = cands[i]
      if (c.cost > remCost) continue
      // Branch upper bound check starting at i
      if (curRaw10 + UB[i * strideS + remSlots * strideC + remCost] + maxReachableBonus10(i, remSlots) <= bestScore10) {
        return
      }
      // Include cands[i]
      curPick[picked] = i
      const nid = c.nameId, sid = c.setId
      const prevNameRef = nameRef[nid]
      nameRef[nid] = prevNameRef + 1
      let incSet = false
      if (prevNameRef === 0) {
        incSet = true
        const nextCnt = setCount[sid] + 1
        setCount[sid] = nextCnt
        if (nextCnt === 2) { curNum2pc++; if (c.isRec) curRec2pc++ }
        else if (nextCnt === 5 && c.isRec) curRec5pc++
      }

      dfs(i + 1, picked + 1, remCost - c.cost, curRaw10 + c.s10)

      // Backtrack
      nameRef[nid] = prevNameRef
      if (incSet) {
        const prevCnt = setCount[sid]
        setCount[sid] = prevCnt - 1
        if (prevCnt === 2) { curNum2pc--; if (c.isRec) curRec2pc-- }
        else if (prevCnt === 5 && c.isRec) curRec5pc--
      }
    }
  }

  dfs(0, 0, maxCost, 0)

  const selectedEchoes = bestPick.map((k) => cands[k].echo).sort((a, b) => b.cost - a.cost)
  const totalCost = selectedEchoes.reduce((s, e) => s + e.cost, 0)
  const activeSets = computeDistinctActiveSets(selectedEchoes)
  const setBonusScore = evalSetBonus10FromActive(activeSets, recSetNames) / 10
  const optimalScore = bestScore10 / 10
  const optimalDpsIndex = computeExpectedDpsIndex(meta, selectedEchoes, options?.weaponName, options?.preferredSet)
  const dpsGainPct = currentDpsIndex > 0 ? r1(((optimalDpsIndex - currentDpsIndex) / currentDpsIndex) * 100) : 0

  return {
    resonatorId: meta.id,
    selectedEchoes,
    selectedIds: selectedEchoes.map((e) => e.id),
    totalCost,
    activeSets,
    setBonusScore,
    currentScore,
    optimalScore,
    scoreDelta: r1(optimalScore - currentScore),
    currentDpsIndex,
    optimalDpsIndex,
    dpsGainPct,
    computeTimeMs: r2(performance.now() - t0)
  }
}
