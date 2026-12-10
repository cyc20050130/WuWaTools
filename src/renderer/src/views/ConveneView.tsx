import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { EChartsOption } from 'echarts'
import { RefreshCw, Sparkles } from 'lucide-react'
import { EChartCanvas, buildAreaGradient, buildChartTheme, buildGlassTooltip } from '@renderer/components/charts/EChartCanvas'
import { GoldPullShowcase } from '@renderer/components/effects/GoldPullShowcase'
import { WaveplateIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { computeExactDPPlanner } from '@shared/engines/dpPlanner'
import { analyzeGachaRecords } from '@shared/engines/gachaAnalytics'
import type { BannerType, PlannerInput } from '@shared/types/domain'
import { EmptyImportCard, FiveStarChip, SegmentedPills, getPityColor } from './viewHelpers'

const MAIN_BANNERS: { id: BannerType; label: string }[] = [
  { id: '1', label: '角色限定' }, { id: '2', label: '武器限定' },
  { id: '3', label: '常驻角色' }, { id: '4', label: '常驻武器' }
]
const BOTTOM_TABS = [{ id: 'planner' as const, label: '攒抽推演' }, { id: 'theory' as const, label: '概率分布' }]
const QUICK_TARGETS = [
  { label: '0+0', chars: 1, weapons: 0 }, { label: '0+1', chars: 1, weapons: 1 },
  { label: '1+1', chars: 2, weapons: 1 }, { label: '2+1', chars: 3, weapons: 1 }, { label: '6+1', chars: 7, weapons: 1 }
]
const PLANNER_CHECKS = [
  { key: 'hasLuniteSub', label: '月卡' }, { key: 'hasPodcast', label: '电台' }, { key: 'useCoralForPulls', label: '珊瑚换抽' }
] as const

function getPityBar(pity: number) {
  if (pity >= 74) return { bar: 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500', text: 'text-rose-400', glow: '0 0 16px rgba(244,63,94,0.65)', soft: true }
  if (pity >= 66) return { bar: 'bg-gradient-to-r from-[#e8c77b] via-amber-400 to-orange-500', text: 'text-amber-300', glow: '0 0 14px rgba(251,146,60,0.55)', soft: true }
  return { bar: 'bg-gradient-to-r from-[#5eead4] to-[#e8c77b]', text: 'text-[var(--solis-accent)]', glow: undefined, soft: false }
}

const makePlannerDraft = (d?: Partial<PlannerInput>, init?: { charPity: number; guaranteed: boolean; wepPity: number }): PlannerInput => ({
  astrite: d?.astrite ?? (init ? 12800 : 0),
  radiantTide: d?.radiantTide ?? (init ? 15 : 0),
  forgingTide: d?.forgingTide ?? (init ? 10 : 0),
  afterglowCoral: d?.afterglowCoral ?? (init ? 160 : 0),
  useCoralForPulls: d?.useCoralForPulls ?? true,
  daysUntilEnd: d?.daysUntilEnd ?? 21,
  hasLuniteSub: d?.hasLuniteSub ?? true,
  hasPodcast: d?.hasPodcast ?? Boolean(init),
  towerPeriods: d?.towerPeriods ?? 2,
  eventAstrite: d?.eventAstrite ?? (init ? 2000 : 1600),
  currentCharPity: init?.charPity ?? 0,
  isCharGuaranteed: init?.guaranteed ?? false,
  currentWeaponPity: init?.wepPity ?? 0,
  targetCharCopies: d?.targetCharCopies ?? 1,
  targetWeaponCopies: d?.targetWeaponCopies ?? 1
})

export function ConveneView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)

  const [selectedBanner, setSelectedBanner] = useState<BannerType>('1')
  const [bottomTab, setBottomTab] = useState<'planner' | 'theory'>('planner')

  const analytics = useMemo(() => analyzeGachaRecords(activeProfile?.records ?? []), [activeProfile?.records])
  const currentBanner = analytics.banners[selectedBanner] ?? analytics.banners['1']

  const [plannerState, setPlannerState] = useState<PlannerInput>(() =>
    makePlannerDraft(activeProfile?.plannerDraft, {
      charPity: analytics.currentLimitedCharPity,
      guaranteed: analytics.nextLimitedCharGuaranteed,
      wepPity: analytics.currentLimitedWeaponPity
    })
  )

  useEffect(() => {
    setPlannerState((prev) => ({ ...prev, ...makePlannerDraft(activeProfile?.plannerDraft) }))
  }, [activeProfile?.uid])

  const dpResult = useMemo(
    () =>
      computeExactDPPlanner({
        ...plannerState,
        currentCharPity: analytics.currentLimitedCharPity,
        isCharGuaranteed: analytics.nextLimitedCharGuaranteed,
        currentWeaponPity: analytics.currentLimitedWeaponPity
      }),
    [plannerState, analytics]
  )

  const patchPlanner = (patch: Partial<PlannerInput>) => {
    setPlannerState((p) => ({ ...p, ...patch }))
    updatePlannerDraft(patch)
  }

  const isLight = themeId === 'daybreak-light'
  const chart = useMemo(() => buildChartTheme(isLight), [isLight])

  const fiveStarBarOption: EChartsOption = useMemo(() => {
    const items = currentBanner.fiveStars
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight),
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)' } },
        formatter: (params: unknown) => {
          const m = ((Array.isArray(params) ? params[0] : params) as { data?: { meta?: (typeof items)[number] } })?.data?.meta
          if (!m) return ''
          const tag = m.isOffBanner ? ' · <span style="color:#fb7185">歪</span>' : ''
          return `<div style="font-weight:600">${m.record.name}${tag}</div><div style="margin-top:3px;font-variant-numeric:tabular-nums"><span style="color:${getPityColor(m.pity)};font-weight:700">${m.pity}</span> 抽 <span style="opacity:.6">· ${(m.record.time ?? '').slice(0, 10)}</span></div>`
        }
      },
      grid: { left: 34, right: 14, top: 34, bottom: 40 },
      xAxis: { ...chart.xAxisBase, type: 'category', data: items.map((i) => i.record.name), axisLabel: { color: chart.text, fontSize: 11, rotate: items.length > 10 ? 26 : 0 } },
      yAxis: { ...chart.yAxisBase, type: 'value', max: 80, interval: 20 },
      series: [{
        type: 'bar',
        barMaxWidth: 26,
        data: items.map((item) => {
          const c = getPityColor(item.pity)
          return { value: item.pity, itemStyle: { color: buildAreaGradient(c, `${c}88`), borderRadius: [6, 6, 0, 0] }, meta: item }
        }),
        label: { show: true, position: 'top', color: isLight ? '#334155' : '#cbd5e1', fontSize: 10, fontWeight: 600 },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: 'rgba(251,146,60,0.65)', type: 'dashed', width: 1 }, label: { formatter: '65 软保底', color: '#fb923c', fontSize: 10, position: 'insideStartTop' }, data: [{ yAxis: 65 }] }
      }]
    }
  }, [currentBanner, isLight, chart])

  const distributionOption: EChartsOption = useMemo(() => {
    const curve = analytics.distributionCurve
    return {
      backgroundColor: 'transparent',
      tooltip: { ...buildGlassTooltip(isLight, 'rgba(94,234,212,0.34)'), trigger: 'axis' },
      legend: { top: 0, right: 8, textStyle: { color: chart.text, fontSize: 11 } },
      grid: { left: 42, right: 16, top: 32, bottom: 28 },
      xAxis: { ...chart.xAxisBase, type: 'category', data: curve.map((c) => c.pullRangeLabel) },
      yAxis: { ...chart.yAxisBase, type: 'value', max: (v: { max: number }) => Math.min(1, Math.ceil((v.max + 0.06) * 20) / 20), axisLabel: { color: chart.text, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` } },
      series: [
        { name: '实际分布', type: 'bar', barMaxWidth: 20, itemStyle: { color: buildAreaGradient('rgba(232,199,123,0.88)', 'rgba(232,199,123,0.28)'), borderRadius: [5, 5, 0, 0] }, data: curve.map((c) => Number(c.actualRate.toFixed(4))) },
        { name: '理论曲线', type: 'line', smooth: true, showSymbol: false, lineStyle: { color: '#5eead4', width: 2 }, areaStyle: { color: buildAreaGradient('rgba(94,234,212,0.24)', 'rgba(94,234,212,0.01)') }, data: curve.map((c) => Number(c.theoreticalRate.toFixed(4))) }
      ]
    }
  }, [analytics.distributionCurve, isLight, chart])

  const cdfOption: EChartsOption = useMemo(() => ({
    backgroundColor: 'transparent',
    tooltip: {
      ...buildGlassTooltip(isLight),
      trigger: 'axis',
      formatter: (params: unknown) => {
        const pt = (Array.isArray(params) ? params[0] : params) as { data?: [number, number] }
        return pt?.data ? `<div style="font-variant-numeric:tabular-nums">${pt.data[0]} 抽 · 达成概率 <b style="color:#e8c77b">${(pt.data[1] * 100).toFixed(1)}%</b></div>` : ''
      }
    },
    grid: { left: 42, right: 24, top: 26, bottom: 26 },
    xAxis: { ...chart.xAxisBase, type: 'value', splitLine: { lineStyle: { color: chart.line, type: 'dashed' } } },
    yAxis: { ...chart.yAxisBase, type: 'value', min: 0, max: 1, axisLabel: { color: chart.text, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` } },
    series: [{
      type: 'line', smooth: true, showSymbol: false, lineStyle: { color: '#e8c77b', width: 2.2 },
      areaStyle: { color: buildAreaGradient('rgba(232,199,123,0.34)', 'rgba(232,199,123,0.01)') },
      data: dpResult.cdfCurve.map((p) => [p.pulls, p.probability]),
      markLine: { silent: true, symbol: 'none', lineStyle: { color: '#5eead4', width: 1.2, type: 'dashed' }, label: { formatter: `预算 ${dpResult.totalBudgetPulls}`, color: '#5eead4', fontSize: 10, position: 'insideEndTop', align: 'right' }, data: [{ xAxis: dpResult.totalBudgetPulls }] }
    }]
  }), [dpResult, isLight, chart])

  const kpis = [
    { label: '总唤取', value: analytics.totalPulls.toLocaleString(), sub: `角色 ${analytics.banners['1'].totalPulls} · 武器 ${analytics.banners['2'].totalPulls}`, color: 'var(--solis-text)' },
    { label: '五星出货', value: `${analytics.fiveStarTotal}`, sub: `角色 ${analytics.fiveStarCharCount} · 武器 ${analytics.fiveStarWeaponCount}`, color: 'var(--solis-accent)' },
    { label: '平均出金', value: analytics.avgFiveStarPity > 0 ? `${analytics.avgFiveStarPity}` : '--', sub: analytics.luckRating, color: 'var(--solis-secondary)' },
    { label: '不歪率', value: analytics.win5050Rate !== null ? `${(analytics.win5050Rate * 100).toFixed(1)}%` : '--', sub: `已垫 ${analytics.currentLimitedCharPity}/80 · ${analytics.nextLimitedCharGuaranteed ? '大保底' : '小保底'}`, color: 'var(--solis-text)' }
  ]

  const pity = getPityBar(currentBanner.currentPity)
  const successPct = Math.max(0, Math.min(100, Math.round((Number.isFinite(dpResult.targetSuccessProbability) ? dpResult.targetSuccessProbability : 0) * 100)))
  const successColor = successPct >= 80 ? '#34d399' : successPct >= 50 ? '#e8c77b' : '#fb7185'
  const echoCount = activeProfile?.echoInventory?.length ?? 0

  return (
    <div className="space-y-5 pb-10">
      {kuroWidget && (
        <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              <span className="font-semibold text-[var(--solis-text)]">{kuroWidget.roleName || '漂泊者'}</span>
              {kuroWidget.serverName && <span className="text-[11px] text-[var(--solis-text-dim)]">{kuroWidget.serverName}</span>}
            </div>
            <div className="h-3.5 w-px bg-[var(--solis-border-subtle)]" />
            <div className="flex flex-wrap items-center gap-4 font-mono-num tabular-nums">
              <span className="flex items-center gap-1.5 text-[var(--solis-secondary)]">
                <WaveplateIcon className="h-3.5 w-3.5" />
                <span className="font-semibold">{kuroWidget.waveplatesCurrent ?? 0}/{kuroWidget.waveplatesMax ?? 240}</span>
              </span>
              {kuroWidget.unionLevel > 0 && <span className="text-[var(--solis-text-muted)]">联觉 <b className="text-[var(--solis-text)]">Lv.{kuroWidget.unionLevel}</b></span>}
              {(kuroWidget.towerStarsMax ?? 0) > 0 && <span className="text-[var(--solis-text-muted)]">深塔 <b className="text-[var(--solis-accent)]">{kuroWidget.towerStars ?? 0}/{kuroWidget.towerStarsMax}★</b></span>}
              {(kuroWidget.dailyActivityMax ?? 0) > 0 && <span className="hidden text-[var(--solis-text-muted)] sm:inline">活跃 <b className="text-[var(--solis-text)]">{kuroWidget.dailyActivity ?? 0}/{kuroWidget.dailyActivityMax}</b></span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {echoCount > 0 && (
              <button onClick={() => setActiveTab('echo')} className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[var(--solis-text-muted)] transition hover:border-[var(--solis-border)] hover:text-[var(--solis-accent)]">
                <Sparkles className="h-3 w-3" /><span className="font-mono-num tabular-nums">{echoCount} 声骸</span>
              </button>
            )}
            <button onClick={() => setGameLinkModalOpen(true)} className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1 text-[11px] font-medium text-[var(--solis-accent)] transition hover:brightness-110">
              <RefreshCw className="h-3 w-3" /> 刷新
            </button>
          </div>
        </div>
      )}

      {analytics.totalPulls === 0 ? (
        <EmptyImportCard hero title="暂无唤取记录" subtitle="导入本地日志或抽卡链接，即刻生成保底分析与出金画廊" onImport={() => setImportModalOpen(true)} />
      ) : (
        <>
          <motion.div variants={getStaggerContainer(motionQuality)} initial="hidden" animate="show" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {kpis.map((k) => (
              <motion.div key={k.label} variants={getCardRevealVariant(motionQuality)} className="solis-card p-5 transition hover:-translate-y-0.5">
                <div className="text-xs text-[var(--solis-text-muted)]">{k.label}</div>
                <div className="font-mono-num mt-2 text-3xl font-bold tracking-tight tabular-nums" style={{ color: k.color }}>{k.value}</div>
                <div className="mt-1.5 font-mono-num text-xs tabular-nums text-[var(--solis-text-dim)]">{k.sub}</div>
              </motion.div>
            ))}
          </motion.div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="solis-card flex flex-col justify-between p-5 xl:col-span-8">
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <SegmentedPills items={MAIN_BANNERS} value={selectedBanner} onChange={setSelectedBanner} />
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="text-[var(--solis-text-muted)]">已垫</span>
                    <div className="relative h-2.5 w-32 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full transition-all duration-500 ${pity.bar}`} style={{ width: `${Math.min(100, (currentBanner.currentPity / 80) * 100)}%`, boxShadow: pity.glow }} />
                      <span title="65 抽软保底阈值" className="pointer-events-none absolute inset-y-0 w-px bg-white/40" style={{ left: '81.25%' }} />
                    </div>
                    <span className={`font-mono-num font-bold tabular-nums ${pity.text}`}>{currentBanner.currentPity}/80</span>
                    {pity.soft && (
                      <span className="flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />软保底
                      </span>
                    )}
                  </div>
                </div>
                {currentBanner.fiveStars.length > 0 ? (
                  <EChartCanvas option={fiveStarBarOption} height={245} />
                ) : (
                  <div className="flex h-[245px] items-center justify-center text-xs text-[var(--solis-text-dim)]">当前卡池暂无五星记录</div>
                )}
              </div>

              {currentBanner.fiveStars.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--solis-border-subtle)] pt-3.5">
                  {currentBanner.fiveStars.map((item, i) => (
                    <FiveStarChip key={`${item.record.id}_${i}`} name={item.record.name} pity={item.pity} isOffBanner={item.isOffBanner} artMap={artMap} skinMap={skinMap} />
                  ))}
                </div>
              )}
            </div>

            <div className="xl:col-span-4"><GoldPullShowcase items={currentBanner.fiveStars} /></div>
          </div>
        </>
      )}

      <div className="solis-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SegmentedPills items={BOTTOM_TABS} value={bottomTab} onChange={setBottomTab} />
          {bottomTab === 'planner' && (
            <div className="flex items-center gap-1.5">
              {QUICK_TARGETS.map((qt) => {
                const active = plannerState.targetCharCopies === qt.chars && plannerState.targetWeaponCopies === qt.weapons
                return (
                  <button
                    key={qt.label}
                    onClick={() => patchPlanner({ targetCharCopies: qt.chars, targetWeaponCopies: qt.weapons })}
                    className={`rounded-full px-3 py-1 font-mono-num text-xs tabular-nums transition ${active ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] font-bold text-[var(--solis-accent)]' : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'}`}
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
                {[
                  { label: '星声', value: plannerState.astrite, step: 160, onChange: (v: number) => patchPlanner({ astrite: v }) },
                  { label: '波纹', value: plannerState.radiantTide + plannerState.forgingTide, step: 1, onChange: (v: number) => patchPlanner({ radiantTide: v, forgingTide: 0 }) },
                  { label: '剩余天数', value: plannerState.daysUntilEnd, step: 1, max: 120, onChange: (v: number) => patchPlanner({ daysUntilEnd: v }) }
                ].map((f) => (
                  <label key={f.label} className="space-y-1.5">
                    <span className="text-[var(--solis-text-muted)]">{f.label}</span>
                    <input
                      type="number" min={0} max={f.max} step={f.step} value={f.value}
                      onChange={(e) => f.onChange(Math.max(0, Number(e.target.value) || 0))}
                      className="font-mono-num w-full rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-2 tabular-nums outline-none focus:border-[var(--solis-accent)]"
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-4 text-xs text-[var(--solis-text-muted)]">
                {PLANNER_CHECKS.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={plannerState[c.key]} onChange={(e) => patchPlanner({ [c.key]: e.target.checked })} className="accent-[var(--solis-accent)]" />
                    {c.label}
                  </label>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3.5">
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: '达成率', value: `${successPct}%`, cls: 'text-xl font-bold', color: successColor },
                    { label: '预算', value: dpResult.totalBudgetPulls, cls: 'text-lg font-semibold' },
                    { label: 'P80', value: dpResult.p80Pulls, cls: 'text-lg font-semibold text-[var(--solis-secondary)]' },
                    { label: 'P95', value: dpResult.p95Pulls, cls: 'text-lg font-semibold text-amber-300' }
                  ].map((s) => (
                    <div key={s.label}>
                      <div className="text-[11px] text-[var(--solis-text-dim)]">{s.label}</div>
                      <div className={`font-mono-num mt-1 tabular-nums ${s.cls}`} style={s.color ? { color: s.color } : undefined}>{s.value}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full transition-all duration-500" style={{ width: `${successPct}%`, backgroundColor: successColor }} />
                </div>
              </div>
            </div>
            <div className="lg:col-span-7"><EChartCanvas option={cdfOption} height={218} /></div>
          </div>
        ) : (
          <EChartCanvas option={distributionOption} height={240} />
        )}
      </div>
    </div>
  )
}
