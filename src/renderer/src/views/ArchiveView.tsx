import { memo, useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ImagePlus, SlidersHorizontal } from 'lucide-react'
import { CinnabarSeal, ElementSigil, InkCloud } from '@renderer/components/wuwa/WuWaEmblems'
import { getElementColor } from '@renderer/components/wuwa/elementTheme'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, WEAPON_CATALOG } from '@shared/data/wuwaCatalog'
import { buildArchiveCollection } from '@shared/engines/gachaAnalytics'
import type { ResonatorArtMap, ResonatorMeta, WuWaElement } from '@shared/types/domain'
import { SegmentedPills } from './viewHelpers'

const ELEMENTS: WuWaElement[] = ['aero', 'spectro', 'havoc', 'fusion', 'glacio', 'electro']
const RARITY_PILLS = [
  { id: 0 as const, label: '全部' },
  { id: 5 as const, label: '5★' },
  { id: 4 as const, label: '4★' }
]

const ResonatorCard = memo(function ResonatorCard({
  r,
  owned,
  chain,
  isFocused,
  artMap,
  skinMap,
  cardReveal,
  onFocus,
  onOpenEcho,
  onToggleSkin,
  onOpenGallery
}: {
  r: ResonatorMeta
  owned: boolean
  chain: number
  isFocused: boolean
  artMap: ResonatorArtMap
  skinMap: Record<string, boolean>
  cardReveal: ReturnType<typeof getCardRevealVariant>
  onFocus: (id: string) => void
  onOpenEcho: (id: string) => void
  onToggleSkin: (id: string) => void
  onOpenGallery: (id: string) => void
}) {
  const elem = ELEMENT_LABELS[r.element]
  const elemToken = getElementColor(r.element)
  const elemColor = elemToken.hex
  const vis = resolveResonatorVisual(r.id, artMap, skinMap)
  const [imgErr, setImgErr] = useState(false)

  useEffect(() => {
    setImgErr(false)
  }, [vis.splashSrc])

  const showArt = Boolean(vis.splashSrc && !imgErr)

  return (
    <motion.div
      variants={cardReveal}
      onClick={() => onFocus(r.id)}
      style={
        isFocused
          ? {
              borderColor: `${elemColor}aa`,
              boxShadow: `0 0 0 1px ${elemColor}55, 0 18px 38px -14px ${elemColor}44`
            }
          : undefined
      }
      className={`ww-panel--flat group relative cursor-pointer overflow-hidden transition-all duration-300 hover:-translate-y-1.5 ${
        isFocused ? 'ww-glow' : ''
      } ${owned ? '' : 'opacity-65 grayscale-[22%] hover:opacity-100 hover:grayscale-0'}`}
    >
      <div
        className="relative aspect-[3/4] w-full overflow-hidden bg-[#0b0e14]"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 30%, ${elemColor}32 0%, rgba(11,14,20,0.96) 74%)`
        }}
      >
        {showArt ? (
          <img
            src={vis.splashSrc}
            alt={r.name}
            loading="lazy"
            onError={() => setImgErr(true)}
            className={`h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.045] ${
              vis.isTransparentCutout
                ? 'object-contain object-bottom pt-4 drop-shadow-[0_14px_24px_rgba(0,0,0,0.82)]'
                : 'object-cover object-top'
            }`}
          />
        ) : (
          <div className="relative flex h-full w-full flex-col items-center justify-center pb-10">
            <InkCloud className="pointer-events-none absolute inset-x-0 top-6 h-28 w-full opacity-25" />
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full border transition-transform duration-300 group-hover:scale-105"
              style={{
                borderColor: `rgba(${elemToken.rgb}, 0.42)`,
                background: `radial-gradient(circle, rgba(${elemToken.rgb}, 0.2) 0%, rgba(11,14,20,0.6) 72%)`,
                color: elemColor,
                boxShadow: `0 0 28px -8px rgba(${elemToken.rgb}, 0.5)`
              }}
            >
              <ElementSigil element={r.element} className="h-10 w-10" />
            </div>
            <span className="mt-3 text-[10px] tracking-[0.22em] text-[#a9a397]">
              {elemToken.labelEn.toUpperCase()}
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#07090c] via-[#07090c]/70 to-transparent" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-opacity duration-300"
          style={{
            background: `linear-gradient(90deg, transparent, ${elemColor}, transparent)`,
            opacity: isFocused || owned ? 0.85 : 0.22
          }}
        />

        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-full text-[#07090c] shadow-md"
            style={{ backgroundColor: elemColor }}
          >
            <ElementSigil element={r.element} className="h-3.5 w-3.5" />
          </span>
          {isFocused && <CinnabarSeal>展映</CinnabarSeal>}
          {vis.altSkin && !vis.isCustom && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleSkin(r.id)
              }}
              className="rounded-full border border-white/15 bg-[#07090c]/80 px-2 py-0.5 text-[10px] font-semibold text-[#e8c77b] opacity-0 transition group-hover:opacity-100 hover:border-[#e8c77b]"
            >
              {vis.altSkin.active ? '原皮' : vis.altSkin.tag}
            </button>
          )}
        </div>

        <div className="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenEcho(r.id)
            }}
            title="前往声骸配装"
            className="flex h-7 items-center gap-1 rounded-full border border-white/15 bg-[#07090c]/80 px-2 text-[10px] font-medium text-[#ece6d8] transition hover:border-[var(--ww-element,var(--solis-accent))] hover:text-[var(--ww-element,var(--solis-accent))]"
          >
            <SlidersHorizontal className="h-3 w-3" /> 配装
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenGallery(r.id)
            }}
            title="画廊 / 换图"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[#07090c]/80 text-[#ece6d8] transition hover:border-[var(--ww-element,var(--solis-accent))] hover:text-[var(--ww-element,var(--solis-accent))]"
          >
            <ImagePlus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="ww-title truncate text-base font-bold text-[#f3efe6] drop-shadow">{r.name}</div>
            <div className="ww-num mt-0.5 flex items-center gap-1.5 text-[10px] text-[#c8c2b6]">
              <span style={{ color: r.rarity === 5 ? '#e8c77b' : '#b48cff' }}>{r.rarity}★</span>
              <span>·</span>
              <span>{elem?.label ?? elemToken.labelZh}</span>
            </div>
          </div>
          {owned && (
            <span className="ww-num shrink-0 rounded-full border border-[rgba(232,199,123,0.48)] bg-[#07090c]/88 px-2 py-0.5 text-[10px] font-bold text-[#e8c77b] shadow">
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
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const focusResonatorId = useSolisStore((s) => s.focusResonatorId)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)

  const [category, setCategory] = useState<'characters' | 'weapons'>('characters')
  const [rarity, setRarity] = useState<0 | 5 | 4>(0)
  const [element, setElement] = useState<'all' | WuWaElement>('all')
  const isLight = themeId === 'daybreak-light'

  const collection = useMemo(
    () => buildArchiveCollection(activeProfile?.records ?? []),
    [activeProfile?.records]
  )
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
    () =>
      RESONATOR_CATALOG.filter(
        (r) => (rarity === 0 || r.rarity === rarity) && (element === 'all' || r.element === element)
      ),
    [rarity, element, catalogRevision]
  )
  const weaponList = useMemo(
    () => WEAPON_CATALOG.filter((w) => rarity === 0 || w.rarity === rarity),
    [rarity, catalogRevision]
  )
  const ownedChars = useMemo(
    () =>
      RESONATOR_CATALOG.filter(
        (r) => collection.characters.has(r.name) || kuroOwned.has(r.id) || kuroOwned.has(r.name)
      ).length,
    [collection.characters, kuroOwned, catalogRevision]
  )
  const ownedWeapons = useMemo(
    () => WEAPON_CATALOG.filter((w) => collection.weapons.has(w.name)).length,
    [collection.weapons, catalogRevision]
  )

  const stagger = useMemo(() => getStaggerContainer(motionQuality), [motionQuality])
  const reveal = useMemo(() => getCardRevealVariant(motionQuality), [motionQuality])

  return (
    <div className="space-y-5 pb-10 xl:pr-8">
      <div className="ww-panel ww-ticks flex flex-wrap items-center justify-between gap-3 px-5 py-3">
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
                type="button"
                onClick={() => setElement('all')}
                className={`rounded-full px-2.5 py-1 transition ${
                  element === 'all'
                    ? 'ww-chip ww-chip--element font-semibold'
                    : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/45'
                }`}
              >
                全属性
              </button>
              {ELEMENTS.map((el) => {
                const info = ELEMENT_LABELS[el]
                const elHex = getElementColor(el).hex
                const active = element === el
                return (
                  <button
                    key={el}
                    type="button"
                    onClick={() => setElement(active ? 'all' : el)}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      active
                        ? 'font-semibold text-[#07090c] shadow-sm'
                        : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/45 hover:text-[var(--ww-paper,var(--solis-text))]'
                    }`}
                    style={
                      active
                        ? { backgroundColor: elHex, boxShadow: `0 0 14px -3px ${elHex}99` }
                        : undefined
                    }
                  >
                    <span style={!active ? { color: elHex } : undefined}>
                      <ElementSigil element={el} className="h-3.5 w-3.5" />
                    </span>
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
        <motion.div
          key={`c_${element}_${rarity}_${catalogRevision}`}
          variants={stagger}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
        >
          {charList.map((r) => {
            const gacha = collection.characters.get(r.name)
            const kuro = kuroOwned.get(r.id) ?? kuroOwned.get(r.name)
            return (
              <ResonatorCard
                key={r.id}
                r={r}
                owned={Boolean(gacha || kuro !== undefined)}
                chain={gacha ? Math.max(0, Math.min(6, gacha.count - 1)) : (kuro ?? 0)}
                isFocused={focusResonatorId === r.id}
                artMap={artMap}
                skinMap={skinMap}
                cardReveal={reveal}
                onFocus={(id) => {
                  setFocusResonatorId(id)
                  setSelectedResonatorId(id)
                }}
                onOpenEcho={(id) => {
                  setFocusResonatorId(id)
                  setSelectedResonatorId(id)
                  setActiveTab('echo')
                }}
                onToggleSkin={toggleSkin}
                onOpenGallery={(id) => setArtGalleryModal(true, id)}
              />
            )
          })}
        </motion.div>
      ) : (
        <motion.div
          key={`w_${rarity}_${catalogRevision}`}
          variants={stagger}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6"
        >
          {weaponList.map((w) => {
            const owned = collection.weapons.get(w.name)
            const isFive = w.rarity === 5
            return (
              <motion.div
                key={w.id}
                variants={reveal}
                className={`ww-panel--flat p-4 transition hover:-translate-y-0.5 ${
                  isFive ? 'ww-rarity-5' : 'ww-rarity-4'
                } ${owned ? '' : 'opacity-50 hover:opacity-90'}`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`ww-num font-semibold ${
                      isFive
                        ? isLight
                          ? 'text-[#92400e]'
                          : 'text-[var(--ww-gold,#e8c77b)]'
                        : isLight
                          ? 'text-[#6d28d9]'
                          : 'text-[var(--ww-violet,#b48cff)]'
                    }`}
                  >
                    {w.rarity}★
                  </span>
                  {owned && (
                    <span
                      className={`ww-num rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        isLight
                          ? 'border-[#0f766e]/35 bg-[#0f766e]/10 text-[#0f766e]'
                          : 'border-[rgba(94,234,212,0.34)] bg-[rgba(94,234,212,0.12)] text-[var(--ww-jade,#5eead4)]'
                      }`}
                    >
                      R{Math.min(5, owned.count)}
                    </span>
                  )}
                </div>
                <div className="ww-title mt-2.5 truncate text-sm font-semibold text-[var(--ww-paper,var(--solis-text))]">
                  {w.name}
                </div>
                <div className="ww-num mt-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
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
