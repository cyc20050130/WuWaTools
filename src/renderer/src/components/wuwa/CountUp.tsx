import { useEffect, useRef, useState } from 'react'

export interface CountUpProps {
  value: number
  decimals?: number
  durationMs?: number
  className?: string
  prefix?: string
  suffix?: string
  format?: (value: number) => string
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true
  if (document.documentElement.dataset.motion === 'reduced') return true
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function CountUp({
  value,
  decimals = 0,
  durationMs = 700,
  className = '',
  prefix = '',
  suffix = '',
  format
}: CountUpProps) {
  const safeTarget = Number.isFinite(value) ? value : 0
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0
  const safeDecimals = Number.isFinite(decimals) ? Math.min(20, Math.max(0, Math.floor(decimals))) : 0

  const [display, setDisplay] = useState<number>(safeTarget)
  const displayRef = useRef<number>(safeTarget)

  useEffect(() => {
    const from = displayRef.current
    const to = safeTarget

    if (from === to || safeDuration <= 0 || prefersReducedMotion()) {
      displayRef.current = to
      setDisplay(to)
      return
    }

    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / safeDuration))
      const eased = 1 - Math.pow(1 - t, 3)
      const current = from + (to - from) * eased
      displayRef.current = current
      setDisplay(current)
      if (t < 1) {
        raf = requestAnimationFrame(step)
      } else {
        displayRef.current = to
        setDisplay(to)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [safeTarget, safeDuration])

  const safeDisplay = Number.isFinite(display) ? display : 0
  const formatted = format
    ? format(safeDisplay)
    : safeDecimals > 0
      ? (Object.is(Number(safeDisplay.toFixed(safeDecimals)), -0) ? 0 : safeDisplay).toFixed(safeDecimals)
      : (() => {
          const rounded = Math.round(safeDisplay)
          return (Object.is(rounded, -0) ? 0 : rounded).toLocaleString('en-US')
        })()

  return (
    <span className={`ww-num ${className}`.trim()}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}
