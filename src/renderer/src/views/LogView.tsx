import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Search, X } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { BANNER_LABELS, getResonatorByName } from '@shared/data/wuwaCatalog'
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
  const activeUid = useSolisStore((s) => s.activeProfile?.uid)
  const records = useSolisStore((s) => s.activeProfile?.records)
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)

  const [banner, setBanner] = useState<'all' | BannerType>('all')
  const [rarity, setRarity] = useState<0 | 3 | 4 | 5>(0)
  const [query, setQuery] = useState('')
  const isLight = themeId === 'daybreak-light'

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
    estimateSize: () => 48,
    overscan: 14
  })

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    virtualizer.scrollToOffset(0)
  }, [banner, rarity, query, activeUid, filtered.length, virtualizer])

  const reset = () => {
    setBanner('all')
    setRarity(0)
    setQuery('')
  }

  return (
    <div className="flex h-full flex-col gap-4 pb-8 xl:pr-6">
      <div className="ww-panel ww-ticks flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="ww-title text-sm font-semibold text-[var(--ww-paper,var(--solis-text))]">唤取流水</span>
          <span className="ww-num text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
            {filtered.length.toLocaleString()}
            {hasFilter && ` / ${rows.length.toLocaleString()}`} 条
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--ww-paper-faint,var(--solis-text-dim))]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称..."
              className="w-44 rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] py-1.5 pl-8 pr-7 text-xs text-[var(--ww-paper,var(--solis-text))] outline-none transition placeholder:text-[var(--ww-paper-faint,var(--solis-text-dim))] focus:border-[var(--ww-element,var(--solis-accent))]"
            />
            {query && (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-2 text-[var(--ww-paper-faint,var(--solis-text-dim))] hover:text-[var(--ww-paper,var(--solis-text))]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <SegmentedPills items={RARITY_PILLS} value={rarity} onChange={setRarity} compact />
          <select
            value={banner}
            onChange={(e) => setBanner(e.target.value as 'all' | BannerType)}
            className="rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3 py-1.5 text-xs text-[var(--ww-paper,var(--solis-text))] outline-none focus:border-[var(--ww-element,var(--solis-accent))]"
          >
            <option value="all">全部卡池</option>
            {Object.entries(BANNER_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          {hasFilter && (
            <button type="button" onClick={reset} className="ww-btn ww-btn--ghost px-2.5 py-1 text-[11px]">
              重置
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyImportCard title="暂无唤取流水" onImport={() => setImportModalOpen(true)} />
      ) : (
        <div className="ww-panel--flat flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid grid-cols-12 border-b border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)]/90 px-5 py-3 text-[11px] font-medium tracking-wide text-[var(--ww-paper-dim,var(--solis-text-muted))]">
            <div className="col-span-1">#</div>
            <div className="col-span-4">名称</div>
            <div className="col-span-1">星级</div>
            <div className="col-span-2">卡池</div>
            <div className="col-span-1 text-right">水位</div>
            <div className="col-span-3 text-right">时间</div>
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-12">
              <span className="text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">无匹配记录</span>
              <button type="button" onClick={reset} className="ww-btn px-3.5 py-1 text-xs">
                清除筛选
              </button>
            </div>
          ) : (
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vRow) => {
                  const rowData = filtered[vRow.index]
                  if (!rowData) return null
                  const { record: rec, seq, pity } = rowData
                  const isFive = rec.qualityLevel === 5
                  const isFour = rec.qualityLevel === 4
                  const vis = isFive ? resolveResonatorVisual(rec.name, artMap, skinMap) : null
                  const matchedResonator = isFive ? getResonatorByName(rec.name) : undefined
                  const rowTint = isFive
                    ? 'ww-rarity-5 bg-[linear-gradient(90deg,rgba(232,199,123,0.16)_0%,rgba(232,199,123,0.03)_52%,transparent_100%)] border-l-2 border-l-[var(--ww-gold,#e8c77b)]'
                    : isFour
                      ? 'ww-rarity-4 bg-[linear-gradient(90deg,rgba(180,140,255,0.1)_0%,rgba(180,140,255,0.015)_45%,transparent_100%)] border-l-2 border-l-[var(--ww-violet,#b48cff)]/70'
                      : 'border-l-2 border-l-transparent'
                  const nameCls = isFive
                    ? isLight
                      ? 'font-semibold text-[#92400e]'
                      : 'font-semibold text-[var(--ww-gold,#e8c77b)]'
                    : isFour
                      ? isLight
                        ? 'font-medium text-[#6d28d9]'
                        : 'font-medium text-[var(--ww-violet,#b48cff)]'
                      : 'text-[var(--ww-paper-dim,var(--solis-text-muted))]'

                  return (
                    <div
                      key={rec.id}
                      onClick={matchedResonator ? () => setFocusResonatorId(matchedResonator.id) : undefined}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`
                      }}
                      className={`grid grid-cols-12 items-center border-b border-[var(--ww-panel-border)]/60 px-5 text-xs transition-colors hover:bg-[var(--ww-ink-3)]/35 ${rowTint} ${
                        matchedResonator ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="ww-num col-span-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                        {seq}
                      </div>
                      <div className={`col-span-4 flex items-center gap-2 truncate ${nameCls}`}>
                        {vis?.avatarSrc && (
                          <img
                            src={vis.avatarSrc}
                            alt={rec.name}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none'
                            }}
                            className="h-6 w-6 shrink-0 rounded-full object-cover object-top ring-1 ring-[rgba(232,199,123,0.42)]"
                          />
                        )}
                        <span className="truncate">{rec.name}</span>
                        {isFive && <span className="ww-seal shrink-0">五星</span>}
                      </div>
                      <div className={`ww-num col-span-1 ${nameCls}`}>{rec.qualityLevel}★</div>
                      <div className="col-span-2 truncate text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                        {(BANNER_LABELS[rec.cardPoolType] ?? rec.cardPoolType).replace('唤取', '')}
                      </div>
                      <div className="ww-num col-span-1 text-right">
                        {isFive ? (
                          <span className="font-bold" style={{ color: getPityColor(pity, isLight) }}>
                            {pity}
                          </span>
                        ) : (
                          <span className="text-[var(--ww-paper-faint,var(--solis-text-dim))]">{pity}</span>
                        )}
                      </div>
                      <div className="ww-num col-span-3 text-right text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                        {rec.time}
                      </div>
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
