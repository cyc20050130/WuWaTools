import { memo, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ImagePlus } from 'lucide-react'
import { ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, WEAPON_CATALOG } from '@shared/data/wuwaCatalog'
import { buildArchiveCollection } from '@shared/engines/gachaAnalytics'
import type { ResonatorArtMap, ResonatorMeta, WuWaElement } from '@shared/types/domain'
import { SegmentedPills } from './viewHelpers'

const ELEMENTS: WuWaElement[] = ['aero', 'spectro', 'havoc', 'fusion', 'glacio', 'electro']
const RARITY_PILLS = [{ id: 0 as const, label: '全部' }, { id: 5 as const, label: '5★' }, { id: 4 as const, label: '4★' }]

const ResonatorCard = memo(function ResonatorCard({
  r, owned, chain, artMap, skinMap, cardReveal, onOpenEcho, onToggleSkin, onOpenGallery
}: {
  r: ResonatorMeta; owned: boolean; chain: number; artMap: ResonatorArtMap; skinMap: Record<string, boolean>
  cardReveal: ReturnType<typeof getCardRevealVariant>; onOpenEcho: (id: string) => void
  onToggleSkin: (id: string) => void; onOpenGallery: (id: string) => void
}) {
  const elem = ELEMENT_LABELS[r.element]
  const vis = resolveResonatorVisual(r.id, artMap, skinMap)
  return (
    <motion.div
      variants={cardReveal}
      onClick={() => onOpenEcho(r.id)}
      className={`solis-card group cursor-pointer overflow-hidden transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_20px_44px_-12px_rgba(0,0,0,0.55)] ${owned ? '' : 'opacity-65 hover:opacity-100'}`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden" style={{ background: `radial-gradient(circle at 50% 34%, ${elem?.color ?? r.accentColor}30 0%, transparent 72%)` }}>
        {vis.splashSrc && (
          <img src={vis.splashSrc} alt={r.name} loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/92 via-black/45 to-transparent" />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10 transition group-hover:ring-white/25" />

        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full text-black shadow-md" style={{ backgroundColor: elem?.color ?? '#34d399' }}>
            <ElementSigil element={r.element} className="h-3.5 w-3.5" />
          </span>
          {vis.altSkin && !vis.isCustom && (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleSkin(r.id) }}
              className="rounded-full border border-white/15 bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--solis-accent)] opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:bg-[var(--solis-accent)] hover:text-black"
            >
              {vis.altSkin.active ? '原皮' : vis.altSkin.tag}
            </button>
          )}
        </div>

        <button
          onClick={(e) => { e.stopPropagation(); onOpenGallery(r.id) }}
          title="画廊 / 换图"
          className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]"
        >
          <ImagePlus className="h-3.5 w-3.5" />
        </button>

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-base font-bold tracking-tight text-white drop-shadow">{r.name}</div>
            <div className="mt-0.5 text-[10px] text-white/60">{r.rarity}★ · {elem?.label}</div>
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
})

export function ArchiveView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)

  const [category, setCategory] = useState<'characters' | 'weapons'>('characters')
  const [rarity, setRarity] = useState<0 | 5 | 4>(0)
  const [element, setElement] = useState<'all' | WuWaElement>('all')

  const collection = useMemo(() => buildArchiveCollection(activeProfile?.records ?? []), [activeProfile?.records])
  const kuroOwned = useMemo(() => {
    const map = new Map<string, number>()
    for (const [id, b] of Object.entries(activeProfile?.builds ?? {}))
      if (b && (b.equippedEchoIds?.some(Boolean) || b.level > 0 || b.resonanceChain > 0))
        map.set(id, Math.max(0, Math.min(6, b.resonanceChain ?? 0)))
    for (const e of activeProfile?.echoInventory ?? []) if (e.equippedBy && !map.has(e.equippedBy)) map.set(e.equippedBy, 0)
    for (const sr of activeProfile?.syncedResonators ?? []) {
      const c = Math.max(0, Math.min(6, sr.chain ?? 0))
      if (sr.id) map.set(sr.id, c)
      if (sr.name) map.set(sr.name, c)
    }
    return map
  }, [activeProfile?.builds, activeProfile?.echoInventory, activeProfile?.syncedResonators])

  const charList = useMemo(
    () => RESONATOR_CATALOG.filter((r) => (rarity === 0 || r.rarity === rarity) && (element === 'all' || r.element === element)),
    [rarity, element]
  )
  const weaponList = useMemo(() => WEAPON_CATALOG.filter((w) => rarity === 0 || w.rarity === rarity), [rarity])
  const ownedChars = useMemo(
    () => RESONATOR_CATALOG.filter((r) => collection.characters.has(r.name) || kuroOwned.has(r.id) || kuroOwned.has(r.name)).length,
    [collection.characters, kuroOwned]
  )
  const ownedWeapons = useMemo(() => WEAPON_CATALOG.filter((w) => collection.weapons.has(w.name)).length, [collection.weapons])

  const stagger = useMemo(() => getStaggerContainer(motionQuality), [motionQuality])
  const reveal = useMemo(() => getCardRevealVariant(motionQuality), [motionQuality])

  return (
    <div className="space-y-5 pb-10">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedPills
            value={category}
            onChange={setCategory}
            items={[
              { id: 'characters' as const, label: `共鸣者 ${ownedChars}/${RESONATOR_CATALOG.length}` },
              { id: 'weapons' as const, label: `武器 ${ownedWeapons}/${WEAPON_CATALOG.length}` }
            ]}
          />
          {category === 'characters' && (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <button
                onClick={() => setElement('all')}
                className={`rounded-full px-2.5 py-1 transition ${element === 'all' ? 'border border-[var(--solis-border)] bg-white/10 font-semibold text-[var(--solis-text)]' : 'text-[var(--solis-text-muted)] hover:bg-white/5'}`}
              >
                全属性
              </button>
              {ELEMENTS.map((el) => {
                const info = ELEMENT_LABELS[el]
                const active = element === el
                return (
                  <button
                    key={el}
                    onClick={() => setElement(active ? 'all' : el)}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 transition ${active ? 'font-semibold text-black shadow-sm' : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'}`}
                    style={active ? { backgroundColor: info.color } : undefined}
                  >
                    <span style={!active ? { color: info.color } : undefined}><ElementSigil element={el} className="h-3.5 w-3.5" /></span>
                    <span>{info.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <SegmentedPills items={RARITY_PILLS} value={rarity} onChange={setRarity} variant="soft" />
      </div>

      {category === 'characters' ? (
        <motion.div key={`c_${element}_${rarity}`} variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {charList.map((r) => {
            const gacha = collection.characters.get(r.name)
            const kuro = kuroOwned.get(r.id) ?? kuroOwned.get(r.name)
            return (
              <ResonatorCard
                key={r.id}
                r={r}
                owned={Boolean(gacha || kuro !== undefined)}
                chain={gacha ? Math.min(6, gacha.count - 1) : (kuro ?? -1)}
                artMap={artMap}
                skinMap={skinMap}
                cardReveal={reveal}
                onOpenEcho={(id) => { setSelectedResonatorId(id); setActiveTab('echo') }}
                onToggleSkin={toggleSkin}
                onOpenGallery={(id) => setArtGalleryModal(true, id)}
              />
            )
          })}
        </motion.div>
      ) : (
        <motion.div key={`w_${rarity}`} variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {weaponList.map((w) => {
            const owned = collection.weapons.get(w.name)
            return (
              <motion.div key={w.id} variants={reveal} className={`solis-card p-4 transition hover:-translate-y-0.5 ${owned ? '' : 'opacity-45 hover:opacity-80'}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-mono-num tabular-nums ${w.rarity === 5 ? 'text-[var(--solis-accent)]' : 'text-purple-300'}`}>{w.rarity}★</span>
                  {owned && <span className="font-mono-num rounded-full bg-[var(--solis-secondary)]/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--solis-secondary)]">R{Math.min(5, owned.count)}</span>}
                </div>
                <div className="mt-2.5 truncate text-sm font-semibold">{w.name}</div>
                <div className="mt-1 font-mono-num text-[11px] tabular-nums text-[var(--solis-text-dim)]">+{w.substatValue}%</div>
              </motion.div>
            )
          })}
        </motion.div>
      )}
    </div>
  )
}
