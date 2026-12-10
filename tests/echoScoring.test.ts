import { describe, expect, it } from 'vitest'
import { createDemoProfiles } from '../src/shared/data/demoProfiles'
import { getResonatorById } from '../src/shared/data/wuwaCatalog'
import {
  compareEmbryoTryOn,
  evaluateResonatorBuild,
  evaluateSubstat,
  inferNewResonatorWeights,
  rankAccountTopEchoes
} from '../src/shared/engines/echoScoring'
import type { EchoItem } from '../src/shared/types/domain'

describe('EchoScoringEngine', () => {
  it('breaks down discrete WuWa substat roll tiers accurately', () => {
    const cart = getResonatorById('cartethyia')!
    const maxCrit = evaluateSubstat({ key: 'crit_rate', value: 10.5 }, cart.defaultWeights)
    const minCrit = evaluateSubstat({ key: 'crit_rate', value: 6.3 }, cart.defaultWeights)

    expect(maxCrit.tierLabel).toBe('满档')
    expect(maxCrit.tierIndex).toBe(7)
    expect(maxCrit.tierPercent).toBe(100)

    expect(minCrit.tierLabel).toBe('低档')
    expect(minCrit.tierIndex).toBe(0)
    expect(maxCrit.score).toBeGreaterThan(minCrit.score)
  })

  it('evaluates full 5-slot demo build as ACE and detects crit overflow / ER shortage', () => {
    const [cn] = createDemoProfiles()
    const cartBuild = cn.builds.cartethyia
    const report = evaluateResonatorBuild(cartBuild, cn.echoInventory)

    expect(report.totalScore).toBeGreaterThan(215)
    expect(report.grade).toBe('ACE')
    expect(report.totalCost).toBe(12)
    expect(report.activeSets[0]?.bonus).toBe('5pc')

    // 触发暴击溢出 (>100%) 检测
    const overflowReport = evaluateResonatorBuild(
      { ...cartBuild, weaponCritRateBonus: 60 },
      cn.echoInventory
    )
    expect(overflowReport.diagnostics.some((d) => d.id === 'crit_overflow')).toBe(true)

    // 珂莱塔演示档案充能略低于 120%，应触发充能缺口诊断
    const carlReport = evaluateResonatorBuild(cn.builds.carlotta, cn.echoInventory)
    expect(carlReport.diagnostics.some((d) => d.id === 'er_shortage')).toBe(true)
  })

  it('computes embryo try-on diff, top-20 ranking, and smart weight inference', () => {
    const [cn] = createDemoProfiles()
    const candidate: EchoItem = cn.echoInventory.find((e) => e.id === 'echo_bag_1')!
    const diff = compareEmbryoTryOn(cn.builds.cartethyia, cn.echoInventory, 0, candidate)

    expect(diff.candidateSlotScore).toBeGreaterThan(diff.currentSlotScore)
    expect(diff.deltaScore).toBeGreaterThan(0)

    const top20 = rankAccountTopEchoes(cn.echoInventory, { limit: 20 })
    expect(top20.length).toBeGreaterThan(5)
    for (let i = 1; i < top20.length; i++) {
      expect(top20[i - 1].score).toBeGreaterThanOrEqual(top20[i].score)
    }

    const inferred = inferNewResonatorWeights({
      scalingStat: 'hp',
      primaryDmgType: 'basic_dmg',
      role: 'main_dps',
      recommendedEr: 130
    })
    expect(inferred.hp_pct).toBeGreaterThan(0.7)
    expect(inferred.atk_pct).toBe(0)
    expect(inferred.basic_dmg).toBeGreaterThan(0.6)
  })
})
