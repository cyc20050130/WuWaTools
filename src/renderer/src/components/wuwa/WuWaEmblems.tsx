import { useState, type ReactNode } from 'react'
import type { WuWaElement } from '@shared/types/domain'

export type CurrencyKind =
  | 'waveplate'
  | 'astrite'
  | 'lustrousTide'
  | 'radiantTide'
  | 'forgingTide'
  | 'crystalSolvent'
  | 'shellCredit'

export function TacetMarkIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path d="M32 6L36.5 23.5L54 28L36.5 32.5L32 50L27.5 32.5L10 28L27.5 23.5L32 6Z" fill="currentColor" fillOpacity="0.92" />
      <path d="M4 28H15M49 28H60" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.7" />
      <circle cx="32" cy="28" r="19" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" strokeOpacity="0.45" />
      <path d="M20 55C24 51 28 58 32 54C36 50 40 57 44 53" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.85" />
    </svg>
  )
}

export function WaveplateIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" stroke="currentColor" strokeWidth="1.8" fill="currentColor" fillOpacity="0.16" />
      <polygon points="16,7 23,11 23,21 16,25 9,21 9,11" fill="currentColor" fillOpacity="0.88" />
      <path d="M16 7V25M9 11L23 21" stroke="#07090c" strokeWidth="1.2" strokeOpacity="0.55" />
    </svg>
  )
}

export function AstriteIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path d="M16 2L20.5 11.5L30 16L20.5 20.5L16 30L11.5 20.5L2 16L11.5 11.5L16 2Z" fill="currentColor" fillOpacity="0.92" />
      <path d="M16 7L18.5 13.5L25 16L18.5 18.5L16 25L13.5 18.5L7 16L13.5 13.5L16 7Z" fill="#fff" fillOpacity="0.45" />
    </svg>
  )
}

export function ElementSigil({ element, className = 'h-4 w-4' }: { element: WuWaElement; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {element === 'aero' && (
        <>
          <path d="M4 14C7 8 15 6 19 10C15 11 11 13 9 18" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M6 19C10 15 16 14 20 16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </>
      )}
      {element === 'spectro' && (
        <>
          <circle cx="12" cy="12" r="4" fill="currentColor" />
          <path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7.5 7.5M16.5 16.5L19 19M19 5L16.5 7.5M7.5 16.5L5 19" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {element === 'havoc' && (
        <>
          <path d="M12 3L15.5 9.5L22 12L15.5 14.5L12 21L8.5 14.5L2 12L8.5 9.5L12 3Z" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.3" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </>
      )}
      {element === 'fusion' && (
        <path d="M12 3C15.5 7 18 10 18 14A6 6 0 1 1 6 14C6 10.5 8.5 8 10 6C10 8.5 11.5 9.5 12 3Z" fill="currentColor" fillOpacity="0.88" />
      )}
      {element === 'glacio' && (
        <>
          <path d="M12 2V22M3.5 7L20.5 17M20.5 7L3.5 17" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          <polygon points="12,7 16.5,9.5 16.5,14.5 12,17 7.5,14.5 7.5,9.5" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.4" />
        </>
      )}
      {element === 'electro' && <path d="M13 2L5 13H12L11 22L19 11H12L13 2Z" fill="currentColor" />}
    </svg>
  )
}

export function HudCornerBrackets() {
  return (
    <>
      <span className="pointer-events-none absolute left-1.5 top-1.5 h-2.5 w-2.5 border-l border-t border-[var(--ww-element)]/55" />
      <span className="pointer-events-none absolute right-1.5 top-1.5 h-2.5 w-2.5 border-r border-t border-[var(--ww-element)]/55" />
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-2.5 w-2.5 border-b border-l border-[var(--ww-element)]/55" />
      <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-2.5 w-2.5 border-b border-r border-[var(--ww-element)]/55" />
    </>
  )
}

export interface SonataVisualMeta {
  slug: string
  element?: WuWaElement
  color: string
  hasOfficialAsset?: boolean
}

export const SONATA_VISUAL_MAP: Record<string, SonataVisualMeta> = {
  愿戴荣光之旅: { slug: 'windward_pilgrimage', element: 'aero', color: '#3fe0b0', hasOfficialAsset: true },
  啸谷长风: { slug: 'sierra_gale', element: 'aero', color: '#3fe0b0', hasOfficialAsset: true },
  沉日劫明: { slug: 'havoc_eclipse', element: 'havoc', color: '#c8408f', hasOfficialAsset: true },
  浮星祛暗: { slug: 'celestial_light', element: 'spectro', color: '#f3d36b', hasOfficialAsset: true },
  熔山裂谷: { slug: 'molten_rift', element: 'fusion', color: '#f06a46', hasOfficialAsset: true },
  凝夜白霜: { slug: 'freezing_frost', element: 'glacio', color: '#4cc3f5', hasOfficialAsset: true },
  彻空冥雷: { slug: 'void_thunder', element: 'electro', color: '#a970ff', hasOfficialAsset: true },
  凌冽决断之心: { slug: 'frosty_resolve', element: 'glacio', color: '#4cc3f5', hasOfficialAsset: true },
  此间永驻之光: { slug: 'eternal_radiance', element: 'spectro', color: '#f3d36b', hasOfficialAsset: true },
  幽夜隐匿之帷: { slug: 'midnight_veil', element: 'havoc', color: '#c8408f', hasOfficialAsset: true },
  无惧浪涛之勇: { slug: 'tidebreaking_courage', element: 'fusion', color: '#f06a46', hasOfficialAsset: true },
  流云逝尽之空: { slug: 'gusts_of_welkin', element: 'aero', color: '#3fe0b0', hasOfficialAsset: true },
  轻云出月: { slug: 'moonlit_clouds', color: '#cbd5e1', hasOfficialAsset: true },
  隐世回光: { slug: 'rejuvenating_glow', color: '#5eead4', hasOfficialAsset: true },
  奔狼燎原之焰: { slug: 'flaming_clawprint', element: 'fusion', color: '#f06a46', hasOfficialAsset: true },
  失序彼岸之梦: { slug: 'dream_of_the_lost', element: 'havoc', color: '#c8408f', hasOfficialAsset: true },
  荣斗铸锋之冠: { slug: 'crown_of_valor', element: 'electro', color: '#a970ff', hasOfficialAsset: true },
  息界同调之律: { slug: 'law_of_harmony', element: 'aero', color: '#3fe0b0', hasOfficialAsset: true },
  焚羽猎魔之影: { slug: 'flamewings_shadow', element: 'fusion', color: '#f06a46', hasOfficialAsset: true },
  命理崩毁之弦: { slug: 'thread_of_severed_fate', element: 'havoc', color: '#c8408f', hasOfficialAsset: true },
  逆光跃彩之约: { slug: 'pact_of_neonlight_leap', element: 'spectro', color: '#f3d36b', hasOfficialAsset: true },
  星构寻辉之环: { slug: 'halo_of_starry_radiance', element: 'fusion', color: '#f06a46', hasOfficialAsset: true },
  长路启航之星: { slug: 'trailblazing_star', element: 'fusion', color: '#f06a46', hasOfficialAsset: true }
}

function SonataSvgFallback({ meta, size, className }: { meta?: SonataVisualMeta; size: number; className: string }) {
  const color = meta?.color ?? 'var(--ww-element)'
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border ${className}`.trim()}
      style={{
        width: size,
        height: size,
        color,
        borderColor: 'color-mix(in srgb, currentColor 36%, transparent)',
        background: 'color-mix(in srgb, currentColor 12%, rgba(7,9,12,0.72))'
      }}
      aria-hidden="true"
    >
      {meta?.element ? (
        <ElementSigil element={meta.element} className="h-[68%] w-[68%]" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" className="h-[68%] w-[68%]">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2" />
          <path d="M12 5L14.6 10L20 12L14.6 14L12 19L9.4 14L4 12L9.4 10L12 5Z" fill="currentColor" fillOpacity="0.86" />
        </svg>
      )}
    </span>
  )
}

export function SonataIcon({
  name,
  size = 20,
  className = ''
}: {
  name: string
  size?: number
  className?: string
}) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 20
  const meta = SONATA_VISUAL_MAP[name]
  const src = meta?.hasOfficialAsset ? `./art/sonata/${meta.slug}.webp` : null
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={name}
        width={safeSize}
        height={safeSize}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailedSrc(src)}
        className={`inline-block shrink-0 select-none rounded-full object-contain ${className}`.trim()}
        style={{ width: safeSize, height: safeSize }}
      />
    )
  }

  return <SonataSvgFallback meta={meta} size={safeSize} className={className} />
}

const CURRENCY_OFFICIAL_MAP: Record<CurrencyKind, string> = {
  waveplate: './art/items/waveplate.webp',
  astrite: './art/items/astrite.webp',
  lustrousTide: './art/items/lustrousTide.webp',
  radiantTide: './art/items/radiantTide.webp',
  forgingTide: './art/items/forgingTide.webp',
  crystalSolvent: './art/items/crystalSolvent.webp',
  shellCredit: './art/items/shellCredit.webp'
}

function CurrencySvgFallback({ kind, size, className }: { kind: CurrencyKind; size: number; className: string }) {
  const style = { width: size, height: size }
  switch (kind) {
    case 'waveplate':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" stroke="#5eead4" strokeWidth="1.8" fill="#5eead4" fillOpacity="0.16" />
          <polygon points="16,7 23,11 23,21 16,25 9,21 9,11" fill="#5eead4" fillOpacity="0.88" />
          <path d="M16 7V25M9 11L23 21" stroke="#07090c" strokeWidth="1.2" strokeOpacity="0.55" />
        </svg>
      )
    case 'astrite':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <path d="M16 2L20.5 11.5L30 16L20.5 20.5L16 30L11.5 20.5L2 16L11.5 11.5L16 2Z" fill="#e8c77b" />
          <path d="M16 7L18.5 13.5L25 16L18.5 18.5L16 25L13.5 18.5L7 16L13.5 13.5L16 7Z" fill="#fff8e7" fillOpacity="0.65" />
        </svg>
      )
    case 'lustrousTide':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <circle cx="16" cy="16" r="12" stroke="#93c5fd" strokeWidth="1.8" fill="#60a5fa" fillOpacity="0.14" />
          <path d="M16 6C19.5 11 21 14 21 17A5 5 0 1 1 11 17C11 14 12.5 11 16 6Z" fill="#93c5fd" />
          <circle cx="16" cy="17.5" r="2.2" fill="#eff6ff" />
        </svg>
      )
    case 'radiantTide':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <circle cx="16" cy="16" r="12" stroke="#e8c77b" strokeWidth="1.8" fill="#e8c77b" fillOpacity="0.18" />
          <path d="M16 5L19.4 12.6L27 16L19.4 19.4L16 27L12.6 19.4L5 16L12.6 12.6L16 5Z" fill="#f3d36b" />
          <circle cx="16" cy="16" r="2.6" fill="#fffbeb" />
        </svg>
      )
    case 'forgingTide':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <polygon points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5" stroke="#b48cff" strokeWidth="1.8" fill="#b48cff" fillOpacity="0.16" />
          <path d="M16 7L20 16L16 25L12 16L16 7Z" fill="#c4b5fd" />
          <path d="M11 16H21" stroke="#07090c" strokeWidth="1.3" strokeOpacity="0.5" />
        </svg>
      )
    case 'crystalSolvent':
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <polygon points="16,2 25,10 22,28 10,28 7,10" stroke="#3fe0b0" strokeWidth="1.8" fill="#3fe0b0" fillOpacity="0.18" />
          <polygon points="16,7 21,12 19,24 13,24 11,12" fill="#5eead4" fillOpacity="0.86" />
        </svg>
      )
    case 'shellCredit':
    default:
      return (
        <svg viewBox="0 0 32 32" fill="none" style={style} className={`shrink-0 ${className}`.trim()} aria-hidden="true">
          <circle cx="16" cy="16" r="12" stroke="#e8c77b" strokeWidth="1.8" fill="#e8c77b" fillOpacity="0.15" />
          <path d="M10 18C10 13 13 9 16 9C19 9 22 13 22 18C22 20.5 19.5 22 16 22C12.5 22 10 20.5 10 18Z" stroke="#e8c77b" strokeWidth="1.6" fill="#e8c77b" fillOpacity="0.32" />
          <path d="M16 9V22M12.5 13.5L16 17L19.5 13.5" stroke="#ece6d8" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )
  }
}

export function CurrencyIcon({
  kind,
  size = 18,
  className = ''
}: {
  kind: CurrencyKind
  size?: number
  className?: string
}) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 18
  const src = CURRENCY_OFFICIAL_MAP[kind]
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={kind}
        width={safeSize}
        height={safeSize}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailedSrc(src)}
        className={`inline-block shrink-0 select-none object-contain ${className}`.trim()}
        style={{ width: safeSize, height: safeSize }}
      />
    )
  }

  return <CurrencySvgFallback kind={kind} size={safeSize} className={className} />
}

export function InkCloud({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 96"
      fill="none"
      className={`pointer-events-none select-none ${className}`.trim()}
      aria-hidden="true"
    >
      <path
        d="M12 68C38 68 46 46 74 46C96 46 104 62 126 62C152 62 164 30 198 30C224 30 236 52 260 52C280 52 290 40 308 42"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.45"
      />
      <path
        d="M34 78C68 78 82 58 118 58C144 58 158 70 186 70C216 70 232 48 268 48C284 48 296 54 306 58"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeOpacity="0.28"
      />
      <path
        d="M188 30C188 21 196 15 205 15C214 15 220 21 220 28C220 34 214 38 208 38C203 38 200 35 200 31"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeOpacity="0.42"
      />
      <path
        d="M66 46C66 39 72 34 79 34C86 34 91 39 91 45C91 50 87 53 82 53"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity="0.36"
      />
    </svg>
  )
}

export function CinnabarSeal({
  children,
  className = ''
}: {
  children: ReactNode
  className?: string
}) {
  return <span className={`ww-seal ${className}`.trim()}>{children}</span>
}

export function FrequencyGlyph({ className = 'h-4 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M2 10H16L21 5L26 15L32 3L38 17L44 7L50 13L56 2L62 18L68 8L74 12L80 10H94"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="56" cy="2" r="1.4" fill="currentColor" />
      <circle cx="32" cy="3" r="1.2" fill="currentColor" fillOpacity="0.7" />
    </svg>
  )
}
