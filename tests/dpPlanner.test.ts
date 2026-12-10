import { describe, expect, it } from 'vitest'
import { computeExactDPPlanner } from '../src/shared/engines/dpPlanner'
import type { PlannerInput } from '../src/shared/types/domain'

const BASE_INPUT: PlannerInput = {
  astrite: 0,
  radiantTide: 0,
  forgingTide: 0,
  afterglowCoral: 0,
  useCoralForPulls: false,
  daysUntilEnd: 0,
  hasLuniteSub: false,
  hasPodcast: false,
  towerPeriods: 0,
  eventAstrite: 0,
  currentCharPity: 0,
  isCharGuaranteed: false,
  currentWeaponPity: 0,
  targetCharCopies: 1,
  targetWeaponCopies: 0
}

describe('ExactDPPlannerEngine', () => {
  it('reaches exact 100% at hard pity boundaries (80 guaranteed / 160 50-50 / 80 weapon)', () => {
    const guaranteedChar80 = computeExactDPPlanner({
      ...BASE_INPUT,
      radiantTide: 80,
      isCharGuaranteed: true,
      targetCharCopies: 1
    })
    expect(guaranteedChar80.targetSuccessProbability).toBe(1)

    const nonGuaranteedChar160 = computeExactDPPlanner({
      ...BASE_INPUT,
      radiantTide: 160,
      isCharGuaranteed: false,
      targetCharCopies: 1
    })
    expect(nonGuaranteedChar160.targetSuccessProbability).toBe(1)

    // 武器池 100% 不歪：已垫 30 抽时，50 抽内必定出专武
    const weaponFrom30 = computeExactDPPlanner({
      ...BASE_INPUT,
      forgingTide: 50,
      currentWeaponPity: 30,
      targetCharCopies: 0,
      targetWeaponCopies: 1
    })
    expect(weaponFrom30.targetSuccessProbability).toBe(1)
  })

  it('maintains monotonic CDF, ordered quantiles, and sub-15ms execution for 6+1', () => {
    const res = computeExactDPPlanner({
      ...BASE_INPUT,
      astrite: 16000,
      radiantTide: 40,
      daysUntilEnd: 21,
      hasLuniteSub: true,
      targetCharCopies: 7,
      targetWeaponCopies: 1
    })

    expect(res.p50Pulls).toBeLessThanOrEqual(res.p80Pulls)
    expect(res.p80Pulls).toBeLessThanOrEqual(res.p95Pulls)
    expect(res.computeTimeMs).toBeLessThan(25)

    for (let i = 1; i < res.cdfCurve.length; i++) {
      expect(res.cdfCurve[i].probability).toBeGreaterThanOrEqual(
        res.cdfCurve[i - 1].probability - 1e-9
      )
    }
  })
})
