import { memo, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { CinnabarSeal, InkCloud, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getResonatorByName } from '@shared/data/wuwaCatalog'
import type { ResonatorArtMap, SubstatEvaluation, WuWaElement } from '@shared/types/domain'

export const GRADE_COLORS: Record<string, string> = {
  ACE: '#e8c77b',
  SSS: '#5eead4',
  SS: '#4cc3f5',
  S: '#b48cff',
  A: '#3fe0b0',
  B: '#a9a397',
  C: '#6d6a63'
}

export const GRADE_COLORS_LIGHT: Record<string, string> = {
  ACE: '#a16207',
  SSS: '#0f766e',
  SS: '#0369a1',
  S: '#6d28d9',
  A: '#047857',
  B: '#52525b',
  C: '#71717a'
}

export const TIER_COLORS: Record<string, string> = {
  满档: '#e8c77b',
  高档: '#5eead4',
  中档: '#a9a397',
  低档: '#6d6a63'
}

export const getPityColor = (pity: number, isLight = false) => {
  if (isLight) {
    return pity <= 35 ? '#0f766e' : pity <= 65 ? '#a16207' : pity <= 73 ? '#c2410c' : '#b83227'
  }
  return pity <= 35 ? '#5eead4' : pity <= 65 ? '#e8c77b' : pity <= 73 ? '#e87d56' : '#d95346'
}

export function getRollTierPill(sub: SubstatEvaluation, isLight = false) {
  const label = `T${sub.tierIndex + 1}`
  if (sub.tierIndex === sub.tierCount - 1) {
    return {
      label,
      color: isLight ? '#92400e' : '#e8c77b',
      bg: isLight ? 'rgba(217,119,6,0.14)' : 'rgba(232,199,123,0.16)',
      border: isLight ? 'rgba(180,83,9,0.4)' : 'rgba(232,199,123,0.46)',
      isMax: true
    }
  }
  if (sub.tierPercent >= 65) {
    return {
      label,
      color: isLight ? '#0f766e' : '#5eead4',
      bg: isLight ? 'rgba(15,118,110,0.12)' : 'rgba(94,234,212,0.13)',
      border: isLight ? 'rgba(15,118,110,0.34)' : 'rgba(94,234,212,0.34)',
      isMax: false
    }
  }
  if (sub.tierPercent >= 35) {
    return {
      label,
      color: isLight ? '#334155' : '#d6d0c4',
      bg: isLight ? 'rgba(51,65,85,0.08)' : 'rgba(236,230,216,0.08)',
      border: isLight ? 'rgba(51,65,85,0.2)' : 'rgba(236,230,216,0.18)',
      isMax: false
    }
  }
  return {
    label,
    color: isLight ? '#64748b' : '#8a857c',
    bg: isLight ? 'rgba(100,116,139,0.08)' : 'rgba(109,106,99,0.12)',
    border: isLight ? 'rgba(100,116,139,0.2)' : 'rgba(109,106,99,0.24)',
    isMax: false
  }
}

const SONATA_ELEMENT_COLOR: Record<string, { element: WuWaElement | 'neutral'; color: string; rgb: string }> = {
  愿戴荣光之旅: { element: 'aero', color: '#3fe0b0', rgb: '63, 224, 176' },
  啸谷长风: { element: 'aero', color: '#3fe0b0', rgb: '63, 224, 176' },
  流云逝尽之空: { element: 'aero', color: '#3fe0b0', rgb: '63, 224, 176' },
  息界同调之律: { element: 'aero', color: '#3fe0b0', rgb: '63, 224, 176' },
  凝夜白霜: { element: 'glacio', color: '#4cc3f5', rgb: '76, 195, 245' },
  凌冽决断之心: { element: 'glacio', color: '#4cc3f5', rgb: '76, 195, 245' },
  熔山裂谷: { element: 'fusion', color: '#f06a46', rgb: '240, 106, 70' },
  无惧浪涛之勇: { element: 'fusion', color: '#f06a46', rgb: '240, 106, 70' },
  奔狼燎原之焰: { element: 'fusion', color: '#f06a46', rgb: '240, 106, 70' },
  焚羽猎魔之影: { element: 'fusion', color: '#f06a46', rgb: '240, 106, 70' },
  长路启航之星: { element: 'fusion', color: '#f06a46', rgb: '240, 106, 70' },
  彻空冥雷: { element: 'electro', color: '#a970ff', rgb: '169, 112, 255' },
  荣斗铸锋之冠: { element: 'electro', color: '#a970ff', rgb: '169, 112, 255' },
  浮星祛暗: { element: 'spectro', color: '#f3d36b', rgb: '243, 211, 107' },
  此间永驻之光: { element: 'spectro', color: '#f3d36b', rgb: '243, 211, 107' },
  逆光跃彩之约: { element: 'spectro', color: '#f3d36b', rgb: '243, 211, 107' },
  沉日劫明: { element: 'havoc', color: '#c8408f', rgb: '200, 64, 143' },
  幽夜隐匿之帷: { element: 'havoc', color: '#c8408f', rgb: '200, 64, 143' },
  失序彼岸之梦: { element: 'havoc', color: '#c8408f', rgb: '200, 64, 143' },
  命理崩毁之弦: { element: 'havoc', color: '#c8408f', rgb: '200, 64, 143' },
  轻云出月: { element: 'neutral', color: '#5eead4', rgb: '94, 234, 212' },
  隐世回光: { element: 'neutral', color: '#e8c77b', rgb: '232, 199, 123' },
  星构寻辉之环: { element: 'neutral', color: '#e8c77b', rgb: '232, 199, 123' }
}

export function getSonataAccent(sonataSet: string) {
  return SONATA_ELEMENT_COLOR[sonataSet] ?? { element: 'neutral' as const, color: '#e8c77b', rgb: '232, 199, 123' }
}

export function SegmentedPills<T extends string | number>({
  items,
  value,
  onChange,
  variant = 'solid',
  compact = false
}: {
  items: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  variant?: 'solid' | 'soft'
  compact?: boolean
}) {
  const pad = compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
  const wrap =
    variant === 'solid'
      ? 'flex items-center gap-1 rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] p-1'
      : 'flex items-center gap-1'
  const activeCls =
    variant === 'solid'
      ? 'bg-[var(--ww-element,var(--solis-accent))] text-[var(--ww-btn-primary-text,#07090c)] font-semibold shadow-sm'
      : 'ww-chip ww-chip--element font-semibold'
  return (
    <div className={wrap}>
      {items.map((item) => (
        <button
          key={String(item.id)}
          type="button"
          onClick={() => onChange(item.id)}
          className={`ww-num rounded-full transition ${pad} ${
            item.id === value
              ? activeCls
              : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/45 hover:text-[var(--ww-paper,var(--solis-text))]'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

export const FiveStarChip = memo(function FiveStarChip({
  name,
  pity,
  isOffBanner,
  artMap,
  skinMap,
  size = 'sm',
  isLight = false,
  onSelect
}: {
  name: string
  pity: number
  isOffBanner?: boolean
  artMap: ResonatorArtMap
  skinMap: Record<string, boolean>
  size?: 'sm' | 'md'
  isLight?: boolean
  onSelect?: (resonatorId: string) => void
}) {
  const vis = resolveResonatorVisual(name, artMap, skinMap)
  const matched = getResonatorByName(name)
  const [imgErr, setImgErr] = useState(false)
  useEffect(() => {
    setImgErr(false)
  }, [vis.avatarSrc])

  const color = getPityColor(pity, isLight)
  const clickable = Boolean(onSelect && matched)
  const Tag = clickable ? 'button' : 'div'

  return (
    <Tag
      {...(clickable ? { type: 'button' as const, onClick: () => matched && onSelect?.(matched.id) } : {})}
      className={`group flex items-center gap-1.5 rounded-full border border-[rgba(232,199,123,0.28)] bg-[var(--ww-chip-bg)] py-0.5 pl-1 pr-2.5 text-xs text-[var(--ww-paper,var(--solis-text))] transition hover:border-[rgba(232,199,123,0.55)] ${
        clickable ? 'cursor-pointer' : ''
      }`}
    >
      {vis.avatarSrc && !imgErr ? (
        <img
          src={vis.avatarSrc}
          alt={name}
          loading="lazy"
          onError={() => setImgErr(true)}
          className={`${size === 'md' ? 'h-6 w-6' : 'h-5 w-5'} rounded-full object-cover object-top ring-1 ring-[rgba(232,199,123,0.38)]`}
        />
      ) : (
        <span className="ml-1 h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      )}
      <span className={size === 'sm' ? 'max-w-[76px] truncate font-medium' : 'font-medium'}>{name}</span>
      <span className="ww-num font-bold" style={{ color }}>
        {pity}
      </span>
      {isOffBanner && <CinnabarSeal className="!px-1 !py-0 !text-[9px]">歪</CinnabarSeal>}
    </Tag>
  )
})

export function EmptyImportCard({
  title,
  subtitle,
  onImport,
  hero = false
}: {
  title: string
  subtitle?: string
  onImport: () => void
  hero?: boolean
}) {
  return (
    <div
      className={`ww-panel ${hero ? 'ww-panel--hero px-6 py-16' : 'ww-panel--flat h-64 gap-3 px-6'} ww-ticks relative flex flex-col items-center justify-center overflow-hidden text-center`}
    >
      <InkCloud className="pointer-events-none absolute -right-10 -top-8 h-40 w-64 opacity-25" />
      {hero && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[rgba(var(--ww-element-rgb,232,199,123),0.36)] bg-[rgba(var(--ww-element-rgb,232,199,123),0.12)] text-[var(--ww-element,var(--solis-accent))]">
          <TacetMarkIcon className="h-6 w-6" />
        </div>
      )}
      <div className={hero ? 'ww-title text-lg font-semibold text-[var(--ww-paper,var(--solis-text))]' : 'text-sm font-medium text-[var(--ww-paper-dim,var(--solis-text-muted))]'}>
        {title}
      </div>
      {subtitle && <p className="mt-1.5 max-w-md text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">{subtitle}</p>}
      <button
        type="button"
        onClick={onImport}
        className={`ww-btn ww-btn--primary flex items-center gap-1.5 text-xs font-semibold ${hero ? 'mt-5 px-5 py-2' : 'px-4 py-1.5'}`}
      >
        <Download className="h-3.5 w-3.5" /> {hero ? '打开导入中心' : '导入抽卡记录'}
      </button>
    </div>
  )
}
