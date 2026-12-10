import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Search } from 'lucide-react'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { BANNER_LABELS } from '@shared/data/wuwaCatalog'
import { sortRecordsChronologically } from '@shared/engines/gachaAnalytics'
import type { BannerType } from '@shared/types/domain'

export function LogView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const [bannerFilter, setBannerFilter] = useState<'all' | BannerType>('all')
  const [rarityFilter, setRarityFilter] = useState<0 | 3 | 4 | 5>(0)
  const [searchText, setSearchText] = useState('')

  const enrichedRows = useMemo(() => {
    const ordered = sortRecordsChronologically(activeProfile?.records ?? [])
    const pityMap = new Map<BannerType, number>()
    return ordered
      .map((rec, idx) => {
        const nextPity = (pityMap.get(rec.cardPoolType) ?? 0) + 1
        const pityAtPull = nextPity
        pityMap.set(rec.cardPoolType, rec.qualityLevel === 5 ? 0 : nextPity)
        return { record: rec, seq: idx + 1, pityAtPull }
      })
      .reverse()
  }, [activeProfile?.records])

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return enrichedRows.filter((row) => {
      if (bannerFilter !== 'all' && row.record.cardPoolType !== bannerFilter) return false
      if (rarityFilter !== 0 && row.record.qualityLevel !== rarityFilter) return false
      if (q && !row.record.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [enrichedRows, bannerFilter, rarityFilter, searchText])

  const scrollParentRef = useRef<HTMLDivElement | null>(null)
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 46,
    overscan: 12
  })

  return (
    <div className="flex h-full flex-col gap-4 pb-8">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">唤取流水</span>
          <span className="font-mono-num text-xs text-[var(--solis-text-dim)]">
            {filtered.length.toLocaleString()} 条
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--solis-text-dim)]" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜索..."
              className="w-40 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[var(--solis-accent)]"
            />
          </div>

          <div className="flex gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 text-xs">
            {([0, 5, 4, 3] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRarityFilter(r)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] transition ${
                  rarityFilter === r
                    ? 'bg-[var(--solis-accent)] text-black font-semibold'
                    : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                }`}
              >
                {r === 0 ? '全部' : `${r}★`}
              </button>
            ))}
          </div>

          <select
            value={bannerFilter}
            onChange={(e) => setBannerFilter(e.target.value as 'all' | BannerType)}
            className="rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-1.5 text-xs outline-none focus:border-[var(--solis-accent)]"
          >
            <option value="all">全部卡池</option>
            {Object.entries(BANNER_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="solis-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="grid grid-cols-12 border-b border-[var(--solis-border-subtle)] bg-black/20 px-5 py-3 text-xs font-medium text-[var(--solis-text-muted)]">
          <div className="col-span-1">#</div>
          <div className="col-span-4">名称</div>
          <div className="col-span-1">星级</div>
          <div className="col-span-2">卡池</div>
          <div className="col-span-1 text-right">抽数</div>
          <div className="col-span-3 text-right">时间</div>
        </div>

        <div ref={scrollParentRef} className="min-h-0 flex-1 overflow-y-auto">
          <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const item = filtered[vRow.index]
              const rec = item.record
              const rarityColor =
                rec.qualityLevel === 5
                  ? 'text-[var(--solis-accent)] font-semibold'
                  : rec.qualityLevel === 4
                    ? 'text-purple-300'
                    : 'text-[var(--solis-text-muted)]'

              return (
                <div
                  key={rec.id}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`
                  }}
                  className={`grid grid-cols-12 items-center border-b border-[var(--solis-border-subtle)]/40 px-5 text-xs transition hover:bg-white/[0.04] ${
                    rec.qualityLevel === 5 ? 'bg-[var(--solis-accent-soft)]/50' : ''
                  }`}
                >
                  <div className="col-span-1 font-mono-num text-[11px] text-[var(--solis-text-dim)]">
                    {item.seq}
                  </div>
                  <div className={`col-span-4 truncate ${rarityColor}`}>{rec.name}</div>
                  <div className={`col-span-1 font-mono-num ${rarityColor}`}>
                    {rec.qualityLevel}★
                  </div>
                  <div className="col-span-2 truncate text-[var(--solis-text-muted)]">
                    {BANNER_LABELS[rec.cardPoolType].replace('唤取', '')}
                  </div>
                  <div className="col-span-1 text-right font-mono-num">
                    {rec.qualityLevel === 5 ? (
                      <span className="font-bold text-[var(--solis-accent)]">{item.pityAtPull}</span>
                    ) : (
                      <span className="text-[var(--solis-text-dim)]">{item.pityAtPull}</span>
                    )}
                  </div>
                  <div className="col-span-3 text-right font-mono-num text-[11px] text-[var(--solis-text-dim)]">
                    {rec.time}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
