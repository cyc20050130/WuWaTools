import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { EChartsOption } from 'echarts'
import { Download, RefreshCw, Sparkles } from 'lucide-react'
import {
  EChartCanvas,
  buildAreaGradient,
  buildGlassTooltip
} from '@renderer/components/charts/EChartCanvas'
import { GoldPullShowcase } from '@renderer/components/effects/GoldPullShowcase'
import { TacetMarkIcon, WaveplateIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { computeExactDPPlanner } from '@shared/engines/dpPlanner'
import { analyzeGachaRecords } from '@shared/engines/gachaAnalytics'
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

function getPityColor(pity: number): string {
  if (pity <= 35) return '#34d399'
  if (pity <= 65) return '#e8c77b'
  return '#fb7185'
}

function getPityBarVisual(pity: number): {
  barClass: string
  textClass: string
  glowStyle?: React.CSSProperties
  isSoftPity: boolean
} {
  if (pity >= 74) {
    return {
      barClass: 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500',
      textClass: 'text-rose-400',
      glowStyle: { boxShadow: '0 0 16px rgba(244, 63, 94, 0.65)' },
      isSoftPity: true
    }
  }
  if (pity >= 66) {
    return {
      barClass: 'bg-gradient-to-r from-[#e8c77b] via-amber-400 to-orange-500',
      textClass: 'text-amber-300',
      glowStyle: { boxShadow: '0 0 14px rgba(251, 146, 60, 0.55)' },
      isSoftPity: true
    }
  }
  if (pity >= 50) {
    return {
      barClass: 'bg-gradient-to-r from-[#5eead4] to-[#e8c77b]',
      textClass: 'text-[var(--solis-accent)]',
      isSoftPity: false
    }
  }
  return {
    barClass: 'bg-gradient-to-r from-[#5eead4]/85 to-[#e8c77b]/90',
    textClass: 'text-[var(--solis-accent)]',
    isSoftPity: false
  }
}

export function ConveneView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)

  const [selectedBanner, setSelectedBanner] = useState<BannerType>('1')
  const [bottomTab, setBottomTab] = useState<'planner' | 'theory'>('planner')

  const analytics = useMemo(
    () => analyzeGachaRecords(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  const currentBanner = analytics.banners[selectedBanner] ?? analytics.banners['1']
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
  const hairlineColor = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)'

  const fiveStarBarOption: EChartsOption = useMemo(() => {
    const items = currentBanner.fiveStars
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight, 'rgba(232,199,123,0.34)'),
        trigger: 'axis',
        axisPointer: {
          type: 'shadow',
          shadowStyle: {
            color: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)'
          }
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params]
          const m = (arr[0] as { data?: { meta?: (typeof items)[number] } })?.data?.meta
          if (!m) return ''
          const color = getPityColor(m.pity)
          const tag = m.isOffBanner ? ' · <span style="color:#fb7185">歪</span>' : ''
          return `<div style="font-weight:600">${m.record.name}${tag}</div><div style="margin-top:3px;font-variant-numeric:tabular-nums"><span style="color:${color};font-weight:700">${m.pity}</span> 抽 <span style="opacity:.6">· ${(m.record.time ?? '').slice(0, 10)}</span></div>`
        }
      },
      grid: { left: 34, right: 14, top: 34, bottom: 40 },
      xAxis: {
        type: 'category',
        data: items.map((i) => i.record.name),
        axisLabel: { color: textColor, fontSize: 11, rotate: items.length > 10 ? 26 : 0 },
        axisLine: { show: true, lineStyle: { color: hairlineColor, width: 1 } },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        max: 80,
        interval: 20,
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: hairlineColor, width: 1, type: 'dashed' } }
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 26,
          data: items.map((item) => {
            const c = getPityColor(item.pity)
            return {
              value: item.pity,
              itemStyle: {
                color: buildAreaGradient(c, `${c}88`),
                borderRadius: [6, 6, 0, 0]
              },
              meta: item
            }
          }),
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
            lineStyle: { color: 'rgba(251,146,60,0.65)', type: 'dashed', width: 1 },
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
  }, [currentBanner, isLight, textColor, hairlineColor])

  const distributionOption: EChartsOption = useMemo(() => {
    const curve = analytics.distributionCurve
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight, 'rgba(94,234,212,0.34)'),
        trigger: 'axis',
        axisPointer: {
          lineStyle: { color: 'rgba(94,234,212,0.35)', width: 1 }
        }
      },
      legend: { top: 0, right: 8, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 42, right: 16, top: 32, bottom: 28 },
      xAxis: {
        type: 'category',
        data: curve.map((c) => c.pullRangeLabel),
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { show: true, lineStyle: { color: hairlineColor, width: 1 } },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        max: (val: { max: number }) => Math.min(1, Math.ceil((val.max + 0.06) * 20) / 20),
        axisLabel: {
          color: textColor,
          fontSize: 10,
          formatter: (v: number) => `${Math.round(v * 100)}%`
        },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: hairlineColor, width: 1, type: 'dashed' } }
      },
      series: [
        {
          name: '实际分布',
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: {
            color: buildAreaGradient('rgba(232,199,123,0.88)', 'rgba(232,199,123,0.28)'),
            borderRadius: [5, 5, 0, 0]
          },
          data: curve.map((c) => Number(c.actualRate.toFixed(4)))
        },
        {
          name: '理论曲线',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#5eead4', width: 2 },
          areaStyle: {
            color: buildAreaGradient('rgba(94,234,212,0.24)', 'rgba(94,234,212,0.01)')
          },
          data: curve.map((c) => Number(c.theoreticalRate.toFixed(4)))
        }
      ]
    }
  }, [analytics.distributionCurve, isLight, textColor, hairlineColor])

  const cdfOption: EChartsOption = useMemo(() => {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight, 'rgba(232,199,123,0.34)'),
        trigger: 'axis',
        axisPointer: {
          lineStyle: { color: 'rgba(232,199,123,0.45)', width: 1 }
        },
        formatter: (params: unknown) => {
          const pt = (Array.isArray(params) ? params[0] : params) as { data?: [number, number] }
          if (!pt?.data) return ''
          return `<div style="font-variant-numeric:tabular-nums">${pt.data[0]} 抽 · 达成概率 <b style="color:#e8c77b">${(pt.data[1] * 100).toFixed(1)}%</b></div>`
        }
      },
      grid: { left: 42, right: 24, top: 26, bottom: 26 },
      xAxis: {
        type: 'value',
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { show: true, lineStyle: { color: hairlineColor, width: 1 } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: hairlineColor, width: 1, type: 'dashed' } }
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 1,
        axisLabel: {
          color: textColor,
          fontSize: 10,
          formatter: (v: number) => `${Math.round(v * 100)}%`
        },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: hairlineColor, width: 1, type: 'dashed' } }
      },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#e8c77b', width: 2.2 },
          areaStyle: {
            color: buildAreaGradient('rgba(232,199,123,0.34)', 'rgba(232,199,123,0.01)')
          },
          data: dpResult.cdfCurve.map((p) => [p.pulls, p.probability]),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#5eead4', width: 1.2, type: 'dashed' },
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
  }, [dpResult, isLight, textColor, hairlineColor])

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
  const pityVisual = getPityBarVisual(currentBanner.currentPity)
  const rawSuccess = Number.isFinite(dpResult.targetSuccessProbability)
    ? dpResult.targetSuccessProbability
    : 0
  const successPct = Math.max(0, Math.min(100, Math.round(rawSuccess * 100)))
  const successColor =
    successPct >= 80 ? '#34d399' : successPct >= 50 ? '#e8c77b' : '#fb7185'
  const echoCount = activeProfile?.echoInventory?.length ?? 0

  return (
    <div className="space-y-5 pb-10">
      {/* 库街区实时便笺状态条（已同步时立即在主页可见） */}
      {kuroWidget && (
        <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              <span className="font-semibold text-[var(--solis-text)]">
                {kuroWidget.roleName || '漂泊者'}
              </span>
              {kuroWidget.serverName && (
                <span className="text-[11px] text-[var(--solis-text-dim)]">
                  {kuroWidget.serverName}
                </span>
              )}
            </div>

            <div className="h-3.5 w-px bg-[var(--solis-border-subtle)]" />

            <div className="flex flex-wrap items-center gap-4 font-mono-num tabular-nums">
              <span className="flex items-center gap-1.5 text-[var(--solis-secondary)]">
                <WaveplateIcon className="h-3.5 w-3.5" />
                <span className="font-semibold">
                  {kuroWidget.waveplatesCurrent ?? 0}/{kuroWidget.waveplatesMax ?? 240}
                </span>
              </span>
              {kuroWidget.unionLevel > 0 && (
                <span className="text-[var(--solis-text-muted)]">
                  联觉 <b className="text-[var(--solis-text)]">Lv.{kuroWidget.unionLevel}</b>
                </span>
              )}
              {(kuroWidget.towerStarsMax ?? 0) > 0 && (
                <span className="text-[var(--solis-text-muted)]">
                  深塔{' '}
                  <b className="text-[var(--solis-accent)]">
                    {kuroWidget.towerStars ?? 0}/{kuroWidget.towerStarsMax}★
                  </b>
                </span>
              )}
              {(kuroWidget.dailyActivityMax ?? 0) > 0 && (
                <span className="hidden text-[var(--solis-text-muted)] sm:inline">
                  活跃{' '}
                  <b className="text-[var(--solis-text)]">
                    {kuroWidget.dailyActivity ?? 0}/{kuroWidget.dailyActivityMax}
                  </b>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {echoCount > 0 && (
              <button
                onClick={() => setActiveTab('echo')}
                className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[var(--solis-text-muted)] transition hover:border-[var(--solis-border)] hover:text-[var(--solis-accent)]"
              >
                <Sparkles className="h-3 w-3" />
                <span className="font-mono-num tabular-nums">{echoCount} 声骸</span>
              </button>
            )}
            <button
              onClick={() => setGameLinkModalOpen(true)}
              className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1 text-[11px] font-medium text-[var(--solis-accent)] transition hover:brightness-110"
            >
              <RefreshCw className="h-3 w-3" /> 刷新
            </button>
          </div>
        </div>
      )}

      {analytics.totalPulls === 0 ? (
        /* 0 抽时的极简画廊空态引导 */
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="solis-card flex flex-col items-center justify-center px-6 py-14 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]">
            <TacetMarkIcon className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold tracking-tight">暂无唤取记录</h2>
          <p className="mt-1 text-xs text-[var(--solis-text-dim)]">
            导入本地日志或抽卡链接，即刻生成保底分析与出金画廊
          </p>
          <button
            onClick={() => setImportModalOpen(true)}
            className="solis-btn mt-5 flex items-center gap-2 bg-[var(--solis-accent)] px-5 py-2 text-xs font-semibold text-black shadow-lg"
          >
            <Download className="h-3.5 w-3.5" /> 打开导入中心
          </button>
        </motion.div>
      ) : (
        <>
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
                className="solis-card p-5 transition hover:-translate-y-0.5"
              >
                <div className="text-xs text-[var(--solis-text-muted)]">{kpi.label}</div>
                <div
                  className="font-mono-num mt-2 text-3xl font-bold tracking-tight tabular-nums"
                  style={{ color: kpi.color }}
                >
                  {kpi.value}
                </div>
                <div className="mt-1.5 font-mono-num text-xs tabular-nums text-[var(--solis-text-dim)]">
                  {kpi.sub}
                </div>
              </motion.div>
            ))}
          </motion.div>

          {/* 核心主舞台：五星柱状图 + 出金时间轴胶囊 + 近期出金立绘墙 */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="solis-card flex flex-col justify-between p-5 xl:col-span-8">
              <div>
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

                  {/* 保底水位条（66+ 软保底流光预警 + 65 抽刻度线） */}
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="text-[var(--solis-text-muted)]">已垫</span>
                    <div className="relative h-2.5 w-32 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${pityVisual.barClass}`}
                        style={{
                          width: `${Math.min(100, (currentBanner.currentPity / 80) * 100)}%`,
                          ...pityVisual.glowStyle
                        }}
                      />
                      <span
                        title="65 抽软保底阈值"
                        className="pointer-events-none absolute inset-y-0 w-px bg-white/40"
                        style={{ left: '81.25%' }}
                      />
                    </div>
                    <span
                      className={`font-mono-num font-bold tabular-nums ${pityVisual.textClass}`}
                    >
                      {currentBanner.currentPity}/80
                    </span>
                    {pityVisual.isSoftPity && (
                      <span className="flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                        软保底
                      </span>
                    )}
                  </div>
                </div>

                {currentBanner.fiveStars.length > 0 ? (
                  <EChartCanvas option={fiveStarBarOption} height={245} />
                ) : (
                  <div className="flex h-[245px] items-center justify-center text-xs text-[var(--solis-text-dim)]">
                    当前卡池暂无五星记录
                  </div>
                )}
              </div>

              {/* 5★ 出金时间轴胶囊 */}
              {currentBanner.fiveStars.length > 0 && (
                <div className="mt-4 border-t border-[var(--solis-border-subtle)] pt-3.5">
                  <div className="flex flex-wrap gap-2">
                    {currentBanner.fiveStars.map((item, idx) => {
                      const vis = resolveResonatorVisual(
                        item.record.name,
                        resonatorArtMap,
                        skinEnabledMap
                      )
                      const pityColor = getPityColor(item.pity)
                      return (
                        <div
                          key={`${item.record.id}_${idx}`}
                          className="flex items-center gap-1.5 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] py-0.5 pl-1 pr-2.5 text-xs transition hover:border-white/20 hover:bg-white/[0.08]"
                        >
                          {vis.avatarSrc ? (
                            <img
                              src={vis.avatarSrc}
                              alt={item.record.name}
                              className="h-5 w-5 rounded-full object-cover object-top ring-1 ring-white/15"
                            />
                          ) : (
                            <span
                              className="h-2 w-2 rounded-full ml-1"
                              style={{ backgroundColor: pityColor }}
                            />
                          )}
                          <span className="max-w-[76px] truncate font-medium">
                            {item.record.name}
                          </span>
                          <span
                            className="font-mono-num font-bold tabular-nums"
                            style={{ color: pityColor }}
                          >
                            {item.pity}
                          </span>
                          {item.isOffBanner && (
                            <span className="rounded bg-rose-500/20 px-1 text-[10px] font-semibold text-rose-300">
                              歪
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="xl:col-span-4">
              <GoldPullShowcase items={currentBanner.fiveStars} />
            </div>
          </div>
        </>
      )}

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
            <div className="flex items-center gap-1.5">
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
                    className={`rounded-full px-3 py-1 font-mono-num text-xs tabular-nums transition ${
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
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 tabular-nums outline-none focus:border-[var(--solis-accent)]"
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
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 tabular-nums outline-none focus:border-[var(--solis-accent)]"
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
                    className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 tabular-nums outline-none focus:border-[var(--solis-accent)]"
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

              {/* 精确 DP 概率结果卡 */}
              <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3.5">
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div>
                    <div className="text-[11px] text-[var(--solis-text-dim)]">达成率</div>
                    <div
                      className="font-mono-num mt-1 text-xl font-bold tabular-nums"
                      style={{ color: successColor }}
                    >
                      {successPct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--solis-text-dim)]">预算</div>
                    <div className="font-mono-num mt-1 text-lg font-semibold tabular-nums">
                      {dpResult.totalBudgetPulls}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--solis-text-dim)]">P80</div>
                    <div className="font-mono-num mt-1 text-lg font-semibold tabular-nums text-[var(--solis-secondary)]">
                      {dpResult.p80Pulls}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--solis-text-dim)]">P95</div>
                    <div className="font-mono-num mt-1 text-lg font-semibold tabular-nums text-amber-300">
                      {dpResult.p95Pulls}
                    </div>
                  </div>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, successPct)}%`,
                      backgroundColor: successColor
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <EChartCanvas option={cdfOption} height={218} />
            </div>
          </div>
        ) : (
          <EChartCanvas option={distributionOption} height={240} />
        )}
      </div>
    </div>
  )
}
