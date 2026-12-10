import { memo } from 'react'
import { Download } from 'lucide-react'
import { TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import type { ResonatorArtMap, SubstatEvaluation } from '@shared/types/domain'

export const GRADE_COLORS: Record<string, string> = {
  ACE: '#e8c77b', SSS: '#5eead4', SS: '#60a5fa', S: '#c084fc', A: '#4ade80', B: '#94a3b8', C: '#64748b'
}

export const TIER_COLORS: Record<string, string> = {
  满档: '#e8c77b', 高档: '#5eead4', 中档: '#60a5fa', 低档: '#64748b'
}

export const getPityColor = (pity: number) => (pity <= 35 ? '#34d399' : pity <= 65 ? '#e8c77b' : '#fb7185')

export function getRollTierPill(sub: SubstatEvaluation) {
  const label = `T${sub.tierIndex + 1}`
  if (sub.tierIndex === sub.tierCount - 1)
    return { label, color: '#e8c77b', bg: 'rgba(232,199,123,0.16)', border: 'rgba(232,199,123,0.38)' }
  if (sub.tierPercent >= 65)
    return { label, color: '#5eead4', bg: 'rgba(94,234,212,0.14)', border: 'rgba(94,234,212,0.32)' }
  if (sub.tierPercent >= 35)
    return { label, color: '#60a5fa', bg: 'rgba(96,165,250,0.14)', border: 'rgba(96,165,250,0.28)' }
  return { label, color: '#94a3b8', bg: 'rgba(148,163,184,0.12)', border: 'rgba(148,163,184,0.22)' }
}

export function SegmentedPills<T extends string | number>({
  items, value, onChange, variant = 'solid', compact = false
}: {
  items: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  variant?: 'solid' | 'soft'
  compact?: boolean
}) {
  const pad = compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
  const wrap = variant === 'solid' ? 'flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1' : 'flex items-center gap-1'
  const activeCls = variant === 'solid'
    ? 'bg-[var(--solis-accent)] text-black font-semibold'
    : 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] font-semibold text-[var(--solis-accent)]'
  return (
    <div className={wrap}>
      {items.map((item) => (
        <button
          key={String(item.id)}
          onClick={() => onChange(item.id)}
          className={`rounded-full font-mono-num tabular-nums transition ${pad} ${
            item.id === value ? activeCls : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

export const FiveStarChip = memo(function FiveStarChip({
  name, pity, isOffBanner, artMap, skinMap, size = 'sm'
}: {
  name: string
  pity: number
  isOffBanner?: boolean
  artMap: ResonatorArtMap
  skinMap: Record<string, boolean>
  size?: 'sm' | 'md'
}) {
  const vis = resolveResonatorVisual(name, artMap, skinMap)
  const color = getPityColor(pity)
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] py-0.5 pl-1 pr-2.5 text-xs transition hover:border-white/20 hover:bg-white/[0.08]">
      {vis.avatarSrc ? (
        <img src={vis.avatarSrc} alt={name} loading="lazy" className={`${size === 'md' ? 'h-6 w-6' : 'h-5 w-5'} rounded-full object-cover object-top ring-1 ring-white/15`} />
      ) : (
        <span className="ml-1 h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      )}
      <span className={size === 'sm' ? 'max-w-[76px] truncate font-medium' : 'font-medium'}>{name}</span>
      <span className="font-mono-num font-bold tabular-nums" style={{ color }}>{pity}</span>
      {isOffBanner && <span className="rounded bg-rose-500/20 px-1 text-[10px] font-semibold text-rose-300">歪</span>}
    </div>
  )
})

export function EmptyImportCard({ title, subtitle, onImport, hero = false }: {
  title: string
  subtitle?: string
  onImport: () => void
  hero?: boolean
}) {
  return (
    <div className={`solis-card flex flex-col items-center justify-center text-center ${hero ? 'px-6 py-14' : 'h-64 gap-3 px-6'}`}>
      {hero && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]">
          <TacetMarkIcon className="h-6 w-6" />
        </div>
      )}
      <div className={hero ? 'text-lg font-semibold tracking-tight' : 'text-sm font-medium text-[var(--solis-text-muted)]'}>{title}</div>
      {subtitle && <p className="mt-1 text-xs text-[var(--solis-text-dim)]">{subtitle}</p>}
      <button onClick={onImport} className={`solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] text-xs font-semibold text-black ${hero ? 'mt-5 px-5 py-2 shadow-lg' : 'px-4 py-1.5'}`}>
        <Download className="h-3.5 w-3.5" /> {hero ? '打开导入中心' : '导入抽卡记录'}
      </button>
    </div>
  )
}
