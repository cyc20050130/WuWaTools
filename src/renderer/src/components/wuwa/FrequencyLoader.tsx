export interface FrequencyLoaderProps {
  label?: string
  size?: 'sm' | 'md' | 'lg' | number
  className?: string
}

const BARS = [
  { h: 0.34, delay: '0ms' },
  { h: 0.62, delay: '90ms' },
  { h: 0.94, delay: '180ms' },
  { h: 0.52, delay: '270ms' },
  { h: 1.0, delay: '360ms' },
  { h: 0.68, delay: '450ms' },
  { h: 0.38, delay: '540ms' }
]

export function FrequencyLoader({ label, size = 'md', className = '' }: FrequencyLoaderProps) {
  const px =
    typeof size === 'number' && Number.isFinite(size)
      ? Math.max(16, Math.min(128, Math.round(size)))
      : size === 'sm'
        ? 20
        : size === 'lg'
          ? 40
          : 28
  const barWidth = Math.max(2, Math.round(px * 0.1))
  const gap = Math.max(2, Math.round(px * 0.12))

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center justify-center gap-2.5 select-none ${className}`.trim()}
    >
      <div className="relative flex items-center justify-center" style={{ height: px }}>
        {/* Hairline horizon wave axis */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[-10px] top-1/2 h-px -translate-y-1/2"
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(var(--ww-element-rgb), 0.42) 50%, transparent)'
          }}
        />
        <div className="relative flex items-center" style={{ gap, height: px }}>
          {BARS.map((bar, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              className="ww-freq-bar rounded-full"
              style={{
                width: barWidth,
                height: Math.max(5, Math.round(px * bar.h)),
                animationDelay: bar.delay
              }}
            />
          ))}
        </div>
      </div>
      {label ? (
        <span className="ww-title text-xs tracking-[0.14em] text-[var(--ww-paper-dim)]">
          {label}
        </span>
      ) : null}
    </div>
  )
}
