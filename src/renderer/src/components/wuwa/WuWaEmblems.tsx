import type { WuWaElement } from '@shared/types/domain'

/**
 * 鸣潮标志性「声痕 (Tacet Mark)」五芒星频谱脉冲矢量徽标
 */
export function TacetMarkIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M32 6L36.5 23.5L54 28L36.5 32.5L32 50L27.5 32.5L10 28L27.5 23.5L32 6Z"
        fill="currentColor"
        fillOpacity="0.92"
      />
      <path
        d="M4 28H15M49 28H60"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
      <circle cx="32" cy="28" r="19" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" strokeOpacity="0.45" />
      <path
        d="M20 55C24 51 28 58 32 54C36 50 40 57 44 53"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </svg>
  )
}

/**
 * 结晶波片 (Waveplate) 矢量图标
 */
export function WaveplateIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <polygon
        points="16,2 28,9 28,23 16,30 4,23 4,9"
        stroke="currentColor"
        strokeWidth="2"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <polygon points="16,7 23,11 23,21 16,25 9,21 9,11" fill="currentColor" fillOpacity="0.85" />
      <path d="M16 7V25M9 11L23 21" stroke="#0b0d12" strokeWidth="1.2" strokeOpacity="0.55" />
    </svg>
  )
}

/**
 * 星声 (Astrite) 矢量图标
 */
export function AstriteIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16 2L20.5 11.5L30 16L20.5 20.5L16 30L11.5 20.5L2 16L11.5 11.5L16 2Z"
        fill="currentColor"
        fillOpacity="0.9"
      />
      <path d="M16 7L18.5 13.5L25 16L18.5 18.5L16 25L13.5 18.5L7 16L13.5 13.5L16 7Z" fill="#ffffff" fillOpacity="0.45" />
    </svg>
  )
}

/**
 * 鸣潮六大共鸣属性几何纹章
 */
export function ElementSigil({
  element,
  className = 'h-4 w-4'
}: {
  element: WuWaElement
  className?: string
}) {
  switch (element) {
    case 'aero': // 气动：风旋双弧
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <path d="M4 14C7 8 15 6 19 10C15 11 11 13 9 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M6 19C10 15 16 14 20 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'spectro': // 衍射：耀日星芒
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <circle cx="12" cy="12" r="4" fill="currentColor" />
          <path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7.5 7.5M16.5 16.5L19 19M19 5L16.5 7.5M7.5 16.5L5 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'havoc': // 湮灭：裂空星痕
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <path d="M12 3L15.5 9.5L22 12L15.5 14.5L12 21L8.5 14.5L2 12L8.5 9.5L12 3Z" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.3" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      )
    case 'fusion': // 热熔：炽焰核
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <path d="M12 3C15.5 7 18 10 18 14A6 6 0 1 1 6 14C6 10.5 8.5 8 10 6C10 8.5 11.5 9.5 12 3Z" fill="currentColor" fillOpacity="0.85" />
        </svg>
      )
    case 'glacio': // 冷凝：六棱冰晶
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <path d="M12 2V22M3.5 7L20.5 17M20.5 7L3.5 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <polygon points="12,7 16.5,9.5 16.5,14.5 12,17 7.5,14.5 7.5,9.5" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )
    case 'electro': // 导电：雷频折脉冲
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className}>
          <path d="M13 2L5 13H12L11 22L19 11H12L13 2Z" fill="currentColor" />
        </svg>
      )
  }
}

/**
 * 盘古终端 / 数据坞四角准星 HUD 装饰
 */
export function HudCornerBrackets() {
  return (
    <>
      <span className="pointer-events-none absolute left-1.5 top-1.5 h-2.5 w-2.5 border-l-2 border-t-2 border-[var(--solis-accent)]/55" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 h-2.5 w-2.5 border-r-2 border-t-2 border-[var(--solis-accent)]/55" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-2.5 w-2.5 border-b-2 border-l-2 border-[var(--solis-accent)]/55" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-2.5 w-2.5 border-b-2 border-r-2 border-[var(--solis-accent)]/55" />
    </>
  )
}
