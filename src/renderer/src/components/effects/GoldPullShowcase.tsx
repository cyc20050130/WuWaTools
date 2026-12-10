import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Sparkles, X } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { PITY_TIER_META } from '@shared/engines/gachaAnalytics'
import type { FiveStarPullItem } from '@shared/types/domain'

interface GoldPullShowcaseProps {
  items: FiveStarPullItem[]
}

interface BurstParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  decay: number
  color: string
  rotation: number
  vRot: number
  shape: 'spark' | 'diamond'
}

function GoldParticleBurstCanvas({ accentColor }: { accentColor: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = window.innerWidth
    const h = window.innerHeight
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w / 2
    const cy = h / 2
    const palette = ['#fef08a', '#e8c77b', '#ffffff', accentColor]

    const particles: BurstParticle[] = Array.from({ length: 110 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 110 + (Math.random() - 0.5) * 0.24
      const speed = 2.6 + Math.random() * 11.5
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 4.8,
        alpha: 1,
        decay: 0.011 + Math.random() * 0.014,
        color: palette[i % palette.length],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.14,
        shape: i % 3 === 0 ? 'diamond' : 'spark'
      }
    })

    let r1 = 22
    let r2 = 8
    let ringA = 0.9
    let rafId = 0

    const tick = () => {
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      if (ringA > 0.01) {
        r1 += 14
        r2 += 9
        ringA *= 0.93
        ctx.beginPath()
        ctx.arc(cx, cy, r1, 0, Math.PI * 2)
        ctx.strokeStyle = accentColor
        ctx.globalAlpha = ringA * 0.8
        ctx.lineWidth = 2.5
        ctx.stroke()

        ctx.beginPath()
        ctx.arc(cx, cy, r2, 0, Math.PI * 2)
        ctx.strokeStyle = '#fef08a'
        ctx.globalAlpha = ringA * 0.6
        ctx.lineWidth = 1.5
        ctx.stroke()
      }

      let alive = ringA > 0.01
      for (const p of particles) {
        if (p.alpha <= 0.01) continue
        alive = true
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.968
        p.vy *= 0.968
        p.vy += 0.04
        p.rotation += p.vRot
        p.alpha = Math.max(0, p.alpha - p.decay)

        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.globalAlpha = p.alpha
        ctx.fillStyle = p.color
        if (p.shape === 'diamond') {
          ctx.beginPath()
          ctx.moveTo(0, -p.size * 1.35)
          ctx.lineTo(p.size * 0.8, 0)
          ctx.lineTo(0, p.size * 1.35)
          ctx.lineTo(-p.size * 0.8, 0)
          ctx.closePath()
          ctx.fill()
        } else {
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      if (alive) rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [accentColor])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true" />
}

export function GoldPullShowcase({ items }: GoldPullShowcaseProps) {
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const [activeBurst, setActiveBurst] = useState<FiveStarPullItem | null>(null)
  const [burstKey, setBurstKey] = useState(0)

  const recentItems = [...items].reverse().slice(0, 6)

  const triggerBurst = (item: FiveStarPullItem) => {
    setActiveBurst(item)
    setBurstKey((k) => k + 1)
  }

  useEffect(() => {
    if (!activeBurst) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveBurst(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeBurst])

  const burstTier = activeBurst ? PITY_TIER_META[activeBurst.tier] : null

  return (
    <div className="solis-card flex h-full flex-col justify-between p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold">近期出金</span>
        {recentItems[0] && (
          <button
            onClick={() => triggerBurst(recentItems[0])}
            className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--solis-accent)] transition hover:brightness-110"
          >
            <Sparkles className="h-3 w-3" /> 演播
          </button>
        )}
      </div>

      {recentItems.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--solis-text-dim)]">
          暂无五星记录
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-2 gap-2.5">
          {recentItems.map((item, idx) => {
            const tier = PITY_TIER_META[item.tier]
            const vis = resolveResonatorVisual(item.record.name, resonatorArtMap, skinEnabledMap)
            return (
              <button
                key={`${item.record.id}_${idx}`}
                onClick={() => triggerBurst(item)}
                className="group relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-[var(--solis-border-subtle)] bg-white/[0.03] p-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[var(--solis-border)] hover:bg-white/[0.07]"
              >
                {vis.avatarSrc ? (
                  <img
                    src={vis.avatarSrc}
                    alt={item.record.name}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover object-top"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-xs font-bold text-[var(--solis-accent)]">
                    5★
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold">{item.record.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[11px]">
                    <span className="font-bold" style={{ color: tier.color }}>
                      {item.pity} 抽
                    </span>
                    {item.isOffBanner && (
                      <span className="text-[10px] text-rose-400">歪</span>
                    )}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activeBurst && burstTier && (
              <motion.div
                key={`burst_overlay_${burstKey}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActiveBurst(null)}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl"
              >
                <GoldParticleBurstCanvas key={burstKey} accentColor={burstTier.color} />

                <motion.div
                  initial={{ scale: 0.78, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.92, opacity: 0 }}
                  transition={SOLIS_SPRINGS.snappy}
                  onClick={(e) => e.stopPropagation()}
                  className="solis-card relative z-[101] w-full max-w-sm overflow-hidden p-6 text-center"
                  style={{
                    borderColor: burstTier.color,
                    boxShadow: `0 0 60px ${burstTier.color}44`
                  }}
                >
                  <button
                    onClick={() => setActiveBurst(null)}
                    className="absolute right-3 top-3 z-20 rounded-full bg-black/50 p-1.5 text-white/80 hover:bg-black/80"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  {(() => {
                    const vis = resolveResonatorVisual(
                      activeBurst.record.name,
                      resonatorArtMap,
                      skinEnabledMap
                    )
                    return vis.splashSrc ? (
                      <div
                        className="relative -mx-6 -mt-6 mb-4 h-72 overflow-hidden"
                        style={{
                          background: `radial-gradient(circle at 50% 42%, ${burstTier.color}38 0%, transparent 72%)`
                        }}
                      >
                        <img
                          src={vis.splashSrc}
                          alt={activeBurst.record.name}
                          className={`h-full w-full ${
                            vis.isTransparentCutout
                              ? 'object-contain object-bottom pt-2 drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]'
                              : 'object-cover object-[50%_15%]'
                          }`}
                        />
                        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--solis-bg)] to-transparent" />
                      </div>
                    ) : null
                  })()}

                  <div className="text-3xl font-black tracking-wide text-[#fef08a]">
                    {activeBurst.record.name}
                  </div>
                  <div className="mt-3 flex items-center justify-center gap-2 text-xs">
                    <span
                      className="font-mono-num rounded-full px-3 py-1 font-bold text-black"
                      style={{ backgroundColor: burstTier.color }}
                    >
                      {activeBurst.pity} 抽 · {burstTier.label}
                    </span>
                    <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[var(--solis-text-muted)]">
                      {activeBurst.isOffBanner ? '歪常驻' : activeBurst.isGuaranteed ? '大保底' : '不歪'}
                    </span>
                  </div>

                  <button
                    onClick={() => setBurstKey((k) => k + 1)}
                    className="mt-4 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-4 py-1.5 text-xs font-medium text-[var(--solis-accent)] hover:brightness-110"
                  >
                    重播特效
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
