import { describe, expect, it } from 'vitest'
import { createDemoProfiles } from '../src/shared/data/demoProfiles'
import {
  analyzeGachaRecords,
  classifyPityTier,
  getTheoreticalFiveStarPmf,
  getWuWaFiveStarRateAtPull
} from '../src/shared/engines/gachaAnalytics'

describe('GachaAnalyticsEngine', () => {
  it('models 65-pull soft pity ramp and 80 hard pity accurately', () => {
    expect(getWuWaFiveStarRateAtPull(1)).toBeCloseTo(0.008, 6)
    expect(getWuWaFiveStarRateAtPull(65)).toBeCloseTo(0.008, 6)
    expect(getWuWaFiveStarRateAtPull(66)).toBeCloseTo(0.048, 6)
    expect(getWuWaFiveStarRateAtPull(70)).toBeCloseTo(0.208, 6)
    expect(getWuWaFiveStarRateAtPull(80)).toBe(1)

    const pmf = getTheoreticalFiveStarPmf(0)
    const sum = pmf.reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(1.0, 6)

    const mean = pmf.reduce((acc, p, idx) => acc + idx * p, 0)
    expect(mean).toBeGreaterThan(50)
    expect(mean).toBeLessThan(58)
  })

  it('classifies all 5 pity tiers accurately', () => {
    expect(classifyPityTier(20)).toBe('super_lucky')
    expect(classifyPityTier(35)).toBe('super_lucky')
    expect(classifyPityTier(45)).toBe('lucky')
    expect(classifyPityTier(60)).toBe('normal')
    expect(classifyPityTier(70)).toBe('pity')
    expect(classifyPityTier(78)).toBe('hard_pity')
  })

  it('analyzes CN demo profile with exact 1,280 pulls and 24 five-stars', () => {
    const [cn] = createDemoProfiles()
    const summary = analyzeGachaRecords(cn.records)

    expect(summary.totalPulls).toBe(1280)
    expect(summary.fiveStarTotal).toBe(24)
    expect(summary.banners['1'].fiveStarCount).toBe(15)
    expect(summary.banners['1'].currentPity).toBe(37)
    expect(summary.banners['2'].fiveStarCount).toBe(6)
    expect(summary.banners['2'].currentPity).toBe(22)
    expect(summary.win5050Rate).not.toBeNull()
    expect(summary.distributionCurve).toHaveLength(16)
  })
})
