import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Sparkles, X } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { PITY_TIER_META } from '@shared/engines/gachaAnalytics'
import type { FiveStarPullItem } from '@shared/types/domain'

function HoloPullCard({ item, avatarSrc, tierColor, onSelect }: { item: FiveStarPullItem; avatarSrc?: string | null; tierColor: string; onSelect: () => void }) {
  const ref = useRef<HTMLButtonElement | null>(null)
  const [t, setT] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, on: false })

  const onMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const px = (e.clientX - r.left) / Math.max(r.width, 1), py = (e.clientY - r.top) / Math.max(r.height, 1)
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
          transition: t.on ? 'transform 90ms ease-out,border-color 200ms,background-color 200ms' : 'transform 360ms cubic-bezier(0.22,1,0.36,1),border-color 200ms,background-color 200ms',
          transformStyle: 'preserve-3d'
        }}
        className="group relative flex h-full w-full items-center gap-2.5 overflow-hidden rounded-xl border border-[var(--solis-border-subtle)] bg-white/[0.03] p-2.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] will-change-transform hover:border-[var(--solis-border)] hover:bg-white/[0.07]"
      >
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 transition-opacity duration-300" style={{ opacity: t.on ? 1 : 0, background: `radial-gradient(120px circle at ${t.sx}% ${t.sy}%, rgba(232,199,123,0.24), rgba(94,234,212,0.1) 42%, transparent 72%)` }} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 transition-opacity duration-300" style={{ opacity: t.on ? 0.65 : 0, background: `linear-gradient(${115 + t.ry * 2.5}deg, transparent 22%, rgba(255,255,255,0.14) 50%, transparent 78%)` }} />
        {avatarSrc ? <img src={avatarSrc} alt={item.record.name} className="relative z-10 h-10 w-10 shrink-0 rounded-lg object-cover object-top ring-1 ring-white/10" /> : <div className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-xs font-bold text-[var(--solis-accent)]">5★</div>}
        <div className="relative z-10 min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">{item.record.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[11px]">
            <span className="font-bold" style={{ color: tierColor }}>{item.pity} 抽</span>
            {item.isOffBanner && <span className="text-[10px] text-rose-400">歪</span>}
          </div>
        </div>
      </button>
    </div>
  )
}

function GoldParticleBurstCanvas({ accentColor }: { accentColor: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight
    c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr); c.style.width = `${w}px`; c.style.height = `${h}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const cx = w / 2, cy = h / 2, pal = ['#fef08a', '#e8c77b', '#ffffff', accentColor]
    const ps = Array.from({ length: 96 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 96 + (Math.random() - 0.5) * 0.24, s = 2.6 + Math.random() * 11
      return { x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, sz: 2 + Math.random() * 4.5, al: 1, dec: 0.012 + Math.random() * 0.013, col: pal[i % 4], rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.14, d: i % 3 === 0 }
    })
    let r1 = 22, r2 = 8, ra = 0.9, raf = 0
    const tick = () => {
      ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter'
      if (ra > 0.01) {
        r1 += 14; r2 += 9; ra *= 0.93
        ctx.strokeStyle = accentColor; ctx.globalAlpha = ra * 0.8; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI * 2); ctx.stroke()
        ctx.strokeStyle = '#fef08a'; ctx.globalAlpha = ra * 0.6; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, r2, 0, Math.PI * 2); ctx.stroke()
      }
      let alive = ra > 0.01
      for (const p of ps) {
        if (p.al <= 0.01) continue
        alive = true; p.x += p.vx; p.y += p.vy; p.vx *= 0.968; p.vy = p.vy * 0.968 + 0.04; p.rot += p.vr; p.al = Math.max(0, p.al - p.dec)
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = p.al; ctx.fillStyle = p.col; ctx.beginPath()
        if (p.d) { ctx.moveTo(0, -p.sz * 1.35); ctx.lineTo(p.sz * 0.8, 0); ctx.lineTo(0, p.sz * 1.35); ctx.lineTo(-p.sz * 0.8, 0); ctx.closePath() }
        else ctx.arc(0, 0, p.sz * 0.6, 0, Math.PI * 2)
        ctx.fill(); ctx.restore()
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
      if (alive) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [accentColor])
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true" />
}

export function GoldPullShowcase({ items }: { items: FiveStarPullItem[] }) {
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const [activeBurst, setActiveBurst] = useState<FiveStarPullItem | null>(null)
  const [burstKey, setBurstKey] = useState(0)

  const recent = [...items].reverse().slice(0, 6)
  const trigger = (item: FiveStarPullItem) => { setActiveBurst(item); setBurstKey((k) => k + 1) }

  useEffect(() => {
    if (!activeBurst) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setActiveBurst(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeBurst])

  const tier = activeBurst ? PITY_TIER_META[activeBurst.tier] : null
  const burstVis = activeBurst ? resolveResonatorVisual(activeBurst.record.name, resonatorArtMap, skinEnabledMap) : null

  return (
    <div className="solis-card flex h-full flex-col justify-between p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold">近期出金</span>
        {recent[0] && (
          <button onClick={() => trigger(recent[0])} className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--solis-accent)] transition hover:brightness-110">
            <Sparkles className="h-3 w-3" /> 演播
          </button>
        )}
      </div>
      {recent.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--solis-text-dim)]">暂无五星记录</div>
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-2.5">
          {recent.map((item, idx) => {
            const vis = resolveResonatorVisual(item.record.name, resonatorArtMap, skinEnabledMap)
            return <HoloPullCard key={`${item.record.id}_${idx}`} item={item} avatarSrc={vis.avatarSrc} tierColor={PITY_TIER_META[item.tier].color} onSelect={() => trigger(item)} />
          })}
        </div>
      )}

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {activeBurst && tier && (
            <motion.div key={`b_${burstKey}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setActiveBurst(null)} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl">
              <GoldParticleBurstCanvas key={burstKey} accentColor={tier.color} />
              <motion.div initial={{ scale: 0.78, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }} transition={SOLIS_SPRINGS.snappy} onClick={(e) => e.stopPropagation()} className="solis-card relative z-[101] w-full max-w-sm overflow-hidden p-6 text-center" style={{ borderColor: tier.color, boxShadow: `0 0 60px ${tier.color}44` }}>
                <button onClick={() => setActiveBurst(null)} className="absolute right-3 top-3 z-20 rounded-full bg-black/50 p-1.5 text-white/80 hover:bg-black/80"><X className="h-4 w-4" /></button>
                {burstVis?.splashSrc && (
                  <div className="relative -mx-6 -mt-6 mb-4 h-72 overflow-hidden" style={{ background: `radial-gradient(circle at 50% 42%, ${tier.color}38 0%, transparent 72%)` }}>
                    <img src={burstVis.splashSrc} alt={activeBurst.record.name} className={`h-full w-full ${burstVis.isTransparentCutout ? 'object-contain object-bottom pt-2 drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]' : 'object-cover object-[50%_15%]'}`} />
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--solis-bg)] to-transparent" />
                  </div>
                )}
                <div className="text-3xl font-black tracking-wide text-[#fef08a]">{activeBurst.record.name}</div>
                <div className="mt-3 flex items-center justify-center gap-2 text-xs">
                  <span className="font-mono-num rounded-full px-3 py-1 font-bold text-black" style={{ backgroundColor: tier.color }}>{activeBurst.pity} 抽 · {tier.label}</span>
                  <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[var(--solis-text-muted)]">{activeBurst.isOffBanner ? '歪常驻' : activeBurst.isGuaranteed ? '大保底' : '不歪'}</span>
                </div>
                <button onClick={() => setBurstKey((k) => k + 1)} className="mt-4 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-4 py-1.5 text-xs font-medium text-[var(--solis-accent)] hover:brightness-110">重播特效</button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  )
}
