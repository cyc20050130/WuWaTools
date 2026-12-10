import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { EChartsOption } from 'echarts'
import { EChartCanvas } from '@renderer/components/charts/EChartCanvas'
import { GoldPullShowcase } from '@renderer/components/effects/GoldPullShowcase'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { computeExactDPPlanner } from '@shared/engines/dpPlanner'
import { PITY_TIER_META, analyzeGachaRecords } from '@shared/engines/gachaAnalytics'
import type { BannerType, PlannerInput } from '@shared/types/domain'

const MAIN_BANNERS: { id: BannerType; label: string }[] = [
  { id: '1', label: '角色限定' },
  { id: '2', label: '武器限定' },
  { id: '3', label: '常驻角色' },
  { id: '4', label: '常驻武器' }
]

const QUICK_TARGETS: { label: string; chars: number; weapons: number }[] = [
  { label: '0+0', chars: 1, weapons: 0 },
  { label: '0+1', chars: 1, weapons: 1 },
  { label: '1+1', chars: 2, weapons: 1 },
  { label: '2+1', chars: 3, weapons: 1 },
  { label: '6+1', chars: 7, weapons: 1 }
]

export function ConveneView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)

  const [selectedBanner, setSelectedBanner] = useState<BannerType>('1')
  const [bottomTab, setBottomTab] = useState<'planner' | 'theory'>('planner')

  const analytics = useMemo(
    () => analyzeGachaRecords(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  const currentBanner = analytics.banners[selectedBanner]
  const draft = activeProfile?.plannerDraft

  const [plannerState, setPlannerState] = useState<PlannerInput>(() => ({
    astrite: draft?.astrite ?? 12800,
    radiantTide: draft?.radiantTide ?? 15,
    forgingTide: draft?.forgingTide ?? 10,
    afterglowCoral: draft?.afterglowCoral ?? 160,
    useCoralForPulls: draft?.useCoralForPulls ?? true,
    daysUntilEnd: draft?.daysUntilEnd ?? 21,
    hasLuniteSub: draft?.hasLuniteSub ?? true,
    hasPodcast: draft?.hasPodcast ?? true,
    towerPeriods: draft?.towerPeriods ?? 2,
    eventAstrite: draft?.eventAstrite ?? 2000,
    currentCharPity: analytics.currentLimitedCharPity,
    isCharGuaranteed: analytics.nextLimitedCharGuaranteed,
    currentWeaponPity: analytics.currentLimitedWeaponPity,
    targetCharCopies: draft?.targetCharCopies ?? 1,
    targetWeaponCopies: draft?.targetWeaponCopies ?? 1
  }))

  // 切换 UID 档案时自动同步对应档案的攒抽规划草稿
  useEffect(() => {
    const nextDraft = activeProfile?.plannerDraft
    setPlannerState((prev) => ({
      ...prev,
      astrite: nextDraft?.astrite ?? 0,
      radiantTide: nextDraft?.radiantTide ?? 0,
      forgingTide: nextDraft?.forgingTide ?? 0,
      afterglowCoral: nextDraft?.afterglowCoral ?? 0,
      useCoralForPulls: nextDraft?.useCoralForPulls ?? true,
      daysUntilEnd: nextDraft?.daysUntilEnd ?? 21,
      hasLuniteSub: nextDraft?.hasLuniteSub ?? true,
      hasPodcast: nextDraft?.hasPodcast ?? false,
      towerPeriods: nextDraft?.towerPeriods ?? 2,
      eventAstrite: nextDraft?.eventAstrite ?? 1600,
      targetCharCopies: nextDraft?.targetCharCopies ?? 1,
      targetWeaponCopies: nextDraft?.targetWeaponCopies ?? 1
    }))
  }, [activeProfile?.uid])

  const effectivePlannerInput: PlannerInput = useMemo(
    () => ({
      ...plannerState,
      currentCharPity: analytics.currentLimitedCharPity,
      isCharGuaranteed: analytics.nextLimitedCharGuaranteed,
      currentWeaponPity: analytics.currentLimitedWeaponPity
    }),
    [plannerState, analytics]
  )

  const dpResult = useMemo(
    () => computeExactDPPlanner(effectivePlannerInput),
    [effectivePlannerInput]
  )

  const patchPlanner = (patch: Partial<PlannerInput>) => {
    setPlannerState((prev) => ({ ...prev, ...patch }))
    updatePlannerDraft(patch)
  }

  const isLight = appearance.themeId === 'daybreak-light'
  const textColor = isLight ? '#475569' : '#94a3b8'
  const splitLineColor = isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.06)'

  const fiveStarBarOption: EChartsOption = useMemo(() => {
    const items = currentBanner.fiveStars
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,19,30,0.9)',
        borderColor: 'rgba(232,199,123,0.3)',
        textStyle: { color: isLight ? '#0f172a' : '#f8fafc', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params]
          const m = (arr[0] as { data?: { meta?: (typeof items)[number] } })?.data?.meta
          if (!m) return ''
          return `<b>${m.record.name}</b> · ${m.pity} 抽<br/><span style="opacity:.7">${m.record.time.slice(0, 10)}</span>`
        }
      },
      grid: { left: 36, right: 16, top: 36, bottom: 42 },
      xAxis: {
        type: 'category',
        data: items.map((i) => i.record.name),
        axisLabel: { color: textColor, fontSize: 11, rotate: items.length > 10 ? 26 : 0 },
        axisLine: { show: false },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        max: 80,
        interval: 20,
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } }
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 28,
          data: items.map((item) => ({
            value: item.pity,
            itemStyle: { color: PITY_TIER_META[item.tier].color, borderRadius: [6, 6, 0, 0] },
            meta: item
          })),
          label: {
            show: true,
            position: 'top',
            color: isLight ? '#334155' : '#cbd5e1',
            fontSize: 10,
            fontWeight: 600
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: 'rgba(251,146,60,0.75)', type: 'dashed', width: 1.2 },
            label: {
              formatter: '65 软保底',
              color: '#fb923c',
              fontSize: 10,
              position: 'insideStartTop'
            },
            data: [{ yAxis: 65 }]
          }
        }
      ]
    }
  }, [currentBanner, isLight, textColor, splitLineColor])

  const distributionOption: EChartsOption = useMemo(() => {
    const curve = analytics.distributionCurve
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,19,30,0.9)',
        borderColor: 'rgba(94,234,212,0.3)',
        textStyle: { color: isLight ? '#0f172a' : '#f8fafc', fontSize: 12 }
      },
      legend: { top: 0, right: 8, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 42, right: 16, top: 32, bottom: 28 },
      xAxis: {
        type: 'category',
        data: curve.map((c) => c.pullRangeLabel),
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        max: (val: { max: number }) => Math.min(1, Math.ceil((val.max + 0.06) * 20) / 20),
        axisLabel: { color: textColor, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } }
      },
      series: [
        {
          name: '实际分布',
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: { color: 'rgba(232,199,123,0.78)', borderRadius: [5, 5, 0, 0] },
          data: curve.map((c) => Number(c.actualRate.toFixed(4)))
        },
        {
          name: '理论曲线',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#5eead4', width: 2.2 },
          areaStyle: { color: 'rgba(94,234,212,0.12)' },
          data: curve.map((c) => Number(c.theoreticalRate.toFixed(4)))
        }
      ]
    }
  }, [analytics.distributionCurve, isLight, textColor, splitLineColor])

  const cdfOption: EChartsOption = useMemo(() => {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,19,30,0.9)',
        borderColor: 'rgba(232,199,123,0.3)',
        textStyle: { color: isLight ? '#0f172a' : '#f8fafc', fontSize: 12 },
        formatter: (params: unknown) => {
          const pt = (Array.isArray(params) ? params[0] : params) as { data?: [number, number] }
          if (!pt?.data) return ''
          return `${pt.data[0]} 抽 · 达成概率 <b>${(pt.data[1] * 100).toFixed(1)}%</b>`
        }
      },
      grid: { left: 44, right: 28, top: 28, bottom: 28 },
      xAxis: {
        type: 'value',
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } }
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 1,
        axisLabel: { color: textColor, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } }
      },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#e8c77b', width: 2.5 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(232,199,123,0.32)' },
                { offset: 1, color: 'rgba(232,199,123,0.01)' }
              ]
            }
          },
          data: dpResult.cdfCurve.map((p) => [p.pulls, p.probability]),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#5eead4', width: 1.5, type: 'dashed' },
            label: {
              formatter: `预算 ${dpResult.totalBudgetPulls}`,
              color: '#5eead4',
              fontSize: 10,
              position: 'insideEndTop',
              align: 'right'
            },
            data: [{ xAxis: dpResult.totalBudgetPulls }]
          }
        }
      ]
    }
  }, [dpResult, isLight, textColor, splitLineColor])

  const kpis = [
    {
      label: '总唤取',
      value: analytics.totalPulls.toLocaleString(),
      sub: `角色 ${analytics.banners['1'].totalPulls} · 武器 ${analytics.banners['2'].totalPulls}`,
      color: 'var(--solis-text)'
    },
    {
      label: '五星出货',
      value: `${analytics.fiveStarTotal}`,
      sub: `角色 ${analytics.fiveStarCharCount} · 武器 ${analytics.fiveStarWeaponCount}`,
      color: 'var(--solis-accent)'
    },
    {
      label: '平均出金',
      value: analytics.avgFiveStarPity > 0 ? `${analytics.avgFiveStarPity}` : '--',
      sub: analytics.luckRating,
      color: 'var(--solis-secondary)'
    },
    {
      label: '不歪率',
      value: analytics.win5050Rate !== null ? `${(analytics.win5050Rate * 100).toFixed(1)}%` : '--',
      sub: `已垫 ${analytics.currentLimitedCharPity}/80 · ${analytics.nextLimitedCharGuaranteed ? '大保底' : '小保底'}`,
      color: 'var(--solis-text)'
    }
  ]

  const stagger = getStaggerContainer(appearance.motionQuality)
  const cardReveal = getCardRevealVariant(appearance.motionQuality)

  return (
    <div className="space-y-5 pb-10">
      {/* 4 个精简高通透磨砂 KPI 卡片 */}
      <motion.div
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        {kpis.map((kpi) => (
          <motion.div
            key={kpi.label}
            variants={cardReveal}
            className="solis-card p-5 hover:-translate-y-0.5"
          >
            <div className="text-xs text-[var(--solis-text-muted)]">{kpi.label}</div>
            <div
              className="font-mono-num mt-2 text-3xl font-bold tracking-tight"
              style={{ color: kpi.color }}
            >
              {kpi.value}
            </div>
            <div className="mt-1.5 text-xs text-[var(--solis-text-dim)]">{kpi.sub}</div>
          </motion.div>
        ))}
      </motion.div>

      {/* 核心主舞台：五星柱状图 + 近期出金立绘墙 */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="solis-card p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1">
              {MAIN_BANNERS.map((b) => (
                <button
                  key={b.id}
                  onClick={() => setSelectedBanner(b.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedBanner === b.id
                      ? 'bg-[var(--solis-accent)] text-black font-semibold'
                      : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[var(--solis-text-muted)]">已垫</span>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-white/10">
                <div
                  className="solis-pity-stripe h-full transition-all duration-300"
                  style={{ width: `${Math.min(100, (currentBanner.currentPity / 80) * 100)}%` }}
                />
              </div>
              <span className="font-mono-num font-bold text-[var(--solis-accent)]">
                {currentBanner.currentPity}/80
              </span>
            </div>
          </div>

          {currentBanner.fiveStars.length > 0 ? (
            <EChartCanvas option={fiveStarBarOption} height={270} />
          ) : (
            <div className="flex h-[270px] items-center justify-center text-xs text-[var(--solis-text-dim)]">
              暂无五星记录
            </div>
          )}
        </div>

        <div className="xl:col-span-4">
          <GoldPullShowcase items={currentBanner.fiveStars} />
        </div>
      </div>

      {/* 底部二合一磨砂玻璃分析区：攒抽规划 / 分布对比 */}
      <div className="solis-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 text-xs">
            <button
              onClick={() => setBottomTab('planner')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                bottomTab === 'planner'
                  ? 'bg-[var(--solis-accent)] text-black font-semibold'
                  : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
              }`}
            >
              攒抽推演
            </button>
            <button
              onClick={() => setBottomTab('theory')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                bottomTab === 'theory'
                  ? 'bg-[var(--solis-accent)] text-black font-semibold'
                  : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
              }`}
            >
              概率分布
            </button>
          </div>

          {bottomTab === 'planner' && (
            <div className="flex items-center gap-2">
              {QUICK_TARGETS.map((qt) => {
                const selected =
                  plannerState.targetCharCopies === qt.chars &&
                  plannerState.targetWeaponCopies === qt.weapons
                return (
                  <button
                    key={qt.label}
                    onClick={() =>
                      patchPlanner({ targetCharCopies: qt.chars, targetWeaponCopies: qt.weapons })
                    }
                    className={`rounded-full px-3 py-1 font-mono-num text-xs transition ${
                      selected
                        ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] font-bold text-[var(--solis-accent)]'
                        : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'
                    }`}
                  >
                    {qt.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {bottomTab === 'planner' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
              <div className="grid grid-cols-3 gap-3 text-xs">
                <label className="space-y-1.5">
                  <span className="text-[var(--solis-text-muted)]">星声</span>
                  <input
                    type="number"
                    min={0}
                    step={160}
                    value={plannerState.astrite}
                    onChange={(e) =>
                      patchPlanner({ astrite: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 outline-none focus:border-[var(--solis-accent)]"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--solis-text-muted)]">波纹</span>
                  <input
                    type="number"
                    min={0}
                    value={plannerState.radiantTide + plannerState.forgingTide}
                    onChange={(e) =>
                      patchPlanner({
                        radiantTide: Math.max(0, Number(e.target.value) || 0),
                        forgingTide: 0
                      })
                    }
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 outline-none focus:border-[var(--solis-accent)]"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--solis-text-muted)]">剩余天数</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={plannerState.daysUntilEnd}
                    onChange={(e) =>
                      patchPlanner({ daysUntilEnd: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 outline-none focus:border-[var(--solis-accent)]"
                  />
                </label>
              </div>

              <div className="flex items-center gap-4 text-xs text-[var(--solis-text-muted)]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plannerState.hasLuniteSub}
                    onChange={(e) => patchPlanner({ hasLuniteSub: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                  月卡
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plannerState.hasPodcast}
                    onChange={(e) => patchPlanner({ hasPodcast: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                  电台
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plannerState.useCoralForPulls}
                    onChange={(e) => patchPlanner({ useCoralForPulls: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                  珊瑚换抽
                </label>
              </div>

              <div className="grid grid-cols-4 gap-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3.5 text-center">
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">达成率</div>
                  <div className="font-mono-num mt-1 text-xl font-bold text-[var(--solis-accent)]">
                    {(dpResult.targetSuccessProbability * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">预算</div>
                  <div className="font-mono-num mt-1 text-lg font-semibold">
                    {dpResult.totalBudgetPulls}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">P80</div>
                  <div className="font-mono-num mt-1 text-lg font-semibold text-[var(--solis-secondary)]">
                    {dpResult.p80Pulls}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">P95</div>
                  <div className="font-mono-num mt-1 text-lg font-semibold text-orange-300">
                    {dpResult.p95Pulls}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <EChartCanvas option={cdfOption} height={210} />
            </div>
          </div>
        ) : (
          <EChartCanvas option={distributionOption} height={240} />
        )}
      </div>
    </div>
  )
}
