import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Download, Search, X } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { BANNER_LABELS } from '@shared/data/wuwaCatalog'
import { sortRecordsChronologically } from '@shared/engines/gachaAnalytics'
import type { BannerType } from '@shared/types/domain'

function getPityColor(pity: number): string {
  if (pity <= 35) return '#34d399'
  if (pity <= 65) return '#e8c77b'
  return '#fb7185'
}

export function LogView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)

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

  const hasActiveFilter =
    bannerFilter !== 'all' || rarityFilter !== 0 || searchText.trim().length > 0

  const scrollParentRef = useRef<HTMLDivElement | null>(null)
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 46,
    overscan: 14
  })

  // 筛选条件变化时自动回到列表顶部
  useEffect(() => {
    scrollParentRef.current?.scrollTo({ top: 0 })
  }, [bannerFilter, rarityFilter, searchText])

  const resetFilters = () => {
    setBannerFilter('all')
    setRarityFilter(0)
    setSearchText('')
  }

  return (
    <div className="flex h-full flex-col gap-4 pb-8">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">唤取流水</span>
          <span className="font-mono-num text-xs tabular-nums text-[var(--solis-text-dim)]">
            {filtered.length.toLocaleString()}
            {hasActiveFilter && ` / ${enrichedRows.length.toLocaleString()}`} 条
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--solis-text-dim)]" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜索名称..."
              className="w-44 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 py-1.5 pl-8 pr-7 text-xs outline-none transition focus:border-[var(--solis-accent)]"
            />
            {searchText && (
              <button
                onClick={() => setSearchText('')}
                className="absolute right-2.5 top-2 text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 text-xs">
            {([0, 5, 4, 3] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRarityFilter(r)}
                className={`rounded-full px-2.5 py-0.5 font-mono-num text-[11px] tabular-nums transition ${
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

          {hasActiveFilter && (
            <button
              onClick={resetFilters}
              className="rounded-full border border-[var(--solis-border-subtle)] px-2.5 py-1 text-[11px] text-[var(--solis-text-muted)] transition hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]"
            >
              重置
            </button>
          )}
        </div>
      </div>

      <div className="solis-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="grid grid-cols-12 border-b border-[var(--solis-border-subtle)] bg-black/20 px-5 py-3 text-xs font-medium text-[var(--solis-text-muted)]">
          <div className="col-span-1">#</div>
          <div className="col-span-4">名称</div>
          <div className="col-span-1">星级</div>
          <div className="col-span-2">卡池</div>
          <div className="col-span-1 text-right">水位</div>
          <div className="col-span-3 text-right">时间</div>
        </div>

        {enrichedRows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
            <span className="text-xs text-[var(--solis-text-dim)]">暂无唤取流水</span>
            <button
              onClick={() => setImportModalOpen(true)}
              className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-1.5 text-xs font-semibold text-black"
            >
              <Download className="h-3.5 w-3.5" /> 导入抽卡记录
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-12 text-center">
            <span className="text-xs text-[var(--solis-text-dim)]">无匹配记录</span>
            <button
              onClick={resetFilters}
              className="rounded-full border border-[var(--solis-border)] px-3.5 py-1 text-xs text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]"
            >
              清除筛选
            </button>
          </div>
        ) : (
          <div ref={scrollParentRef} className="min-h-0 flex-1 overflow-y-auto">
            <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const item = filtered[vRow.index]
                const rec = item.record
                const isFive = rec.qualityLevel === 5
                const vis = isFive
                  ? resolveResonatorVisual(rec.name, resonatorArtMap, skinEnabledMap)
                  : null
                const rarityColor = isFive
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
                      isFive ? 'bg-[var(--solis-accent-soft)]/45' : ''
                    }`}
                  >
                    <div className="col-span-1 font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">
                      {item.seq}
                    </div>
                    <div className={`col-span-4 flex items-center gap-2 truncate ${rarityColor}`}>
                      {vis?.avatarSrc && (
                        <img
                          src={vis.avatarSrc}
                          alt={rec.name}
                          className="h-5 w-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/15"
                        />
                      )}
                      <span className="truncate">{rec.name}</span>
                    </div>
                    <div className={`col-span-1 font-mono-num tabular-nums ${rarityColor}`}>
                      {rec.qualityLevel}★
                    </div>
                    <div className="col-span-2 truncate text-[var(--solis-text-muted)]">
                      {(BANNER_LABELS[rec.cardPoolType] ?? rec.cardPoolType).replace('唤取', '')}
                    </div>
                    <div className="col-span-1 text-right font-mono-num tabular-nums">
                      {isFive ? (
                        <span
                          className="font-bold"
                          style={{ color: getPityColor(item.pityAtPull) }}
                        >
                          {item.pityAtPull}
                        </span>
                      ) : (
                        <span className="text-[var(--solis-text-dim)]">{item.pityAtPull}</span>
                      )}
                    </div>
                    <div className="col-span-3 text-right font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">
                      {rec.time}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
