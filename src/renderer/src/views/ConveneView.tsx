import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { EChartsOption } from 'echarts'
import { RefreshCw, Sparkles } from 'lucide-react'
import {
  EChartCanvas,
  buildAreaGradient,
  buildChartTheme,
  buildGlassTooltip,
  useElementAccent
} from '@renderer/components/charts/EChartCanvas'
import { GoldPullShowcase } from '@renderer/components/effects/GoldPullShowcase'
import { CountUp } from '@renderer/components/wuwa/CountUp'
import { CinnabarSeal, CurrencyIcon, FrequencyGlyph, InkCloud } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { getResonatorByName } from '@shared/data/wuwaCatalog'
import { computeExactDPPlanner } from '@shared/engines/dpPlanner'
import { analyzeGachaRecords } from '@shared/engines/gachaAnalytics'
import type { BannerType, PlannerInput } from '@shared/types/domain'
import { EmptyImportCard, SegmentedPills, getPityColor } from './viewHelpers'

const MAIN_BANNERS: { id: BannerType; label: string }[] = [
  { id: '1', label: '角色限定' },
  { id: '2', label: '武器限定' },
  { id: '3', label: '常驻角色' },
  { id: '4', label: '常驻武器' }
]
const BOTTOM_TABS = [
  { id: 'planner' as const, label: '攒抽推演' },
  { id: 'theory' as const, label: '概率分布' }
]
const QUICK_TARGETS = [
  { label: '0+0', chars: 1, weapons: 0 },
  { label: '0+1', chars: 1, weapons: 1 },
  { label: '1+1', chars: 2, weapons: 1 },
  { label: '2+1', chars: 3, weapons: 1 },
  { label: '6+1', chars: 7, weapons: 1 }
]
const PLANNER_CHECKS = [
  { key: 'hasLuniteSub', label: '月卡' },
  { key: 'hasPodcast', label: '电台' },
  { key: 'useCoralForPulls', label: '珊瑚换抽' }
] as const

const WAVE_BARS = [10, 18, 13, 24, 30, 20, 34, 26, 38, 22, 32, 28, 36, 19, 25, 14]

const clampInt = (raw: string, max: number) => {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(max, Math.floor(n))
}

const makePlannerDraft = (
  d?: Partial<PlannerInput>,
  init?: { charPity: number; guaranteed: boolean; wepPity: number }
): PlannerInput => ({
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

function FrequencyPityGauge({
  pity,
  bannerLabel,
  guaranteed,
  accentHex,
  isLight
}: {
  pity: number
  bannerLabel: string
  guaranteed: boolean
  accentHex: string
  isLight: boolean
}) {
  const safePity = Number.isFinite(pity) ? Math.max(0, Math.round(pity)) : 0
  const clamped = Math.min(80, safePity)
  const ratio = clamped / 80
  const isSoft = safePity >= 66
  const isHard = safePity >= 74
  const resolvedAccent = isLight && accentHex.toLowerCase() === '#e8c77b' ? '#b47b1e' : accentHex
  const strokeColor = isHard ? (isLight ? '#b83227' : '#d95346') : isSoft ? (isLight ? '#c2410c' : '#e87d56') : resolvedAccent
  const trackStroke = isLight ? 'rgba(23,26,33,0.12)' : 'rgba(236,230,216,0.09)'
  const unlitTick = isLight ? 'rgba(23,26,33,0.18)' : 'rgba(236,230,216,0.16)'
  const dotRim = isLight ? '#faf8f3' : '#ece6d8'

  const r = 74
  const cx = 104
  const cy = 96
  const arcSpan = 220
  const startDeg = 160
  const polar = (deg: number, radius = r) => {
    const rad = (deg * Math.PI) / 180
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) }
  }
  const describeArc = (fromDeg: number, toDeg: number, radius = r) => {
    const s = polar(fromDeg, radius)
    const e = polar(toDeg, radius)
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0
    return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`
  }
  const activeEndDeg = startDeg + Math.max(2, arcSpan * ratio)
  const softMarkerDeg = startDeg + arcSpan * (65 / 80)
  const softInner = polar(softMarkerDeg, r - 9)
  const softOuter = polar(softMarkerDeg, r + 6)
  const headPos = polar(activeEndDeg, r)

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg viewBox="0 0 208 164" className="h-[168px] w-[212px] overflow-visible" aria-label={`当前垫抽 ${safePity} / 80`}>
        <defs>
          <linearGradient id="wwPityArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={isSoft ? (isLight ? '#b47b1e' : '#e8c77b') : isLight ? '#0f766e' : '#5eead4'} />
            <stop offset="65%" stopColor={isSoft ? (isLight ? '#c2410c' : '#e87d56') : resolvedAccent} />
            <stop offset="100%" stopColor={strokeColor} />
          </linearGradient>
        </defs>

        {Array.from({ length: 21 }).map((_, idx) => {
          const deg = startDeg + (arcSpan * idx) / 20
          const major = idx % 5 === 0
          const p1 = polar(deg, r + (major ? 10 : 7))
          const p2 = polar(deg, r + 13)
          const lit = clamped > 0 && idx / 20 <= ratio
          return (
            <line
              key={idx}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={lit ? strokeColor : unlitTick}
              strokeWidth={major ? 1.5 : 0.9}
              strokeLinecap="round"
            />
          )
        })}

        <path
          d={describeArc(startDeg, startDeg + arcSpan)}
          fill="none"
          stroke={trackStroke}
          strokeWidth="8"
          strokeLinecap="round"
        />

        {clamped > 0 && (
          <path
            d={describeArc(startDeg, activeEndDeg)}
            fill="none"
            stroke="url(#wwPityArcGrad)"
            strokeWidth="8"
            strokeLinecap="round"
            style={{
              filter: isSoft
                ? 'drop-shadow(0 0 10px rgba(200,70,58,0.62))'
                : `drop-shadow(0 0 8px ${resolvedAccent}55)`
            }}
          />
        )}

        <line
          x1={softInner.x}
          y1={softInner.y}
          x2={softOuter.x}
          y2={softOuter.y}
          stroke="#c8463a"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {clamped > 0 && (
          <circle cx={headPos.x} cy={headPos.y} r="4.5" fill={strokeColor} stroke={dotRim} strokeWidth="1.5" />
        )}

        <g transform="translate(56, 134)">
          {WAVE_BARS.map((h, i) => {
            const barRatio = (i + 1) / WAVE_BARS.length
            const lit = clamped > 0 && barRatio <= Math.max(0.06, ratio)
            const barSoft = barRatio >= 65 / 80
            const scaledH = Math.max(3, Math.round((h / 38) * (lit ? 18 : 7)))
            return (
              <rect
                key={i}
                x={i * 6}
                y={18 - scaledH}
                width="3"
                height={scaledH}
                rx="1.5"
                fill={lit ? (barSoft ? (isLight ? '#b83227' : '#d95346') : strokeColor) : unlitTick}
                opacity={lit ? 0.92 : 0.55}
              />
            )
          })}
        </g>
      </svg>

      <div className="pointer-events-none absolute top-[44px] flex flex-col items-center text-center">
        <span className="text-[10px] tracking-[0.14em] text-[var(--ww-paper-faint,#6d6a63)]">{bannerLabel}</span>
        <div className="mt-0.5 flex items-baseline gap-1">
          <CountUp value={safePity} className="ww-num text-4xl font-black leading-none text-[var(--ww-paper)]" />
          <span className="ww-num text-xs text-[var(--ww-paper-faint,#6d6a63)]">/80</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1">
          {isSoft && <CinnabarSeal>软保底</CinnabarSeal>}
          {guaranteed && <CinnabarSeal>大保底</CinnabarSeal>}
          {!isSoft && !guaranteed && (
            <span className="ww-num text-[10px] text-[var(--ww-paper-dim,#a9a397)]">
              距软保底 {Math.max(0, 66 - safePity)} 抽
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function DpProbabilityGauge({ pct, color, isLight }: { pct: number; color: string; isLight: boolean }) {
  const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0
  const r = 42
  const circ = Math.PI * r
  const offset = circ * (1 - clamped / 100)
  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg viewBox="0 0 108 64" className="h-[64px] w-[108px]">
        <path
          d="M 12 56 A 42 42 0 0 1 96 56"
          fill="none"
          stroke={isLight ? 'rgba(23,26,33,0.12)' : 'rgba(236,230,216,0.1)'}
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M 12 56 A 42 42 0 0 1 96 56"
          fill="none"
          stroke={color}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 480ms cubic-bezier(.22,1,.36,1)' }}
        />
      </svg>
      <div className="absolute bottom-0 text-center">
        <div className="text-[10px] text-[var(--ww-paper-faint,#6d6a63)]">达成率</div>
        <div className="ww-num text-xl font-black leading-tight" style={{ color }}>
          <CountUp value={clamped} />%
        </div>
      </div>
    </div>
  )
}

export function ConveneView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)

  const [selectedBanner, setSelectedBanner] = useState<BannerType>('1')
  const [bottomTab, setBottomTab] = useState<'planner' | 'theory'>('planner')

  const analytics = useMemo(() => analyzeGachaRecords(activeProfile?.records ?? []), [activeProfile?.records])
  const currentBanner = analytics.banners[selectedBanner] ?? analytics.banners['1']
  const currentBannerLabel = MAIN_BANNERS.find((b) => b.id === selectedBanner)?.label ?? '角色限定'

  const [plannerState, setPlannerState] = useState<PlannerInput>(() =>
    makePlannerDraft(activeProfile?.plannerDraft, {
      charPity: analytics.currentLimitedCharPity,
      guaranteed: analytics.nextLimitedCharGuaranteed,
      wepPity: analytics.currentLimitedWeaponPity
    })
  )

  useEffect(() => {
    setSelectedBanner('1')
    setPlannerState(
      makePlannerDraft(activeProfile?.plannerDraft, {
        charPity: analytics.currentLimitedCharPity,
        guaranteed: analytics.nextLimitedCharGuaranteed,
        wepPity: analytics.currentLimitedWeaponPity
      })
    )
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
  const { element: elementHex } = useElementAccent()
  const chart = useMemo(() => buildChartTheme(isLight, elementHex), [isLight, elementHex])

  const fiveStarBarOption: EChartsOption = useMemo(() => {
    const items = currentBanner.fiveStars
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight),
        trigger: 'axis',
        axisPointer: {
          type: 'shadow',
          shadowStyle: { color: isLight ? 'rgba(15,23,42,0.05)' : 'rgba(236,230,216,0.04)' }
        },
        formatter: (params: unknown) => {
          const m = ((Array.isArray(params) ? params[0] : params) as { data?: { meta?: (typeof items)[number] } })?.data
            ?.meta
          if (!m) return ''
          const tag = m.isOffBanner ? ` · <span style="color:${chart.cinnabar}">歪</span>` : ''
          return `<div style="font-weight:600">${m.record.name}${tag}</div><div style="margin-top:3px;font-variant-numeric:tabular-nums"><span style="color:${getPityColor(m.pity, isLight)};font-weight:700">${m.pity}</span> 抽 <span style="opacity:.65">· ${(m.record.time ?? '').slice(0, 10)}</span></div>`
        }
      },
      grid: { left: 34, right: 14, top: 32, bottom: 38 },
      xAxis: {
        ...chart.xAxisBase,
        type: 'category',
        data: items.map((i) => i.record.name),
        axisLabel: { color: chart.text, fontSize: 11, rotate: items.length > 10 ? 26 : 0 }
      },
      yAxis: { ...chart.yAxisBase, type: 'value', max: 80, interval: 20 },
      series: [
        {
          type: 'bar',
          barMaxWidth: 24,
          data: items.map((item) => {
            const c = getPityColor(item.pity, isLight)
            return {
              value: item.pity,
              itemStyle: { color: buildAreaGradient(c, `${c}72`), borderRadius: [4, 4, 0, 0] },
              meta: item
            }
          }),
          label: {
            show: true,
            position: 'top',
            color: chart.paper,
            fontSize: 10,
            fontWeight: 600,
            fontFamily: "'Cascadia Code', 'JetBrains Mono', monospace"
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: 'rgba(200,70,58,0.72)', type: 'dashed', width: 1 },
            label: {
              formatter: '65 软保底',
              color: isLight ? '#b83227' : '#e87d56',
              fontSize: 10,
              position: 'insideStartTop'
            },
            data: [{ yAxis: 65 }]
          }
        }
      ]
    }
  }, [currentBanner, isLight, chart])

  const distributionOption: EChartsOption = useMemo(() => {
    const curve = analytics.distributionCurve
    return {
      backgroundColor: 'transparent',
      tooltip: { ...buildGlassTooltip(isLight, isLight ? 'rgba(15,118,110,0.34)' : 'rgba(94,234,212,0.36)'), trigger: 'axis' },
      legend: { top: 0, right: 8, textStyle: { color: chart.text, fontSize: 11 } },
      grid: { left: 42, right: 16, top: 32, bottom: 28 },
      xAxis: { ...chart.xAxisBase, type: 'category', data: curve.map((c) => c.pullRangeLabel) },
      yAxis: {
        ...chart.yAxisBase,
        type: 'value',
        max: (v: { max: number }) => Math.min(1, Math.ceil((v.max + 0.06) * 20) / 20),
        axisLabel: { color: chart.text, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` }
      },
      series: [
        {
          name: '实际分布',
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: {
            color: buildAreaGradient(`${chart.accent}dd`, `${chart.accent}33`),
            borderRadius: [4, 4, 0, 0]
          },
          data: curve.map((c) => Number(c.actualRate.toFixed(4)))
        },
        {
          name: '理论曲线',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: chart.jade, width: 2 },
          areaStyle: {
            color: buildAreaGradient(
              isLight ? 'rgba(15,118,110,0.18)' : 'rgba(94,234,212,0.22)',
              'rgba(94,234,212,0.01)'
            )
          },
          data: curve.map((c) => Number(c.theoreticalRate.toFixed(4)))
        }
      ]
    }
  }, [analytics.distributionCurve, isLight, chart])

  const cdfOption: EChartsOption = useMemo(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        ...buildGlassTooltip(isLight),
        trigger: 'axis',
        formatter: (params: unknown) => {
          const pt = (Array.isArray(params) ? params[0] : params) as { data?: [number, number] }
          return pt?.data
            ? `<div style="font-variant-numeric:tabular-nums">${pt.data[0]} 抽 · 达成概率 <b style="color:${chart.accent}">${(pt.data[1] * 100).toFixed(1)}%</b></div>`
            : ''
        }
      },
      grid: { left: 42, right: 24, top: 26, bottom: 26 },
      xAxis: { ...chart.xAxisBase, type: 'value', splitLine: { lineStyle: { color: chart.line, type: [2, 4] } } },
      yAxis: {
        ...chart.yAxisBase,
        type: 'value',
        min: 0,
        max: 1,
        axisLabel: { color: chart.text, fontSize: 10, formatter: (v: number) => `${Math.round(v * 100)}%` }
      },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { color: chart.accent, width: 2.2 },
          areaStyle: { color: buildAreaGradient(`${chart.accent}48`, `${chart.accent}03`) },
          data: dpResult.cdfCurve.map((p) => [p.pulls, p.probability]),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: chart.jade, width: 1.2, type: 'dashed' },
            label: {
              formatter: `预算 ${dpResult.totalBudgetPulls}`,
              color: chart.jade,
              fontSize: 10,
              position: 'insideEndTop',
              align: 'right'
            },
            data: [{ xAxis: dpResult.totalBudgetPulls }]
          }
        }
      ]
    }),
    [dpResult, isLight, chart]
  )

  const successPct = Math.max(
    0,
    Math.min(100, Math.round((Number.isFinite(dpResult.targetSuccessProbability) ? dpResult.targetSuccessProbability : 0) * 100))
  )
  const successColor = isLight
    ? successPct >= 80
      ? '#0f766e'
      : successPct >= 50
        ? '#b47b1e'
        : '#b83227'
    : successPct >= 80
      ? '#5eead4'
      : successPct >= 50
        ? '#e8c77b'
        : '#d95346'
  const echoCount = activeProfile?.echoInventory?.length ?? 0

  return (
    <div className="space-y-5 pb-10 xl:pr-12">
      {kuroWidget && (
        <div className="ww-panel--flat flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[var(--ww-jade,#5eead4)] shadow-[0_0_8px_rgba(94,234,212,0.85)]" />
              <span className="ww-title font-semibold text-[var(--ww-paper,var(--solis-text))]">
                {kuroWidget.roleName || '漂泊者'}
              </span>
              {kuroWidget.serverName && (
                <span className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                  {kuroWidget.serverName}
                </span>
              )}
            </div>
            <div className="h-3.5 w-px bg-[var(--ww-panel-border)]" />
            <div className="ww-num flex flex-wrap items-center gap-4">
              <span className={`flex items-center gap-1.5 ${isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}`}>
                <CurrencyIcon kind="waveplate" size={16} />
                <span className="font-semibold">
                  <CountUp value={kuroWidget.waveplatesCurrent ?? 0} />/{kuroWidget.waveplatesMax ?? 240}
                </span>
              </span>
              {kuroWidget.unionLevel > 0 && (
                <span className="text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                  联觉 <b className="text-[var(--ww-paper,var(--solis-text))]">Lv.{kuroWidget.unionLevel}</b>
                </span>
              )}
              {(kuroWidget.towerStarsMax ?? 0) > 0 && (
                <span className="text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                  深塔{' '}
                  <b className={isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}>
                    {kuroWidget.towerStars ?? 0}/{kuroWidget.towerStarsMax}★
                  </b>
                </span>
              )}
              {(kuroWidget.dailyActivityMax ?? 0) > 0 && (
                <span className="hidden text-[var(--ww-paper-dim,var(--solis-text-muted))] sm:inline">
                  活跃{' '}
                  <b className="text-[var(--ww-paper,var(--solis-text))]">
                    {kuroWidget.dailyActivity ?? 0}/{kuroWidget.dailyActivityMax}
                  </b>
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {echoCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('echo')}
                className="ww-chip flex items-center gap-1 text-[11px] font-medium text-[var(--ww-paper-dim,var(--solis-text-muted))] transition hover:text-[var(--ww-element,var(--solis-accent))]"
              >
                <Sparkles className="h-3 w-3" />
                <span className="ww-num">{echoCount} 声骸</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGameLinkModalOpen(true)}
              className="ww-btn flex items-center gap-1 px-3 py-1 text-[11px] font-medium"
            >
              <RefreshCw className="h-3 w-3" /> 刷新
            </button>
          </div>
        </div>
      )}

      {analytics.totalPulls === 0 ? (
        <EmptyImportCard
          hero
          title="暂无唤取记录"
          subtitle="导入本地日志或抽卡链接，即刻生成保底频率仪与出金长卷"
          onImport={() => setImportModalOpen(true)}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="ww-panel ww-panel--hero ww-ticks relative overflow-hidden p-5 xl:col-span-8">
              <InkCloud className="pointer-events-none absolute -right-12 -top-8 h-40 w-64 opacity-20" />
              <div className="relative mb-3 flex flex-wrap items-center justify-between gap-3">
                <SegmentedPills items={MAIN_BANNERS} value={selectedBanner} onChange={setSelectedBanner} />
                <FrequencyGlyph className="h-4 w-20 text-[var(--ww-element,var(--solis-accent))] opacity-70" />
              </div>

              <div className="relative grid grid-cols-1 items-center gap-4 md:grid-cols-12">
                <div className="flex justify-center md:col-span-5">
                  <FrequencyPityGauge
                    pity={currentBanner.currentPity}
                    bannerLabel={currentBannerLabel}
                    guaranteed={selectedBanner === '1' && analytics.nextLimitedCharGuaranteed}
                    accentHex={elementHex}
                    isLight={isLight}
                  />
                </div>

                <motion.div
                  variants={getStaggerContainer(motionQuality)}
                  initial="hidden"
                  animate="show"
                  className="grid grid-cols-2 gap-3 md:col-span-7"
                >
                  <motion.div variants={getCardRevealVariant(motionQuality)} className="ww-panel--flat p-3.5">
                    <div className="text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">总唤取</div>
                    <CountUp
                      value={analytics.totalPulls}
                      className="ww-num mt-1 block text-2xl font-bold text-[var(--ww-paper,var(--solis-text))]"
                    />
                    <div className="ww-num mt-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                      角色 {analytics.banners['1'].totalPulls} · 武器 {analytics.banners['2'].totalPulls}
                    </div>
                  </motion.div>

                  <motion.div variants={getCardRevealVariant(motionQuality)} className="ww-panel--flat ww-rarity-5 p-3.5">
                    <div className="text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">五星出货</div>
                    <CountUp
                      value={analytics.fiveStarTotal}
                      className={`ww-num mt-1 block text-2xl font-bold ${
                        isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'
                      }`}
                    />
                    <div className="ww-num mt-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                      角色 {analytics.fiveStarCharCount} · 武器 {analytics.fiveStarWeaponCount}
                    </div>
                  </motion.div>

                  <motion.div variants={getCardRevealVariant(motionQuality)} className="ww-panel--flat p-3.5">
                    <div className="text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">平均出金</div>
                    <div className={`ww-num mt-1 text-2xl font-bold ${isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}`}>
                      {analytics.avgFiveStarPity > 0 ? (
                        <CountUp value={analytics.avgFiveStarPity} decimals={1} />
                      ) : (
                        '--'
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                      {analytics.luckRating}
                    </div>
                  </motion.div>

                  <motion.div variants={getCardRevealVariant(motionQuality)} className="ww-panel--flat p-3.5">
                    <div className="text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">不歪率</div>
                    <div className="ww-num mt-1 text-2xl font-bold text-[var(--ww-paper,var(--solis-text))]">
                      {analytics.win5050Rate !== null ? (
                        <>
                          <CountUp value={analytics.win5050Rate * 100} decimals={1} />%
                        </>
                      ) : (
                        '--'
                      )}
                    </div>
                    <div className="ww-num mt-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                      限定已垫 {analytics.currentLimitedCharPity}/80
                    </div>
                  </motion.div>
                </motion.div>
              </div>
            </div>

            <div className="xl:col-span-4">
              <GoldPullShowcase items={currentBanner.fiveStars} />
            </div>
          </div>

          <div className="ww-panel--flat p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="ww-title text-sm font-semibold text-[var(--ww-paper,var(--solis-text))]">
                  出金长卷 · {currentBannerLabel}
                </span>
                <span className="ww-num text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                  {currentBanner.fiveStars.length} 金
                </span>
              </div>
              {currentBanner.avgFiveStarPity > 0 && (
                <span
                  className="ww-chip ww-num text-[11px]"
                  style={{ color: getPityColor(currentBanner.avgFiveStarPity, isLight) }}
                >
                  池均 {currentBanner.avgFiveStarPity} 抽
                </span>
              )}
            </div>

            {currentBanner.fiveStars.length > 0 ? (
              <>
                <EChartCanvas option={fiveStarBarOption} height={220} />

                <div className="ww-brush-divider my-4" />

                <div className="relative overflow-x-auto pb-2">
                  <div className="relative flex min-w-max items-stretch gap-3 px-1">
                    <div className="pointer-events-none absolute inset-x-4 top-[26px] h-px bg-gradient-to-r from-transparent via-[rgba(232,199,123,0.38)] to-transparent" />
                    {currentBanner.fiveStars.map((item, i) => {
                      const vis = resolveResonatorVisual(item.record.name, artMap, skinMap)
                      const matched = getResonatorByName(item.record.name)
                      const color = getPityColor(item.pity, isLight)
                      return (
                        <button
                          key={`${item.record.id}_${i}`}
                          type="button"
                          onClick={matched ? () => setFocusResonatorId(matched.id) : undefined}
                          className={`group relative flex w-[112px] shrink-0 flex-col items-center rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-3 text-center transition hover:-translate-y-0.5 hover:border-[rgba(232,199,123,0.52)] ${
                            matched ? 'cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <div className="relative">
                            {vis.avatarSrc ? (
                              <img
                                src={vis.avatarSrc}
                                alt={item.record.name}
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none'
                                }}
                                className="h-10 w-10 rounded-full object-cover object-top ring-1 ring-[rgba(232,199,123,0.45)] transition group-hover:scale-105"
                              />
                            ) : (
                              <div
                                className="flex h-10 w-10 items-center justify-center rounded-full border border-[rgba(232,199,123,0.38)] bg-[var(--ww-ink-2)] text-xs font-bold"
                                style={{ color }}
                              >
                                5★
                              </div>
                            )}
                            <span
                              className="ww-seal absolute -right-2 -top-1 !px-1 !py-0 !text-[9px]"
                              style={
                                item.isOffBanner
                                  ? undefined
                                  : {
                                      background: isLight ? 'rgba(180,123,30,0.14)' : 'rgba(232,199,123,0.18)',
                                      color: isLight ? '#92400e' : '#e8c77b',
                                      borderColor: isLight ? 'rgba(180,123,30,0.45)' : 'rgba(232,199,123,0.48)'
                                    }
                              }
                            >
                              {item.isOffBanner ? '歪' : selectedBanner === '1' ? 'UP' : '五星'}
                            </span>
                          </div>

                          <div className="mt-2 w-full truncate text-xs font-medium text-[var(--ww-paper,var(--solis-text))]">
                            {item.record.name}
                          </div>
                          <div className="ww-num mt-0.5 text-sm font-black" style={{ color }}>
                            {item.pity} 抽
                          </div>
                          <div className="ww-num mt-0.5 text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                            {(item.record.time ?? '').slice(0, 10).replaceAll('-', '.')}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-[220px] items-center justify-center text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                当前卡池暂无五星记录
              </div>
            )}
          </div>
        </>
      )}

      <div className="ww-panel--flat p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SegmentedPills items={BOTTOM_TABS} value={bottomTab} onChange={setBottomTab} />
          {bottomTab === 'planner' && (
            <div className="flex items-center gap-1.5">
              {QUICK_TARGETS.map((qt) => {
                const active =
                  plannerState.targetCharCopies === qt.chars && plannerState.targetWeaponCopies === qt.weapons
                return (
                  <button
                    key={qt.label}
                    type="button"
                    onClick={() => patchPlanner({ targetCharCopies: qt.chars, targetWeaponCopies: qt.weapons })}
                    className={`ww-num rounded-full px-3 py-1 text-xs transition ${
                      active
                        ? 'ww-chip ww-chip--element font-bold'
                        : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/45 hover:text-[var(--ww-paper,var(--solis-text))]'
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
              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4 lg:grid-cols-2">
                {[
                  {
                    label: '星声',
                    icon: 'astrite' as const,
                    value: plannerState.astrite,
                    step: 160,
                    max: 500000,
                    onChange: (v: number) => patchPlanner({ astrite: v })
                  },
                  {
                    label: '浮金波纹',
                    icon: 'radiantTide' as const,
                    value: plannerState.radiantTide,
                    step: 1,
                    max: 5000,
                    onChange: (v: number) => patchPlanner({ radiantTide: v })
                  },
                  {
                    label: '铸潮波纹',
                    icon: 'forgingTide' as const,
                    value: plannerState.forgingTide,
                    step: 1,
                    max: 5000,
                    onChange: (v: number) => patchPlanner({ forgingTide: v })
                  },
                  {
                    label: '剩余天数',
                    icon: null,
                    value: plannerState.daysUntilEnd,
                    step: 1,
                    max: 365,
                    onChange: (v: number) => patchPlanner({ daysUntilEnd: v })
                  }
                ].map((f) => (
                  <label
                    key={f.label}
                    className="block rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3 py-2 transition focus-within:border-[rgba(var(--ww-element-rgb,232,199,123),0.52)]"
                  >
                    <span className="flex items-center gap-1.5 text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                      {f.icon && <CurrencyIcon kind={f.icon} size={14} />}
                      {f.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={f.max}
                      step={f.step}
                      value={f.value}
                      onChange={(e) => f.onChange(clampInt(e.target.value, f.max))}
                      className="ww-num mt-1 w-full bg-transparent text-sm font-bold text-[var(--ww-paper,var(--solis-text))] outline-none"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {PLANNER_CHECKS.map((c) => {
                  const on = plannerState[c.key]
                  return (
                    <label
                      key={c.key}
                      className={`ww-chip flex cursor-pointer items-center gap-1.5 transition ${
                        on
                          ? 'ww-chip--element font-semibold'
                          : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-paper,var(--solis-text))]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => patchPlanner({ [c.key]: e.target.checked })}
                        className="accent-[var(--ww-element,var(--solis-accent))]"
                      />
                      {c.label}
                    </label>
                  )
                })}
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-4 py-3">
                <DpProbabilityGauge pct={successPct} color={successColor} isLight={isLight} />
                <div className="grid flex-1 grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">预算</div>
                    <CountUp
                      value={dpResult.totalBudgetPulls}
                      className="ww-num mt-1 block text-lg font-bold text-[var(--ww-paper,var(--solis-text))]"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">P80</div>
                    <div className={`ww-num mt-1 text-lg font-bold ${isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}`}>
                      {dpResult.p80Pulls}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">P95</div>
                    <div className={`ww-num mt-1 text-lg font-bold ${isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}`}>
                      {dpResult.p95Pulls}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <EChartCanvas option={cdfOption} height={228} />
            </div>
          </div>
        ) : (
          <EChartCanvas option={distributionOption} height={240} />
        )}
      </div>
    </div>
  )
}
