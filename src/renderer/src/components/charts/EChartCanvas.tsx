import { memo, useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'

const GLASS_CSS =
  'backdrop-filter:blur(20px) saturate(165%);-webkit-backdrop-filter:blur(20px) saturate(165%);border-radius:10px;box-shadow:inset 0 1px 0 rgba(255,248,230,0.14),0 14px 36px rgba(0,0,0,0.48);padding:10px 14px;'

const FALLBACK_TOKENS = {
  element: '#e8c77b',
  elementRgb: '232, 199, 123',
  gold: '#e8c77b',
  jade: '#5eead4',
  cinnabar: '#c8463a',
  violet: '#b48cff',
  paper: '#ece6d8',
  paperDim: '#a9a397',
  paperFaint: '#6d6a63'
}

export function readInkChartTokens() {
  if (typeof document === 'undefined') return FALLBACK_TOKENS
  const style = getComputedStyle(document.documentElement)
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    element: pick('--ww-element', FALLBACK_TOKENS.element),
    elementRgb: pick('--ww-element-rgb', FALLBACK_TOKENS.elementRgb),
    gold: pick('--ww-gold', FALLBACK_TOKENS.gold),
    jade: pick('--ww-jade', FALLBACK_TOKENS.jade),
    cinnabar: pick('--ww-cinnabar', FALLBACK_TOKENS.cinnabar),
    violet: pick('--ww-violet', FALLBACK_TOKENS.violet),
    paper: pick('--ww-paper', FALLBACK_TOKENS.paper),
    paperDim: pick('--ww-paper-dim', FALLBACK_TOKENS.paperDim),
    paperFaint: pick('--ww-paper-faint', FALLBACK_TOKENS.paperFaint)
  }
}

export function useElementAccent(): { element: string; elementRgb: string } {
  const [accent, setAccent] = useState(() => {
    const t = readInkChartTokens()
    return { element: t.element, elementRgb: t.elementRgb }
  })

  useEffect(() => {
    if (typeof document === 'undefined') return
    const sync = () => {
      const t = readInkChartTokens()
      setAccent((prev) =>
        prev.element === t.element && prev.elementRgb === t.elementRgb
          ? prev
          : { element: t.element, elementRgb: t.elementRgb }
      )
    }
    sync()
    const mo = new MutationObserver(sync)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-element', 'data-theme'] })
    return () => mo.disconnect()
  }, [])

  return accent
}

export const buildGlassTooltip = (isLight: boolean, border?: string) => {
  const tokens = readInkChartTokens()
  const resolvedBorder = border ?? (isLight ? 'rgba(15,23,42,0.12)' : `rgba(${tokens.elementRgb}, 0.36)`)
  return {
    backgroundColor: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(12,16,22,0.88)',
    borderColor: resolvedBorder,
    borderWidth: 1,
    textStyle: {
      color: isLight ? '#0f172a' : tokens.paper,
      fontSize: 12,
      fontFamily: 'inherit'
    },
    extraCssText: GLASS_CSS
  }
}

export const buildAreaGradient = (top: string, bottom: string) => ({
  type: 'linear' as const,
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [
    { offset: 0, color: top },
    { offset: 1, color: bottom }
  ]
})

export const buildChartTheme = (isLight: boolean, accentOverride?: string) => {
  const tokens = readInkChartTokens()
  const text = isLight ? '#475569' : tokens.paperDim
  const faint = isLight ? '#64748b' : tokens.paperFaint
  const line = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(236,230,216,0.08)'
  const accent = accentOverride || tokens.element
  const monoFont = "'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace"

  return {
    text,
    faint,
    line,
    accent,
    elementRgb: tokens.elementRgb,
    gold: tokens.gold,
    jade: tokens.jade,
    cinnabar: tokens.cinnabar,
    violet: tokens.violet,
    paper: isLight ? '#0f172a' : tokens.paper,
    xAxisBase: {
      axisLabel: { color: text, fontSize: 10, fontFamily: monoFont },
      axisLine: { show: true, lineStyle: { color: line, width: 0.75 } },
      axisTick: { show: false }
    },
    yAxisBase: {
      axisLabel: { color: text, fontSize: 10, fontFamily: monoFont },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: line, width: 0.75, type: [2, 4] as [number, number] } }
    }
  }
}

export const EChartCanvas = memo(function EChartCanvas({
  option,
  className = '',
  height = 280
}: {
  option: EChartsOption
  className?: string
  height?: number | string
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const { element } = useElementAccent()

  const merged = useMemo<EChartsOption>(() => {
    const reduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.motion === 'reduced')
    const base: EChartsOption = {
      color: [element, '#5eead4', '#e8c77b', '#b48cff', '#c8463a'],
      animationDuration: reduced ? 0 : 340,
      animationEasing: 'cubicOut',
      ...option
    }
    const tip = option.tooltip
    if (!tip || Array.isArray(tip)) return base
    return { ...base, tooltip: { borderWidth: 1, extraCssText: GLASS_CSS, ...tip } }
  }, [option, element])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2)
    })
    chartRef.current = chart
    let raf: number | null = null
    const ro = new ResizeObserver(() => {
      if (raf !== null) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        raf = null
        if (!chart.isDisposed() && el.clientWidth > 0 && el.clientHeight > 0) chart.resize()
      })
    })
    ro.observe(el)
    return () => {
      if (raf !== null) cancelAnimationFrame(raf)
      ro.disconnect()
      if (!chart.isDisposed()) chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (chart && !chart.isDisposed()) chart.setOption(merged, { notMerge: true })
  }, [merged])

  return (
    <div
      ref={containerRef}
      className={`w-full ${className}`}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    />
  )
})
