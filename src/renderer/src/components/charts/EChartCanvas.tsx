import { memo, useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'

const GLASS_CSS =
  'backdrop-filter:blur(18px) saturate(165%);-webkit-backdrop-filter:blur(18px) saturate(165%);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,0.34);padding:10px 14px;'

export const buildGlassTooltip = (isLight: boolean, border = 'rgba(232,199,123,0.32)') => ({
  backgroundColor: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(12,16,26,0.84)',
  borderColor: isLight ? 'rgba(15,23,42,0.12)' : border,
  borderWidth: 1,
  textStyle: { color: isLight ? '#0f172a' : '#f1f5f9', fontSize: 12, fontFamily: 'inherit' },
  extraCssText: GLASS_CSS
})

export const buildAreaGradient = (top: string, bottom: string) => ({
  type: 'linear' as const,
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [{ offset: 0, color: top }, { offset: 1, color: bottom }]
})

export const buildChartTheme = (isLight: boolean) => {
  const text = isLight ? '#475569' : '#94a3b8'
  const line = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)'
  return {
    text,
    line,
    xAxisBase: { axisLabel: { color: text, fontSize: 10 }, axisLine: { show: true, lineStyle: { color: line, width: 1 } }, axisTick: { show: false } },
    yAxisBase: { axisLabel: { color: text, fontSize: 10 }, splitLine: { lineStyle: { color: line, type: 'dashed' as const } } }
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

  const merged = useMemo<EChartsOption>(() => {
    const tip = option.tooltip
    if (!tip || Array.isArray(tip)) return option
    return { animationDuration: 360, animationEasing: 'cubicOut', ...option, tooltip: { borderWidth: 1, extraCssText: GLASS_CSS, ...tip } }
  }, [option])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = echarts.init(el, undefined, { renderer: 'canvas', devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2) })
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

  return <div ref={containerRef} className={`w-full ${className}`} style={{ height: typeof height === 'number' ? `${height}px` : height }} />
})
