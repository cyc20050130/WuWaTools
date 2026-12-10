import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'

interface EChartCanvasProps {
  option: EChartsOption
  className?: string
  height?: number | string
}

const GLASS_TOOLTIP_CSS =
  'backdrop-filter: blur(18px) saturate(165%); -webkit-backdrop-filter: blur(18px) saturate(165%); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34); padding: 10px 14px;'

/**
 * 构建统一毛玻璃风格的 ECharts 提示框配置
 */
export function buildGlassTooltip(
  isLight: boolean,
  accentBorder = 'rgba(232,199,123,0.32)'
): Record<string, unknown> {
  return {
    backgroundColor: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(12,16,26,0.84)',
    borderColor: isLight ? 'rgba(15,23,42,0.12)' : accentBorder,
    borderWidth: 1,
    textStyle: {
      color: isLight ? '#0f172a' : '#f1f5f9',
      fontSize: 12,
      fontFamily: 'inherit'
    },
    extraCssText: GLASS_TOOLTIP_CSS
  }
}

/**
 * 构建平滑面积渐变填充
 */
export function buildAreaGradient(topColor: string, bottomColor: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: topColor },
      { offset: 1, color: bottomColor }
    ]
  }
}

/**
 * 严格使用 Canvas 渲染器的 ECharts 封装组件，避免大批量 SVG DOM 节点拖慢动效帧率
 */
export function EChartCanvas({ option, className = '', height = 280 }: EChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  const enhancedOption = useMemo<EChartsOption>(() => {
    const rawTooltip = option.tooltip
    if (!rawTooltip || Array.isArray(rawTooltip)) return option
    return {
      animationDuration: 420,
      animationEasing: 'cubicOut',
      ...option,
      tooltip: {
        borderWidth: 1,
        extraCssText: GLASS_TOOLTIP_CSS,
        ...rawTooltip
      }
    }
  }, [option])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const instance = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2)
    })
    chartRef.current = instance

    let rafId: number | null = null
    const observer = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        rafId = null
        if (!instance.isDisposed() && el.clientWidth > 0 && el.clientHeight > 0) {
          instance.resize()
        }
      })
    })
    observer.observe(el)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      observer.disconnect()
      if (!instance.isDisposed()) {
        instance.dispose()
      }
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance || instance.isDisposed()) return
    instance.setOption(enhancedOption, { notMerge: true })
  }, [enhancedOption])

  return (
    <div
      ref={containerRef}
      className={`w-full ${className}`}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    />
  )
}
