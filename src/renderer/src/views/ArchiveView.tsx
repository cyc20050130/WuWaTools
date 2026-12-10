import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ImagePlus } from 'lucide-react'
import { ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, WEAPON_CATALOG } from '@shared/data/wuwaCatalog'
import { buildArchiveCollection } from '@shared/engines/gachaAnalytics'
import type { WuWaElement } from '@shared/types/domain'

const ELEMENTS: WuWaElement[] = ['aero', 'spectro', 'havoc', 'fusion', 'glacio', 'electro']

export function ArchiveView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleResonatorSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)

  const [category, setCategory] = useState<'characters' | 'weapons'>('characters')
  const [rarityFilter, setRarityFilter] = useState<0 | 5 | 4>(0)
  const [elementFilter, setElementFilter] = useState<'all' | WuWaElement>('all')

  const collection = useMemo(
    () => buildArchiveCollection(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  // 合并库街区同步的角色/声骸归属，即使尚未导入抽卡记录也能点亮已拥有角色
  const kuroOwnedResonators = useMemo(() => {
    const map = new Map<string, { chain: number }>()
    const builds = activeProfile?.builds ?? {}
    for (const [resId, build] of Object.entries(builds)) {
      if (build && (build.equippedEchoIds?.some(Boolean) || build.level > 0 || build.resonanceChain > 0)) {
        map.set(resId, { chain: Math.max(0, Math.min(6, build.resonanceChain ?? 0)) })
      }
    }
    for (const echo of activeProfile?.echoInventory ?? []) {
      if (echo.equippedBy && !map.has(echo.equippedBy)) {
        map.set(echo.equippedBy, { chain: 0 })
      }
    }
    const maybeSynced = (
      activeProfile as {
        syncedResonators?: Array<{ id?: string; name?: string; chain?: number }>
      } | null
    )?.syncedResonators
    if (Array.isArray(maybeSynced)) {
      for (const sr of maybeSynced) {
        const chain = Math.max(0, Math.min(6, sr.chain ?? 0))
        if (sr.id) map.set(sr.id, { chain })
        if (sr.name) map.set(sr.name, { chain })
      }
    }
    return map
  }, [activeProfile])

  const charList = useMemo(
    () =>
      RESONATOR_CATALOG.filter((r) => {
        if (rarityFilter !== 0 && r.rarity !== rarityFilter) return false
        if (elementFilter !== 'all' && r.element !== elementFilter) return false
        return true
      }),
    [rarityFilter, elementFilter]
  )

  const weaponList = useMemo(
    () => WEAPON_CATALOG.filter((w) => rarityFilter === 0 || w.rarity === rarityFilter),
    [rarityFilter]
  )

  const ownedCharCount = RESONATOR_CATALOG.filter(
    (r) =>
      collection.characters.has(r.name) ||
      kuroOwnedResonators.has(r.id) ||
      kuroOwnedResonators.has(r.name)
  ).length
  const ownedWeaponCount = WEAPON_CATALOG.filter((w) => collection.weapons.has(w.name)).length

  const stagger = getStaggerContainer(appearance.motionQuality)
  const cardReveal = getCardRevealVariant(appearance.motionQuality)

  return (
    <div className="space-y-5 pb-10">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 text-xs">
            <button
              onClick={() => setCategory('characters')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                category === 'characters'
                  ? 'bg-[var(--solis-accent)] text-black font-semibold'
                  : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
              }`}
            >
              共鸣者{' '}
              <span className="font-mono-num tabular-nums">
                {ownedCharCount}/{RESONATOR_CATALOG.length}
              </span>
            </button>
            <button
              onClick={() => setCategory('weapons')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                category === 'weapons'
                  ? 'bg-[var(--solis-accent)] text-black font-semibold'
                  : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
              }`}
            >
              武器{' '}
              <span className="font-mono-num tabular-nums">
                {ownedWeaponCount}/{WEAPON_CATALOG.length}
              </span>
            </button>
          </div>

          {category === 'characters' && (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <button
                onClick={() => setElementFilter('all')}
                className={`rounded-full px-2.5 py-1 transition ${
                  elementFilter === 'all'
                    ? 'border border-[var(--solis-border)] bg-white/10 font-semibold text-[var(--solis-text)]'
                    : 'text-[var(--solis-text-muted)] hover:bg-white/5'
                }`}
              >
                全属性
              </button>
              {ELEMENTS.map((el) => {
                const info = ELEMENT_LABELS[el]
                const active = elementFilter === el
                return (
                  <button
                    key={el}
                    onClick={() => setElementFilter(active ? 'all' : el)}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      active
                        ? 'font-semibold text-black shadow-sm'
                        : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'
                    }`}
                    style={active ? { backgroundColor: info.color } : undefined}
                  >
                    <span style={!active ? { color: info.color } : undefined}>
                      <ElementSigil element={el} className="h-3.5 w-3.5" />
                    </span>
                    <span>{info.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex gap-1 text-xs">
          {([0, 5, 4] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRarityFilter(r)}
              className={`rounded-full px-3 py-1 font-mono-num tabular-nums transition ${
                rarityFilter === r
                  ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] font-semibold text-[var(--solis-accent)]'
                  : 'text-[var(--solis-text-muted)] hover:bg-white/5'
              }`}
            >
              {r === 0 ? '全部' : `${r}★`}
            </button>
          ))}
        </div>
      </div>

      {category === 'characters' ? (
        <motion.div
          key={`chars_${elementFilter}_${rarityFilter}`}
          variants={stagger}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
        >
          {charList.map((r) => {
            const gachaOwned = collection.characters.get(r.name)
            const kuroOwned = kuroOwnedResonators.get(r.id) ?? kuroOwnedResonators.get(r.name)
            const owned = Boolean(gachaOwned || kuroOwned)
            const elem = ELEMENT_LABELS[r.element]
            const chain = gachaOwned
              ? Math.min(6, gachaOwned.count - 1)
              : kuroOwned
                ? kuroOwned.chain
                : -1
            const visual = resolveResonatorVisual(r.id, resonatorArtMap, skinEnabledMap)
            return (
              <motion.div
                key={r.id}
                variants={cardReveal}
                onClick={() => {
                  setSelectedResonatorId(r.id)
                  setActiveTab('echo')
                }}
                className={`solis-card group cursor-pointer overflow-hidden transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_20px_44px_-12px_rgba(0,0,0,0.55)] ${
                  owned ? '' : 'opacity-65 hover:opacity-100'
                }`}
              >
                <div
                  className="relative aspect-[3/4] w-full overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 50% 34%, ${elem?.color ?? r.accentColor}30 0%, transparent 72%)`
                  }}
                >
                  {visual.splashSrc && (
                    <img
                      src={visual.splashSrc}
                      alt={r.name}
                      loading="lazy"
                      className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/92 via-black/45 to-transparent" />
                  <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10 transition group-hover:ring-white/25" />

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full text-black shadow-md"
                      style={{ backgroundColor: elem?.color ?? '#34d399' }}
                    >
                      <ElementSigil element={r.element} className="h-3.5 w-3.5" />
                    </span>
                    {visual.altSkin && !visual.isCustom && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleResonatorSkin(r.id)
                        }}
                        className="rounded-full border border-white/15 bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--solis-accent)] opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:bg-[var(--solis-accent)] hover:text-black"
                      >
                        {visual.altSkin.active ? '原皮' : visual.altSkin.tag}
                      </button>
                    )}
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setArtGalleryModal(true, r.id)
                    }}
                    title="画廊 / 换图"
                    className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                  </button>

                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-base font-bold tracking-tight text-white drop-shadow">
                        {r.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-white/60">
                        {r.rarity}★ · {elem?.label}
                      </div>
                    </div>
                    {owned && (
                      <span className="font-mono-num shrink-0 rounded-full bg-[var(--solis-accent)]/92 px-2 py-0.5 text-[10px] font-bold tabular-nums text-black shadow">
                        {chain} 链
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      ) : (
        <motion.div
          key={`weapons_${rarityFilter}`}
          variants={stagger}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6"
        >
          {weaponList.map((w) => {
            const owned = collection.weapons.get(w.name)
            return (
              <motion.div
                key={w.id}
                variants={cardReveal}
                className={`solis-card p-4 transition hover:-translate-y-0.5 ${
                  owned ? '' : 'opacity-45 hover:opacity-80'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-mono-num tabular-nums ${
                      w.rarity === 5 ? 'text-[var(--solis-accent)]' : 'text-purple-300'
                    }`}
                  >
                    {w.rarity}★
                  </span>
                  {owned && (
                    <span className="font-mono-num rounded-full bg-[var(--solis-secondary)]/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--solis-secondary)]">
                      R{Math.min(5, owned.count)}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 truncate text-sm font-semibold">{w.name}</div>
                <div className="mt-1 font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">
                  +{w.substatValue}%
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      )}
    </div>
  )
}
