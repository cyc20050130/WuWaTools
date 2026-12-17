import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import { CinnabarSeal, ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { WW_EASINGS, WW_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { getResonatorByName } from '@shared/data/wuwaCatalog'
import { PITY_TIER_META } from '@shared/engines/gachaAnalytics'
import type { FiveStarPullItem } from '@shared/types/domain'

function HoloPullCard({
  item,
  avatarSrc,
  tierColor,
  onSelect
}: {
  item: FiveStarPullItem
  avatarSrc?: string | null
  tierColor: string
  onSelect: () => void
}) {
  const ref = useRef<HTMLButtonElement | null>(null)
  const [t, setT] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, on: false })
  const [imgErr, setImgErr] = useState(false)

  useEffect(() => {
    setImgErr(false)
  }, [avatarSrc])

  const onMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const px = (e.clientX - r.left) / Math.max(r.width, 1)
    const py = (e.clientY - r.top) / Math.max(r.height, 1)
    setT({ rx: (0.5 - py) * 11, ry: (px - 0.5) * 11, sx: px * 100, sy: py * 100, on: true })
  }, [])
  const onLeave = useCallback(() => setT((p) => ({ ...p, rx: 0, ry: 0, on: false })), [])

  return (
    <div style={{ perspective: '720px' }} className="h-full">
      <button
        ref={ref}
        type="button"
        onClick={onSelect}
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        style={{
          transform: `rotateX(${t.rx.toFixed(2)}deg) rotateY(${t.ry.toFixed(2)}deg) translateZ(0)`,
          transition: t.on
            ? 'transform 90ms ease-out,border-color 200ms,background-color 200ms'
            : 'transform 360ms cubic-bezier(0.22,1,0.36,1),border-color 200ms,background-color 200ms',
          transformStyle: 'preserve-3d'
        }}
        className="ww-panel ww-panel--flat group relative flex h-full w-full items-center gap-2.5 overflow-hidden p-2.5 text-left will-change-transform hover:border-[rgba(232,199,123,0.45)]"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: t.on ? 1 : 0,
            background: `radial-gradient(120px circle at ${t.sx}% ${t.sy}%, rgba(232,199,123,0.24), rgba(var(--ww-element-rgb),0.12) 45%, transparent 72%)`
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: t.on ? 0.65 : 0,
            background: `linear-gradient(${115 + t.ry * 2.5}deg, transparent 22%, rgba(255,248,230,0.14) 50%, transparent 78%)`
          }}
        />
        {avatarSrc && !imgErr ? (
          <img
            src={avatarSrc}
            alt={item.record.name}
            onError={() => setImgErr(true)}
            className="relative z-10 h-10 w-10 shrink-0 rounded-lg object-cover object-top ring-1 ring-[rgba(232,199,123,0.35)]"
          />
        ) : (
          <div className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[rgba(232,199,123,0.12)] text-xs font-bold text-[var(--ww-gold)]">
            5★
          </div>
        )}
        <div className="relative z-10 min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-[var(--ww-paper)]">{item.record.name}</div>
          <div className="ww-num mt-0.5 flex items-center gap-1.5 text-[11px]">
            <span className="font-bold" style={{ color: tierColor }}>
              {item.pity} 抽
            </span>
            {item.isOffBanner && <span className="ww-seal text-[9px]">歪</span>}
          </div>
        </div>
      </button>
    </div>
  )
}

function ConveneLightMotesCanvas({ isFiveStar, active }: { isFiveStar: boolean; active: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!active) return
    const c = ref.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const w = window.innerWidth
    const h = window.innerHeight
    c.width = Math.floor(w * dpr)
    c.height = Math.floor(h * dpr)
    c.style.width = `${w}px`
    c.style.height = `${h}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const pal = isFiveStar
      ? ['#fef08a', '#e8c77b', '#fffbeb', '#c8463a']
      : ['#e9d5ff', '#b48cff', '#ffffff', '#818cf8']
    const cx = w / 2
    const cy = h * 0.52

    const ps = Array.from({ length: 84 }, (_, i) => {
      const isPillar = i < 36
      const angle = (Math.PI * 2 * (i - 36)) / 48 + (Math.random() - 0.5) * 0.28
      const speed = 2.8 + Math.random() * 9.5
      return {
        x: isPillar ? cx + (Math.random() - 0.5) * 110 : cx,
        y: isPillar ? h * (0.45 + Math.random() * 0.55) : cy,
        vx: isPillar ? (Math.random() - 0.5) * 0.8 : Math.cos(angle) * speed,
        vy: isPillar ? -(3.2 + Math.random() * 6.5) : Math.sin(angle) * speed,
        sz: 1.8 + Math.random() * 4.2,
        al: isPillar ? 0.9 : 1,
        dec: isPillar ? 0.008 + Math.random() * 0.008 : 0.011 + Math.random() * 0.012,
        col: pal[i % pal.length],
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.14,
        diamond: i % 2 === 0,
        delay: isPillar ? 0 : 28
      }
    })

    let frame = 0
    let raf = 0
    let finished = false

    const tick = () => {
      raf = 0
      if (document.hidden || finished) return
      frame++
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      let alive = frame < 36
      for (const p of ps) {
        if (frame < p.delay) {
          alive = true
          continue
        }
        if (p.al <= 0.01) continue
        alive = true
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.972
        p.vy = p.delay === 0 ? p.vy * 0.992 : p.vy * 0.968 + 0.03
        p.rot += p.vr
        p.al = Math.max(0, p.al - p.dec)
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.globalAlpha = p.al
        ctx.fillStyle = p.col
        ctx.beginPath()
        if (p.diamond) {
          ctx.moveTo(0, -p.sz * 1.45)
          ctx.lineTo(p.sz * 0.72, 0)
          ctx.lineTo(0, p.sz * 1.45)
          ctx.lineTo(-p.sz * 0.72, 0)
          ctx.closePath()
        } else {
          ctx.arc(0, 0, p.sz * 0.55, 0, Math.PI * 2)
        }
        ctx.fill()
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      if (alive) raf = requestAnimationFrame(tick)
      else finished = true
    }

    const onVis = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf)
          raf = 0
        }
      } else if (!finished && !raf) {
        raf = requestAnimationFrame(tick)
      }
    }

    document.addEventListener('visibilitychange', onVis)
    if (!document.hidden) raf = requestAnimationFrame(tick)
    return () => {
      finished = true
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [isFiveStar, active])

  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[101]" aria-hidden="true" />
}

function StarDiamond({ filled, color, delay, instant }: { filled: boolean; color: string; delay: number; instant: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 28 28"
      className="h-5 w-5"
      initial={instant ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0, rotate: -45 }}
      animate={filled ? { opacity: 1, scale: 1, rotate: 0 } : { opacity: 0, scale: 0 }}
      transition={instant ? { duration: 0.05 } : { delay, ...WW_SPRINGS.seal }}
      style={{ filter: `drop-shadow(0 0 8px ${color})` }}
      aria-hidden="true"
    >
      <path d="M14 2L17.2 10.8L26 14L17.2 17.2L14 26L10.8 17.2L2 14L10.8 10.8L14 2Z" fill={color} />
      <path d="M14 6.5L15.8 12.2L21.5 14L15.8 15.8L14 21.5L12.2 15.8L6.5 14L12.2 12.2L14 6.5Z" fill="#ffffff" fillOpacity="0.65" />
    </motion.svg>
  )
}

export function GoldPullShowcase({ items }: { items: FiveStarPullItem[] }) {
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const appearance = useSolisStore((s) => s.appearance)
  const [activeBurst, setActiveBurst] = useState<FiveStarPullItem | null>(null)
  const [burstKey, setBurstKey] = useState(0)
  const [stage, setStage] = useState<'pillar' | 'stars' | 'reveal'>('pillar')
  const [splashErr, setSplashErr] = useState(false)
  const timersRef = useRef<number[]>([])

  const clearStageTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
  }, [])

  const isReduced =
    appearance.motionQuality === 'reduced' ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

  const recent = [...items].reverse().slice(0, 6)

  const trigger = (item: FiveStarPullItem) => {
    clearStageTimers()
    setSplashErr(false)
    setActiveBurst(item)
    setBurstKey((k) => k + 1)
    setStage(isReduced ? 'reveal' : 'pillar')
  }

  const replay = () => {
    clearStageTimers()
    setSplashErr(false)
    setBurstKey((k) => k + 1)
    setStage(isReduced ? 'reveal' : 'pillar')
  }

  const closeOverlay = useCallback(() => {
    clearStageTimers()
    setActiveBurst(null)
  }, [clearStageTimers])

  useEffect(() => {
    if (!activeBurst || isReduced) return
    clearStageTimers()
    setStage('pillar')
    const t1 = window.setTimeout(() => setStage('stars'), 480)
    const t2 = window.setTimeout(() => setStage('reveal'), 1080)
    timersRef.current = [t1, t2]
    return clearStageTimers
  }, [activeBurst, burstKey, isReduced, clearStageTimers])

  useEffect(() => {
    if (!activeBurst) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeOverlay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeBurst, closeOverlay])

  const tier = activeBurst ? PITY_TIER_META[activeBurst.tier] : null
  const burstVis = activeBurst ? resolveResonatorVisual(activeBurst.record.name, resonatorArtMap, skinEnabledMap) : null
  const burstMeta = activeBurst ? getResonatorByName(activeBurst.record.name) : undefined
  const isFiveStar = (activeBurst?.record.qualityLevel ?? 5) >= 5
  const starCount = isFiveStar ? 5 : 4
  const beamColor = isFiveStar ? '#e8c77b' : '#b48cff'
  const beamCore = isFiveStar ? '#fef9c3' : '#f3e8ff'

  useEffect(() => {
    setSplashErr(false)
  }, [burstVis?.splashSrc])

  const handleOverlayClick = () => {
    if (stage !== 'reveal') {
      clearStageTimers()
      setStage('reveal')
    } else {
      closeOverlay()
    }
  }

  return (
    <div className="ww-panel flex h-full flex-col justify-between p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="ww-title text-sm font-semibold text-[var(--ww-paper)]">近期出金</span>
          {recent.length > 0 && <CinnabarSeal>五星</CinnabarSeal>}
        </div>
        {recent[0] && (
          <button
            type="button"
            onClick={() => trigger(recent[0])}
            className="ww-chip ww-chip--element flex items-center gap-1 text-[11px] font-medium transition hover:brightness-110"
          >
            <Sparkles className="h-3 w-3" /> 唤取演播
          </button>
        )}
      </div>

      {recent.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--ww-paper-faint)]">暂无五星记录</div>
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-2.5">
          {recent.map((item, idx) => {
            const vis = resolveResonatorVisual(item.record.name, resonatorArtMap, skinEnabledMap)
            return (
              <HoloPullCard
                key={`${item.record.id}_${idx}`}
                item={item}
                avatarSrc={vis.avatarSrc}
                tierColor={PITY_TIER_META[item.tier].color}
                onSelect={() => trigger(item)}
              />
            )
          })}
        </div>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activeBurst && tier && (
              <motion.div
                data-ww-overlay="true"
                key={`convene_${burstKey}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: isReduced ? 0.08 : 0.22 }}
                onClick={handleOverlayClick}
                className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#07090c]/92 p-4 text-[#ece6d8] backdrop-blur-xl select-none"
              >
                {!isReduced && <ConveneLightMotesCanvas key={burstKey} isFiveStar={isFiveStar} active />}

                <button
                  type="button"
                  aria-label="关闭演播"
                  onClick={(e) => {
                    e.stopPropagation()
                    closeOverlay()
                  }}
                  className="fixed right-5 top-5 z-[110] flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/80 transition hover:bg-black/80 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>

                {/* Phase 1 & 2: Rising Light Pillar */}
                {!isReduced && (
                  <motion.div
                    aria-hidden="true"
                    initial={{ scaleY: 0, opacity: 0 }}
                    animate={
                      stage === 'reveal'
                        ? { scaleY: 1, opacity: 0.22, scaleX: 2.2 }
                        : { scaleY: 1, opacity: 1, scaleX: stage === 'stars' ? 1.35 : 1 }
                    }
                    transition={{ duration: 0.46, ease: WW_EASINGS.inkBrush }}
                    style={{
                      transformOrigin: '50% 100%',
                      background: `linear-gradient(180deg, transparent 0%, ${beamColor}44 18%, ${beamCore}ee 52%, ${beamColor} 88%, #ffffff 100%)`,
                      boxShadow: `0 0 90px 18px ${beamColor}66`
                    }}
                    className="pointer-events-none fixed inset-y-0 left-1/2 z-[102] w-24 -translate-x-1/2"
                  />
                )}

                {/* Phase 2: Central Star Unfold Arc */}
                {stage !== 'reveal' && (
                  <div className="relative z-[105] flex flex-col items-center gap-4">
                    <div className="flex items-center gap-3">
                      {Array.from({ length: starCount }, (_, idx) => (
                        <StarDiamond
                          key={idx}
                          filled={stage === 'stars'}
                          color={beamColor}
                          delay={idx * 0.085}
                          instant={false}
                        />
                      ))}
                    </div>
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 0.78 }}
                      className="ww-title text-xs tracking-[0.28em] text-[#a9a397]"
                    >
                      {isFiveStar ? '五星共鸣 · 唤取降临' : '四星共鸣'}
                    </motion.div>
                  </div>
                )}

                {/* Phase 3: Ink Spread Reveal + Official Splash Card (explicit dark ink surface for all themes) */}
                {stage === 'reveal' && (
                  <motion.div
                    initial={
                      isReduced
                        ? { opacity: 0 }
                        : { opacity: 0, clipPath: 'circle(6% at 50% 44%)', scale: 0.94 }
                    }
                    animate={{ opacity: 1, clipPath: 'circle(120% at 50% 44%)', scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={isReduced ? { duration: 0.12 } : { duration: 0.48, ease: WW_EASINGS.inkBrush }}
                    onClick={(e) => e.stopPropagation()}
                    className="ww-ticks relative z-[105] w-full max-w-md overflow-hidden rounded-xl border bg-[#0c1016]/95 p-6 text-center text-[#ece6d8]"
                    style={{
                      borderColor: `${beamColor}88`,
                      boxShadow: `0 0 80px -12px ${beamColor}55`
                    }}
                  >
                    <div
                      className="relative -mx-6 -mt-6 mb-4 h-80 overflow-hidden"
                      style={{
                        background: `radial-gradient(circle at 50% 44%, ${beamColor}40 0%, rgba(12,16,22,0.88) 72%)`
                      }}
                    >
                      {burstVis?.splashSrc && !splashErr ? (
                        <motion.img
                          src={burstVis.splashSrc}
                          alt={activeBurst.record.name}
                          onError={() => setSplashErr(true)}
                          initial={isReduced ? { opacity: 1 } : { opacity: 0, scale: 1.08 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.42, ease: WW_EASINGS.silk }}
                          className={`h-full w-full ${
                            burstVis.isTransparentCutout
                              ? 'object-contain object-bottom pt-2 drop-shadow-[0_18px_32px_rgba(0,0,0,0.88)]'
                              : 'object-cover object-[50%_15%]'
                          }`}
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          {burstMeta ? (
                            <ElementSigil element={burstMeta.element} className="h-24 w-24 text-[#e8c77b] opacity-80" />
                          ) : (
                            <Sparkles className="h-16 w-16 text-[#e8c77b] opacity-80" />
                          )}
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0c1016] via-[#0c1016]/65 to-transparent" />
                    </div>

                    <div className="mb-2 flex items-center justify-center gap-1.5">
                      {Array.from({ length: starCount }, (_, idx) => (
                        <StarDiamond key={idx} filled color={beamColor} delay={idx * 0.05} instant={isReduced} />
                      ))}
                    </div>

                    <div className="flex items-center justify-center gap-2">
                      <span className="ww-title text-3xl font-black text-[#e8c77b]">{activeBurst.record.name}</span>
                      <CinnabarSeal>
                        {activeBurst.isOffBanner ? '歪常驻' : activeBurst.isGuaranteed ? '大保底' : '限定'}
                      </CinnabarSeal>
                    </div>

                    <div className="ww-brush-divider mx-auto my-3.5 max-w-[200px]" />

                    <div className="flex items-center justify-center gap-2 text-xs">
                      <span className="ww-num rounded-md px-3 py-1 font-bold text-[#07090c]" style={{ backgroundColor: tier.color }}>
                        {activeBurst.pity} 抽 · {tier.label}
                      </span>
                      <span className="rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-[#ece6d8]">
                        {activeBurst.record.resourceType}
                      </span>
                    </div>

                    <div className="mt-5 flex items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={replay}
                        className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs text-[#ece6d8] transition hover:bg-white/[0.12]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> 重播演播
                      </button>
                      <button
                        type="button"
                        onClick={closeOverlay}
                        className="ww-btn ww-btn--primary px-4 py-1.5 text-xs font-bold"
                      >
                        收起
                      </button>
                    </div>
                  </motion.div>
                )}

                <div className="pointer-events-none fixed bottom-6 left-1/2 z-[108] -translate-x-1/2 text-[11px] tracking-[0.2em] text-[#a9a397]/80">
                  {stage !== 'reveal' ? '点击任意处跳过 · ESC 退出' : '点击空白处或按 ESC 关闭'}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
