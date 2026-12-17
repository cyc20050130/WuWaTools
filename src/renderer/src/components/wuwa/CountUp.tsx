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
  const [display, setDisplay] = useState<number>(safeTarget)
  const prevRef = useRef<number>(safeTarget)

  useEffect(() => {
    const from = prevRef.current
    const to = safeTarget
    prevRef.current = to

    if (from === to || durationMs <= 0 || prefersReducedMotion()) {
      setDisplay(to)
      return
    }

    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(from + (to - from) * eased)
      if (t < 1) {
        raf = requestAnimationFrame(step)
      } else {
        setDisplay(to)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [safeTarget, durationMs])

  const formatted = format
    ? format(display)
    : decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-US')

  return (
    <span className={`ww-num ${className}`.trim()}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}
