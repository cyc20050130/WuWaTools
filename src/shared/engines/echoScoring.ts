import {
  RESONATOR_CATALOG,
  SUBSTAT_META,
  getResonatorById,
  getWeaponByName,
  makeWeights
} from '../data/wuwaCatalog'
import type {
  BuildScoreReport,
  DiagnosticWarning,
  EchoGrade,
  EchoItem,
  EchoItemScore,
  EchoSubstat,
  EchoWeightConfig,
  EmbryoTryOnDiff,
  ResonatorBuild,
  ResonatorMeta,
  SubstatEvaluation,
  SubstatKey,
  TopEchoRankingItem
} from '../types/domain'

const SUBSTAT_SCORE_UNIT = 12.2
const GRADUATION_BENCHMARK = 200

export function gradeSingleEcho(score: number): EchoGrade {
  if (score >= 44) return 'ACE'
  if (score >= 38) return 'SSS'
  if (score >= 32) return 'SS'
  if (score >= 26) return 'S'
  if (score >= 20) return 'A'
  if (score >= 14) return 'B'
  return 'C'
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

/**
 * 精准拆解单条声骸副词条的离散档位、百分位与权重得分
 */
export function evaluateSubstat(
  sub: EchoSubstat,
  weights: EchoWeightConfig
): SubstatEvaluation {
  const meta = SUBSTAT_META[sub.key]
  const tiers = meta.tiers
  const maxTier = tiers[tiers.length - 1]

  // 查找最接近的官方离散档位索引
  let nearestIdx = 0
  let minDiff = Math.abs(sub.value - tiers[0])
  for (let i = 1; i < tiers.length; i++) {
    const diff = Math.abs(sub.value - tiers[i])
    if (diff < minDiff) {
      minDiff = diff
      nearestIdx = i
    }
  }

  const tierPercent =
    tiers.length > 1 ? Math.round((nearestIdx / (tiers.length - 1)) * 100) : 100

  let tierLabel: SubstatEvaluation['tierLabel'] = '中档'
  if (nearestIdx === tiers.length - 1) tierLabel = '满档'
  else if (tierPercent >= 65) tierLabel = '高档'
  else if (tierPercent >= 35) tierLabel = '中档'
  else tierLabel = '低档'

  const weight = Math.max(0, Math.min(1.5, weights[sub.key] ?? 0))
  const rollRatio = maxTier > 0 ? Math.min(1.05, sub.value / maxTier) : 0
  const score = Number((rollRatio * weight * SUBSTAT_SCORE_UNIT).toFixed(2))

  return {
    key: sub.key,
    label: meta.shortLabel,
    value: sub.value,
    isPercent: meta.isPercent,
    tierIndex: nearestIdx,
    tierCount: tiers.length,
    tierPercent,
    tierLabel,
    weight,
    score
  }
}

/**
 * 评估单枚声骸在指定词条权重下的得分与评级
 */
export function scoreEchoItem(
  echo: EchoItem,
  weights: EchoWeightConfig
): EchoItemScore {
  const substatDetails = echo.substats.map((sub) => evaluateSubstat(sub, weights))
  const score = Number(
    substatDetails.reduce((sum, item) => sum + item.score, 0).toFixed(1)
  )
  const effectiveSubstatCount = substatDetails.filter((s) => s.weight >= 0.35).length

  // 取前 5 高权重计算该角色理论满配单枚上限
  const top5Weights = (Object.values(weights) as number[])
    .sort((a, b) => b - a)
    .slice(0, 5)
  const maxTheoretical = Number(
    (top5Weights.reduce((sum, w) => sum + w, 0) * SUBSTAT_SCORE_UNIT).toFixed(1)
  )
  const percent = maxTheoretical > 0 ? Number(((score / maxTheoretical) * 100).toFixed(1)) : 0

  return {
    echoId: echo.id,
    score,
    maxTheoretical,
    percent,
    grade: gradeSingleEcho(score),
    substatDetails,
    effectiveSubstatCount
  }
}

/**
 * 新角色面板智能权重推断（无内置模板时依据缩放属性 + 主伤害类型 + 充能定位自动生成）
 */
export function inferNewResonatorWeights(params: {
  scalingStat: 'atk' | 'hp' | 'def'
  primaryDmgType: 'basic_dmg' | 'heavy_dmg' | 'skill_dmg' | 'liberation_dmg'
  role: 'main_dps' | 'sub_dps' | 'support'
  recommendedEr: number
}): EchoWeightConfig {
  const erWeight =
    params.recommendedEr >= 200
      ? 1.25
      : params.recommendedEr >= 140
        ? 0.75
        : params.recommendedEr >= 125
          ? 0.55
          : 0.45

  const isSupport = params.role === 'support'
  const critWeight = isSupport ? 0.3 : params.role === 'main_dps' ? 1.15 : 1.05
  const scalingPctWeight = isSupport ? 0.95 : 0.8
  const scalingFlatWeight = isSupport ? 0.35 : 0.25

  const base: Partial<EchoWeightConfig> = {
    crit_rate: critWeight,
    crit_dmg: critWeight,
    atk_pct: params.scalingStat === 'atk' ? scalingPctWeight : 0,
    atk_flat: params.scalingStat === 'atk' ? scalingFlatWeight : 0,
    hp_pct: params.scalingStat === 'hp' ? scalingPctWeight : 0,
    hp_flat: params.scalingStat === 'hp' ? scalingFlatWeight : 0,
    def_pct: params.scalingStat === 'def' ? scalingPctWeight : 0,
    def_flat: params.scalingStat === 'def' ? scalingFlatWeight : 0,
    energy_regen: erWeight
  }

  if (!isSupport) {
    base[params.primaryDmgType] = params.role === 'main_dps' ? 0.75 : 0.65
  }

  return makeWeights(base)
}

/**
 * 评估完整 5 槽位共鸣者声骸配置（含暴击溢出、充能阈值、COST 与套装诊断）
 */
export function evaluateResonatorBuild(
  build: ResonatorBuild,
  inventory: EchoItem[],
  resonatorOverride?: ResonatorMeta
): BuildScoreReport {
  const meta = resonatorOverride ?? getResonatorById(build.resonatorId) ?? RESONATOR_CATALOG[0]
  const weights = build.customWeights ?? meta.defaultWeights
  const echoMap = new Map(inventory.map((e) => [e.id, e]))

  const equippedEchoes = build.equippedEchoIds.map((id) => (id ? echoMap.get(id) ?? null : null))
  const slotScores = equippedEchoes.map((echo) => (echo ? scoreEchoItem(echo, weights) : null))

  const totalScore = Number(
    slotScores.reduce((sum, s) => sum + (s?.score ?? 0), 0).toFixed(1)
  )
  const graduationPercent = Number(((totalScore / GRADUATION_BENCHMARK) * 100).toFixed(1))
  const { grade, title: gradeTitle } = gradeBuildTotal(totalScore)

  // 计算总 COST、合鸣套装激活情况以及总双暴/共鸣效率面板
  let totalCost = 0
  const setCounts = new Map<string, number>()

  const weaponMeta = getWeaponByName(build.weaponName)
  let totalCritRate =
    meta.baseCritRate +
    (build.weaponCritRateBonus ??
      (weaponMeta?.substatKey === 'crit_rate' ? weaponMeta.substatValue : 0)) +
    (build.setCritRateBonus ?? 0)
  let totalCritDmg =
    meta.baseCritDmg +
    (build.weaponCritDmgBonus ??
      (weaponMeta?.substatKey === 'crit_dmg' ? weaponMeta.substatValue : 0))
  let totalEnergyRegen =
    100 +
    (build.weaponErBonus ??
      (weaponMeta?.substatKey === 'energy_regen' ? weaponMeta.substatValue : 0))

  for (const echo of equippedEchoes) {
    if (!echo) continue
    totalCost += echo.cost
    setCounts.set(echo.sonataSet, (setCounts.get(echo.sonataSet) ?? 0) + 1)

    if (echo.mainStatKey === 'crit_rate') totalCritRate += echo.mainStatValue
    if (echo.mainStatKey === 'crit_dmg') totalCritDmg += echo.mainStatValue
    if (echo.mainStatKey === 'energy_regen') totalEnergyRegen += echo.mainStatValue

    for (const sub of echo.substats) {
      if (sub.key === 'crit_rate') totalCritRate += sub.value
      else if (sub.key === 'crit_dmg') totalCritDmg += sub.value
      else if (sub.key === 'energy_regen') totalEnergyRegen += sub.value
    }
  }

  totalCritRate = Number(totalCritRate.toFixed(1))
  totalCritDmg = Number(totalCritDmg.toFixed(1))
  totalEnergyRegen = Number(totalEnergyRegen.toFixed(1))

  const activeSets = Array.from(setCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      bonus: (count >= 5 ? '5pc' : count >= 2 ? '2pc' : 'none') as '5pc' | '2pc' | 'none'
    }))

  // 面板智能诊断
  const diagnostics: DiagnosticWarning[] = []

  if (totalCritRate > 100) {
    diagnostics.push({
      id: 'crit_overflow',
      severity: 'error',
      title: `暴击率溢出 +${(totalCritRate - 100).toFixed(1)}%`,
      detail: `当前有效暴击率 ${totalCritRate}% 已超过 100% 上限，建议将 4C 主词条或高暴击副词条替换为暴击伤害。`
    })
  } else if (weights.crit_rate >= 0.8 && totalCritRate < 65) {
    diagnostics.push({
      id: 'crit_low',
      severity: 'warning',
      title: `暴击率偏低 (${totalCritRate}%)`,
      detail: `主力输出建议有效暴击率达到 70% 以上以保证期望稳定。`
    })
  } else {
    diagnostics.push({
      id: 'crit_ok',
      severity: 'ok',
      title: `双暴配比健康 (${totalCritRate}% / ${totalCritDmg}%)`,
      detail: `有效暴击率未溢出且处于舒适区间。`
    })
  }

  if (totalEnergyRegen < meta.recommendedEr) {
    const gap = Number((meta.recommendedEr - totalEnergyRegen).toFixed(1))
    diagnostics.push({
      id: 'er_shortage',
      severity: 'warning',
      title: `共鸣效率缺口 ${gap}%`,
      detail: `当前充能 ${totalEnergyRegen}%，低于 ${meta.name} 推荐循环阈值 ${meta.recommendedEr}%，建议补 1~2 条共鸣效率副词条。`
    })
  } else {
    diagnostics.push({
      id: 'er_ok',
      severity: 'ok',
      title: `共鸣效率达标 (${totalEnergyRegen}% / ${meta.recommendedEr}%)`,
      detail: `满足常规轴大招循环需求。`
    })
  }

  if (totalCost > 12) {
    diagnostics.push({
      id: 'cost_exceeded',
      severity: 'error',
      title: `声骸 COST 超上限 (${totalCost} / 12)`,
      detail: `当前 5 槽位总 COST 超过数据坞上限 12，请调整为 4-3-3-1-1 或 4-4-1-1-1 组合。`
    })
  }

  const has5pc = activeSets.some((s) => s.bonus === '5pc')
  const twoPcCount = activeSets.filter((s) => s.bonus === '2pc').length
  if (!has5pc && twoPcCount < 2) {
    diagnostics.push({
      id: 'set_incomplete',
      severity: 'warning',
      title: '合鸣套装未完整激活',
      detail: `建议凑齐 5 件套（推荐：${meta.recommendedSets.join(' / ')}）以获得完整增益。`
    })
  }

  return {
    resonatorId: build.resonatorId,
    totalScore,
    graduationBenchmark: GRADUATION_BENCHMARK,
    graduationPercent,
    grade,
    gradeTitle,
    totalCost,
    activeSets,
    totalCritRate,
    totalCritDmg,
    totalEnergyRegen,
    slotScores,
    diagnostics
  }
}

/**
 * 声骸胚子试穿对比：模拟将候选声骸替换到目标槽位后的全方位 Diff
 */
export function compareEmbryoTryOn(
  build: ResonatorBuild,
  inventory: EchoItem[],
  slotIndex: number,
  candidateEcho: EchoItem
): EmbryoTryOnDiff {
  const currentReport = evaluateResonatorBuild(build, inventory)

  const augmentedInventory = inventory.some((e) => e.id === candidateEcho.id)
    ? inventory
    : [...inventory, candidateEcho]

  const nextEquipped = [...build.equippedEchoIds]
  nextEquipped[slotIndex] = candidateEcho.id

  const candidateBuild: ResonatorBuild = {
    ...build,
    equippedEchoIds: nextEquipped
  }
  const candidateReport = evaluateResonatorBuild(candidateBuild, augmentedInventory)

  return {
    slotIndex,
    currentReport,
    candidateReport,
    deltaScore: Number((candidateReport.totalScore - currentReport.totalScore).toFixed(1)),
    deltaGraduationPercent: Number(
      (candidateReport.graduationPercent - currentReport.graduationPercent).toFixed(1)
    ),
    deltaCritRate: Number((candidateReport.totalCritRate - currentReport.totalCritRate).toFixed(1)),
    deltaCritDmg: Number((candidateReport.totalCritDmg - currentReport.totalCritDmg).toFixed(1)),
    deltaEnergyRegen: Number(
      (candidateReport.totalEnergyRegen - currentReport.totalEnergyRegen).toFixed(1)
    ),
    currentSlotScore: currentReport.slotScores[slotIndex]?.score ?? 0,
    candidateSlotScore: candidateReport.slotScores[slotIndex]?.score ?? 0
  }
}

/**
 * 全号极品声骸榜（Top 20）
 * 支持按指定角色权重排名，或自动匹配该声骸在全图鉴角色中的最佳适配分
 */
export function rankAccountTopEchoes(
  inventory: EchoItem[],
  options?: {
    targetResonatorId?: string
    customWeights?: EchoWeightConfig
    limit?: number
  }
): TopEchoRankingItem[] {
  const limit = options?.limit ?? 20
  const targetMeta = options?.targetResonatorId
    ? getResonatorById(options.targetResonatorId)
    : undefined

  const ranked: TopEchoRankingItem[] = inventory.map((echo) => {
    if (targetMeta) {
      const evalRes = scoreEchoItem(
        echo,
        options?.customWeights ?? targetMeta.defaultWeights
      )
      return {
        echo,
        bestResonatorId: targetMeta.id,
        bestResonatorName: targetMeta.name,
        score: evalRes.score,
        grade: evalRes.grade,
        evaluation: evalRes
      }
    }

    // 遍历所有主流 5★ 角色找出最高适配评分
    let bestRes = RESONATOR_CATALOG[0]
    let bestEval = scoreEchoItem(echo, bestRes.defaultWeights)
    for (let i = 1; i < RESONATOR_CATALOG.length; i++) {
      const candidate = RESONATOR_CATALOG[i]
      if (candidate.rarity < 5) continue
      const ev = scoreEchoItem(echo, candidate.defaultWeights)
      if (ev.score > bestEval.score) {
        bestEval = ev
        bestRes = candidate
      }
    }

    return {
      echo,
      bestResonatorId: bestRes.id,
      bestResonatorName: bestRes.name,
      score: bestEval.score,
      grade: bestEval.grade,
      evaluation: bestEval
    }
  })

  return ranked.sort((a, b) => b.score - a.score).slice(0, limit)
}

export function getSubstatTierOptions(key: SubstatKey): number[] {
  return SUBSTAT_META[key].tiers
}
