import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ImagePlus } from 'lucide-react'
import { ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, WEAPON_CATALOG } from '@shared/data/wuwaCatalog'
import { buildArchiveCollection } from '@shared/engines/gachaAnalytics'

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

  const collection = useMemo(
    () => buildArchiveCollection(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  const charList = useMemo(
    () => RESONATOR_CATALOG.filter((r) => rarityFilter === 0 || r.rarity === rarityFilter),
    [rarityFilter]
  )
  const weaponList = useMemo(
    () => WEAPON_CATALOG.filter((w) => rarityFilter === 0 || w.rarity === rarityFilter),
    [rarityFilter]
  )

  const ownedCharCount = RESONATOR_CATALOG.filter((r) => collection.characters.has(r.name)).length
  const ownedWeaponCount = WEAPON_CATALOG.filter((w) => collection.weapons.has(w.name)).length

  const stagger = getStaggerContainer(appearance.motionQuality)
  const cardReveal = getCardRevealVariant(appearance.motionQuality)

  return (
    <div className="space-y-5 pb-10">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 text-xs">
          <button
            onClick={() => setCategory('characters')}
            className={`rounded-full px-3.5 py-1 font-medium transition ${
              category === 'characters'
                ? 'bg-[var(--solis-accent)] text-black font-semibold'
                : 'text-[var(--solis-text-muted)]'
            }`}
          >
            共鸣者 {ownedCharCount}/{RESONATOR_CATALOG.length}
          </button>
          <button
            onClick={() => setCategory('weapons')}
            className={`rounded-full px-3.5 py-1 font-medium transition ${
              category === 'weapons'
                ? 'bg-[var(--solis-accent)] text-black font-semibold'
                : 'text-[var(--solis-text-muted)]'
            }`}
          >
            武器 {ownedWeaponCount}/{WEAPON_CATALOG.length}
          </button>
        </div>

        <div className="flex gap-1.5 text-xs">
          {([0, 5, 4] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRarityFilter(r)}
              className={`rounded-full px-3 py-1 transition ${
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
          key="chars"
          variants={stagger}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
        >
          {charList.map((r) => {
            const owned = collection.characters.get(r.name)
            const elem = ELEMENT_LABELS[r.element]
            const chain = owned ? Math.min(6, owned.count - 1) : -1
            const visual = resolveResonatorVisual(r.id, resonatorArtMap, skinEnabledMap)
            return (
              <motion.div
                key={r.id}
                variants={cardReveal}
                onClick={() => {
                  setSelectedResonatorId(r.id)
                  setActiveTab('echo')
                }}
                className={`solis-card group cursor-pointer overflow-hidden hover:-translate-y-1 ${
                  owned ? '' : 'opacity-65 hover:opacity-100'
                }`}
              >
                <div
                  className="relative aspect-[3/4] w-full overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 50% 38%, ${elem?.color ?? r.accentColor}34 0%, transparent 74%)`
                  }}
                >
                  {visual.splashSrc && (
                    <img
                      src={visual.splashSrc}
                      alt={r.name}
                      loading="lazy"
                      className={`h-full w-full transition-transform duration-500 group-hover:scale-105 ${
                        visual.isTransparentCutout
                          ? 'object-contain object-bottom pt-2 drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)]'
                          : 'object-cover object-top'
                      }`}
                    />
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full text-black shadow"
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
                        className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--solis-accent)] opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:bg-[var(--solis-accent)] hover:text-black"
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
                    title="Pixiv / 换图"
                    className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:text-[var(--solis-accent)]"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                  </button>

                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between">
                    <div className="text-base font-bold text-white drop-shadow">{r.name}</div>
                    {owned && (
                      <span className="font-mono-num rounded-full bg-[var(--solis-accent)]/90 px-2 py-0.5 text-[10px] font-bold text-black">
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
          key="weapons"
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
                className={`solis-card p-4 ${owned ? '' : 'opacity-45'}`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-num text-[var(--solis-accent)]">{w.rarity}★</span>
                  {owned && (
                    <span className="font-mono-num text-[11px] text-[var(--solis-secondary)]">
                      R{Math.min(5, owned.count)}
                    </span>
                  )}
                </div>
                <div className="mt-2 truncate text-sm font-semibold">{w.name}</div>
                <div className="mt-1 font-mono-num text-[11px] text-[var(--solis-text-dim)]">
                  {w.substatValue}%
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      )}
    </div>
  )
}
