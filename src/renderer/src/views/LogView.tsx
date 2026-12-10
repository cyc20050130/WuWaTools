import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Search, X } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { BANNER_LABELS } from '@shared/data/wuwaCatalog'
import { sortRecordsChronologically } from '@shared/engines/gachaAnalytics'
import type { BannerType } from '@shared/types/domain'
import { EmptyImportCard, SegmentedPills, getPityColor } from './viewHelpers'

const RARITY_PILLS = [
  { id: 0 as const, label: '全部' },
  { id: 5 as const, label: '5★' },
  { id: 4 as const, label: '4★' },
  { id: 3 as const, label: '3★' }
]

export function LogView() {
  const records = useSolisStore((s) => s.activeProfile?.records)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)

  const [banner, setBanner] = useState<'all' | BannerType>('all')
  const [rarity, setRarity] = useState<0 | 3 | 4 | 5>(0)
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const ordered = sortRecordsChronologically(records ?? [])
    const pityMap = new Map<BannerType, number>()
    const out = new Array<{ record: (typeof ordered)[number]; seq: number; pity: number }>(ordered.length)
    for (let i = 0; i < ordered.length; i++) {
      const rec = ordered[i]
      const pity = (pityMap.get(rec.cardPoolType) ?? 0) + 1
      pityMap.set(rec.cardPoolType, rec.qualityLevel === 5 ? 0 : pity)
      out[ordered.length - 1 - i] = { record: rec, seq: i + 1, pity }
    }
    return out
  }, [records])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (banner === 'all' && rarity === 0 && !q) return rows
    return rows.filter(
      (r) =>
        (banner === 'all' || r.record.cardPoolType === banner) &&
        (rarity === 0 || r.record.qualityLevel === rarity) &&
        (!q || r.record.name.toLowerCase().includes(q))
    )
  }, [rows, banner, rarity, query])

  const hasFilter = banner !== 'all' || rarity !== 0 || query.trim().length > 0
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 46,
    overscan: 14
  })

  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }) }, [banner, rarity, query])
  const reset = () => { setBanner('all'); setRarity(0); setQuery('') }

  return (
    <div className="flex h-full flex-col gap-4 pb-8">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">唤取流水</span>
          <span className="font-mono-num text-xs tabular-nums text-[var(--solis-text-dim)]">
            {filtered.length.toLocaleString()}{hasFilter && ` / ${rows.length.toLocaleString()}`} 条
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--solis-text-dim)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称..."
              className="w-44 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 py-1.5 pl-8 pr-7 text-xs outline-none transition focus:border-[var(--solis-accent)]"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-2.5 top-2 text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <SegmentedPills items={RARITY_PILLS} value={rarity} onChange={setRarity} compact />
          <select
            value={banner}
            onChange={(e) => setBanner(e.target.value as 'all' | BannerType)}
            className="rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-1.5 text-xs outline-none focus:border-[var(--solis-accent)]"
          >
            <option value="all">全部卡池</option>
            {Object.entries(BANNER_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          {hasFilter && (
            <button onClick={reset} className="rounded-full border border-[var(--solis-border-subtle)] px-2.5 py-1 text-[11px] text-[var(--solis-text-muted)] transition hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]">
              重置
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyImportCard title="暂无唤取流水" onImport={() => setImportModalOpen(true)} />
      ) : (
        <div className="solis-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid grid-cols-12 border-b border-[var(--solis-border-subtle)] bg-black/20 px-5 py-3 text-xs font-medium text-[var(--solis-text-muted)]">
            <div className="col-span-1">#</div>
            <div className="col-span-4">名称</div>
            <div className="col-span-1">星级</div>
            <div className="col-span-2">卡池</div>
            <div className="col-span-1 text-right">水位</div>
            <div className="col-span-3 text-right">时间</div>
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-12">
              <span className="text-xs text-[var(--solis-text-dim)]">无匹配记录</span>
              <button onClick={reset} className="rounded-full border border-[var(--solis-border)] px-3.5 py-1 text-xs text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]">
                清除筛选
              </button>
            </div>
          ) : (
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vRow) => {
                  const { record: rec, seq, pity } = filtered[vRow.index]
                  const isFive = rec.qualityLevel === 5
                  const vis = isFive ? resolveResonatorVisual(rec.name, artMap, skinMap) : null
                  const cls = isFive ? 'text-[var(--solis-accent)] font-semibold' : rec.qualityLevel === 4 ? 'text-purple-300' : 'text-[var(--solis-text-muted)]'
                  return (
                    <div
                      key={rec.id}
                      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: `${vRow.size}px`, transform: `translateY(${vRow.start}px)` }}
                      className={`grid grid-cols-12 items-center border-b border-[var(--solis-border-subtle)]/40 px-5 text-xs transition hover:bg-white/[0.04] ${isFive ? 'bg-[var(--solis-accent-soft)]/45' : ''}`}
                    >
                      <div className="col-span-1 font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">{seq}</div>
                      <div className={`col-span-4 flex items-center gap-2 truncate ${cls}`}>
                        {vis?.avatarSrc && <img src={vis.avatarSrc} alt={rec.name} className="h-5 w-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/15" />}
                        <span className="truncate">{rec.name}</span>
                      </div>
                      <div className={`col-span-1 font-mono-num tabular-nums ${cls}`}>{rec.qualityLevel}★</div>
                      <div className="col-span-2 truncate text-[var(--solis-text-muted)]">
                        {(BANNER_LABELS[rec.cardPoolType] ?? rec.cardPoolType).replace('唤取', '')}
                      </div>
                      <div className="col-span-1 text-right font-mono-num tabular-nums">
                        {isFive ? <span className="font-bold" style={{ color: getPityColor(pity) }}>{pity}</span> : <span className="text-[var(--solis-text-dim)]">{pity}</span>}
                      </div>
                      <div className="col-span-3 text-right font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">{rec.time}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
