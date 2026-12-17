import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { RotateCcw, Save, Sparkles, Zap } from 'lucide-react'
import { ModalShell } from '@renderer/components/modals/ModalShell'
import { CinnabarSeal, SonataIcon, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { WW_SPRINGS } from '@renderer/motion/tokens'
import { MAIN_STAT_LABELS, SONATA_SETS, SUBSTAT_META } from '@shared/data/wuwaCatalog'
import { scoreEchoItem } from '@shared/engines/echoScoring'
import type { EchoCost, EchoItem, EchoSubstat, EchoWeightConfig, MainStatKey, SubstatKey } from '@shared/types/domain'

interface EchoEnhanceSimulatorModalProps {
  open: boolean
  onClose: () => void
  resonatorName: string
  defaultSet: string
  weights: EchoWeightConfig
  onSaveToInventory: (echo: EchoItem) => Promise<void>
}

const ALL_SUBS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_OPTS: [MainStatKey, number, number, number][] = [
  ['crit_rate', 22, 22, 18], ['crit_dmg', 44, 44, 18], ['aero_dmg', 30, 30, 18],
  ['spectro_dmg', 30, 30, 18], ['havoc_dmg', 30, 30, 18], ['fusion_dmg', 30, 30, 18],
  ['glacio_dmg', 30, 30, 18], ['electro_dmg', 30, 30, 18], ['atk_pct', 33, 30, 18],
  ['hp_pct', 33, 30, 22.8], ['energy_regen', 32, 32, 18]
]

interface ShockP { x: number; y: number; vx: number; vy: number; r: number; a: number; color: string; d: boolean }

function TuneReactorCanvas({ pulseTrigger, isJackpot, level }: { pulseTrigger: number; isJackpot: boolean; level: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const lvRef = useRef(level)
  const burstRef = useRef({ r1: 0, a1: 0, r2: 0, a2: 0, jp: false, ps: [] as ShockP[] })

  useEffect(() => {
    lvRef.current = level
  }, [level])

  useEffect(() => {
    if (!pulseTrigger) return
    const n = isJackpot ? 56 : 26
    const cols = isJackpot ? ['#fef08a', '#e8c77b', '#c8463a', '#ffffff'] : ['#5eead4', '#38bdf8', '#e8c77b']
    burstRef.current = {
      r1: 28,
      a1: 0.95,
      r2: 16,
      a2: isJackpot ? 0.72 : 0.42,
      jp: isJackpot,
      ps: Array.from({ length: n }, (_, i) => {
        const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.22
        const spd = (isJackpot ? 2.4 : 1.5) + Math.random() * (isJackpot ? 4.4 : 2.6)
        return {
          x: 140,
          y: 140,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 1.4 + Math.random() * (isJackpot ? 3 : 1.9),
          a: 1,
          color: cols[i % cols.length],
          d: isJackpot && i % 3 === 0
        }
      })
    }
  }, [pulseTrigger, isJackpot])

  useEffect(() => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    c.width = c.height = Math.floor(280 * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    let angle = 0
    let dispLv = lvRef.current
    let last = performance.now()
    let raf = 0
    let disposed = false

    const isReduced = () =>
      document.documentElement.getAttribute('data-motion') === 'reduced' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const draw = (now: number) => {
      raf = 0
      if (disposed || document.hidden) return
      const reduced = isReduced()
      const dt = reduced ? 1 : Math.min((now - last) / 16.6667, 2.5)
      last = now
      dispLv = reduced ? lvRef.current : dispLv + (lvRef.current - dispLv) * Math.min(1, 0.14 * dt)
      if (Math.abs(lvRef.current - dispLv) < 0.02) dispLv = lvRef.current

      const p = Math.max(0, Math.min(1, dispLv / 25))
      const max = p >= 0.98
      if (!reduced) angle += (0.0085 + p * 0.011) * dt
      const br = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now * 0.0024)
      ctx.clearRect(0, 0, 280, 280)

      const g = ctx.createRadialGradient(140, 140, 12, 140, 140, 98)
      g.addColorStop(
        0,
        max
          ? `rgba(232,199,123,${(0.18 + br * 0.08).toFixed(3)})`
          : `rgba(94,234,212,${(0.12 + br * 0.06).toFixed(3)})`
      )
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(140, 140, 98, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = 'rgba(255,248,230,0.08)'
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.arc(140, 140, 95, 0, Math.PI * 2)
      ctx.stroke()

      ctx.save()
      ctx.translate(140, 140)
      ctx.rotate(angle)
      ctx.strokeStyle = max ? '#e8c77b' : '#5eead4'
      ctx.globalAlpha = 0.34 + br * 0.1
      ctx.lineWidth = 1.25
      ctx.setLineDash([5, 7])
      ctx.beginPath()
      ctx.arc(0, 0, 110, 0, Math.PI * 2)
      ctx.stroke()
      ctx.rotate(-angle * 1.95)
      ctx.setLineDash([14, 10])
      ctx.strokeStyle = '#e8c77b'
      ctx.globalAlpha = 0.46 + br * 0.12
      ctx.lineWidth = 1.75
      ctx.beginPath()
      ctx.arc(0, 0, 81, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()

      if (p > 0.005) {
        const end = -Math.PI / 2 + Math.PI * 2 * p
        ctx.save()
        ctx.strokeStyle = max ? '#e8c77b' : '#5eead4'
        ctx.lineWidth = 3.8
        ctx.lineCap = 'round'
        ctx.shadowColor = max ? 'rgba(232,199,123,0.7)' : 'rgba(94,234,212,0.6)'
        ctx.shadowBlur = 12
        ctx.beginPath()
        ctx.arc(140, 140, 95, -Math.PI / 2, end)
        ctx.stroke()
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(140 + Math.cos(end) * 95, 140 + Math.sin(end) * 95, 3.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      const b = burstRef.current
      if (b.a1 > 0.01 || b.a2 > 0.01 || b.ps.length) {
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        if (b.a1 > 0.01) {
          b.r1 += (b.jp ? 4.4 : 3.2) * dt
          b.a1 *= Math.pow(0.925, dt)
          ctx.strokeStyle = b.jp ? '#e8c77b' : '#5eead4'
          ctx.globalAlpha = b.a1
          ctx.lineWidth = b.jp ? 3 : 1.8
          ctx.beginPath()
          ctx.arc(140, 140, b.r1, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (b.a2 > 0.01) {
          b.r2 += (b.jp ? 2.9 : 2.1) * dt
          b.a2 *= Math.pow(0.935, dt)
          ctx.strokeStyle = '#fef08a'
          ctx.globalAlpha = b.a2 * 0.75
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.arc(140, 140, b.r2, 0, Math.PI * 2)
          ctx.stroke()
        }
        const drag = Math.pow(0.952, dt)
        const fade = Math.pow(0.945, dt)
        for (const s of b.ps) {
          if (s.a <= 0.01) continue
          s.x += s.vx * dt
          s.y += s.vy * dt
          s.vx *= drag
          s.vy *= drag
          s.a *= fade
          ctx.globalAlpha = s.a
          ctx.fillStyle = s.color
          ctx.beginPath()
          if (s.d) {
            ctx.moveTo(s.x, s.y - s.r * 1.45)
            ctx.lineTo(s.x + s.r * 0.85, s.y)
            ctx.lineTo(s.x, s.y + s.r * 1.45)
            ctx.lineTo(s.x - s.r * 0.85, s.y)
            ctx.closePath()
          } else {
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
          }
          ctx.fill()
        }
        ctx.restore()
      }
      if (!disposed && !document.hidden) raf = requestAnimationFrame(draw)
    }

    const onVis = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf)
          raf = 0
        }
      } else if (!disposed && !raf) {
        last = performance.now()
        raf = requestAnimationFrame(draw)
      }
    }

    document.addEventListener('visibilitychange', onVis)
    if (!document.hidden) raf = requestAnimationFrame(draw)
    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  return <canvas ref={canvasRef} className="h-[280px] w-[280px]" />
}

export function EchoEnhanceSimulatorModal({
  open,
  onClose,
  resonatorName,
  defaultSet,
  weights,
  onSaveToInventory
}: EchoEnhanceSimulatorModalProps) {
  const [cost, setCost] = useState<EchoCost>(4)
  const [sonataSet, setSonataSet] = useState(defaultSet || SONATA_SETS[0])
  const [mainStatKey, setMainStatKey] = useState<MainStatKey>('crit_dmg')
  const [level, setLevel] = useState(0)
  const [substats, setSubstats] = useState<EchoSubstat[]>([])
  const [pulseTrigger, setPulseTrigger] = useState(0)
  const [banner, setBanner] = useState<{ text: string; isJackpot: boolean } | null>(null)
  const [tuners, setTuners] = useState(0)
  const [simCount, setSimCount] = useState(1)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open && level === 0 && defaultSet) setSonataSet(defaultSet)
  }, [open, defaultSet, level])

  const mainStatValue = useMemo(() => {
    const f = MAIN_OPTS.find(([k]) => k === mainStatKey)
    return !f ? 30 : cost === 4 ? f[1] : cost === 3 ? f[2] : f[3]
  }, [mainStatKey, cost])

  const previewEcho: EchoItem = useMemo(
    () => ({
      id: `sim_echo_${simCount}`,
      name: `调谐模拟 · C${cost} ${MAIN_STAT_LABELS[mainStatKey]}`,
      cost,
      level,
      sonataSet,
      mainStatKey,
      mainStatValue,
      substats,
      note: `数据坞强化模拟器 #${simCount}`
    }),
    [cost, level, sonataSet, mainStatKey, mainStatValue, substats, simCount]
  )
  const evalScore = useMemo(() => scoreEchoItem(previewEcho, weights), [previewEcho, weights])

  const rollOne = (existing: EchoSubstat[]) => {
    const used = new Set(existing.map((s) => s.key))
    const pool = ALL_SUBS.filter((k) => !used.has(k))
    const key = pool[Math.floor(Math.random() * pool.length)] ?? 'atk_pct'
    const tiers = SUBSTAT_META[key].tiers
    const idx = Math.min(tiers.length - 1, Math.floor(Math.pow(Math.random(), 0.92) * tiers.length))
    const isMax = idx === tiers.length - 1
    const isCrit = key === 'crit_rate' || key === 'crit_dmg'
    return {
      next: { key, value: tiers[idx] },
      isJackpot: isMax || (isCrit && idx >= Math.floor(tiers.length * 0.6)),
      tierLabel: isMax ? '满档' : idx >= tiers.length - 3 ? '高档' : '普通'
    }
  }

  const tuneStep = () => {
    if (level >= 25 || substats.length >= 5) return
    const { next, isJackpot, tierLabel } = rollOne(substats)
    setSubstats([...substats, next])
    setLevel((lv) => Math.min(25, lv + 5))
    setTuners((t) => t + 10)
    setBanner({
      text: `${isJackpot ? '✦ 声痕共鸣！' : '调谐解锁：'}${SUBSTAT_META[next.key].shortLabel} +${next.value}${SUBSTAT_META[next.key].isPercent ? '%' : ''} (${tierLabel})`,
      isJackpot
    })
    setPulseTrigger((n) => n + 1)
  }

  const tuneAll25 = () => {
    if (level >= 25) return
    const cur = [...substats]
    let jp = false
    let added = 0
    while (cur.length < 5) {
      const r = rollOne(cur)
      cur.push(r.next)
      if (r.isJackpot) jp = true
      added++
    }
    setSubstats(cur)
    setLevel(25)
    setTuners((t) => t + added * 10)
    setBanner({
      text: jp ? '✦ 一键 +25 拉满 · 触发极品双暴/满档声痕共鸣！' : '已一键强化调谐至 +25（5 词条全解锁）',
      isJackpot: jp
    })
    setPulseTrigger((n) => n + 1)
  }

  const reset = () => {
    setLevel(0)
    setSubstats([])
    setBanner(null)
    setSimCount((c) => c + 1)
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      portal
      hud
      seal="调谐"
      zIndexClass="z-[100]"
      icon={<TacetMarkIcon className="h-5 w-5" />}
      title={`数据坞声骸强化调谐模拟器 · 当前按【${resonatorName}】权重实时评分`}
      subtitle={<span className="ww-num text-[10px] tracking-[0.2em] text-[var(--ww-element)]">DATA BANK // ECHO TUNING &amp; ENHANCE SIMULATOR</span>}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-6"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="ww-panel ww-panel--flat flex flex-col items-center justify-between p-4 md:col-span-5">
          <div className="grid w-full grid-cols-3 gap-2 text-xs">
            <select
              disabled={level > 0}
              value={cost}
              onChange={(e) => setCost(Number(e.target.value) as EchoCost)}
              className="rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/85 px-2 py-1 text-[var(--ww-paper)] disabled:opacity-50"
            >
              {[4, 3, 1].map((c) => (
                <option key={c} value={c} className="bg-[var(--ww-ink-1)] text-[var(--ww-paper)]">
                  COST {c}
                </option>
              ))}
            </select>
            <select
              disabled={level > 0}
              value={mainStatKey}
              onChange={(e) => setMainStatKey(e.target.value as MainStatKey)}
              className="col-span-2 rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/85 px-2 py-1 text-[var(--ww-paper)] disabled:opacity-50"
            >
              {MAIN_OPTS.map(([k]) => (
                <option key={k} value={k} className="bg-[var(--ww-ink-1)] text-[var(--ww-paper)]">
                  主词条：{MAIN_STAT_LABELS[k]}
                </option>
              ))}
            </select>
            <div className="col-span-3 flex items-center gap-2 rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/85 px-2 py-1">
              <SonataIcon name={sonataSet} size={18} className="shrink-0" />
              <select
                disabled={level > 0}
                value={sonataSet}
                onChange={(e) => setSonataSet(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-[var(--ww-paper)] outline-none disabled:opacity-50"
              >
                {SONATA_SETS.map((s) => (
                  <option key={s} value={s} className="bg-[var(--ww-ink-1)] text-[var(--ww-paper)]">
                    合鸣套装：{s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="relative my-2 flex items-center justify-center">
            <TuneReactorCanvas pulseTrigger={pulseTrigger} isJackpot={Boolean(banner?.isJackpot)} level={level} />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="ww-num text-[10px] tracking-[0.2em] text-[var(--ww-paper-faint)]">ENHANCE LV</span>
              <span className="ww-num text-4xl font-black text-[var(--ww-element)]">+{level}</span>
              <span className="ww-chip ww-chip--element ww-num mt-1 text-xs font-bold">
                {evalScore.score.toFixed(1)} 分 · {evalScore.grade}
              </span>
            </div>
          </div>

          <div className="ww-num flex w-full items-center justify-between text-[11px] text-[var(--ww-paper-dim)]">
            <span>累计消耗调谐器：{tuners}</span>
            <span>胚子编号 #{simCount}</span>
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-4 md:col-span-7">
          <div>
            <AnimatePresence mode="wait">
              {banner ? (
                <motion.div
                  key={pulseTrigger}
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className={`mb-3 flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold ${
                    banner.isJackpot
                      ? 'border-[rgba(232,199,123,0.7)] bg-[rgba(232,199,123,0.16)] text-[var(--ww-gold)] shadow-[0_0_20px_rgba(232,199,123,0.22)]'
                      : 'border-[rgba(var(--ww-element-rgb),0.4)] bg-[rgba(var(--ww-element-rgb),0.1)] text-[var(--ww-paper)]'
                  }`}
                >
                  <span>{banner.text}</span>
                  {banner.isJackpot && <CinnabarSeal>极品</CinnabarSeal>}
                </motion.div>
              ) : (
                <div className="ww-panel ww-panel--flat mb-3 px-3.5 py-2 text-xs text-[var(--ww-paper-dim)]">
                  点击下方「+5 强化并调谐」体验真实鸣潮 13 类副词条与 8 档离散 roll 值解锁演出。
                </div>
              )}
            </AnimatePresence>

            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((slotIdx) => {
                const d = evalScore.substatDetails[slotIdx]
                if (!d)
                  return (
                    <div
                      key={slotIdx}
                      className="flex h-12 items-center justify-between rounded-lg border border-dashed border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/45 px-3.5 text-xs text-[var(--ww-paper-faint)]"
                    >
                      <span>副词条槽位 0{slotIdx + 1} · 未调谐</span>
                      <span className="ww-num">+{(slotIdx + 1) * 5} 解锁</span>
                    </div>
                  )
                const isHigh = d.tierLabel === '满档' || d.tierLabel === '高档'
                return (
                  <motion.div
                    key={`${slotIdx}_${d.key}`}
                    initial={{ opacity: 0, x: 14, scale: 0.97 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={{ ...WW_SPRINGS.smooth, delay: Math.min(slotIdx * 0.035, 0.14) }}
                    className={`rounded-lg border px-3.5 py-2 text-xs ${
                      d.tierLabel === '满档'
                        ? 'border-[rgba(232,199,123,0.65)] bg-[rgba(232,199,123,0.12)]'
                        : isHigh && d.weight >= 0.6
                          ? 'border-[rgba(94,234,212,0.45)] bg-[rgba(94,234,212,0.08)]'
                          : 'border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--ww-paper)]">{d.label}</span>
                        {d.tierLabel === '满档' ? (
                          <CinnabarSeal>满档 T{d.tierIndex + 1}/{d.tierCount}</CinnabarSeal>
                        ) : (
                          <span className="ww-num rounded bg-[var(--ww-chip-bg)] px-1.5 py-0.5 text-[10px] text-[var(--ww-paper-dim)]">
                            {d.tierLabel} T{d.tierIndex + 1}/{d.tierCount}
                          </span>
                        )}
                      </div>
                      <div className="ww-num flex items-center gap-3">
                        <span className="text-sm font-black text-[var(--ww-paper)]">
                          {d.value}
                          {d.isPercent ? '%' : ''}
                        </span>
                        <span className="w-12 text-right font-bold text-[var(--ww-element)]">+{d.score.toFixed(1)}</span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ww-panel-border)]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(14, d.tierPercent)}%` }}
                        transition={WW_SPRINGS.smooth}
                        className="h-full rounded-full"
                        style={{
                          backgroundColor: d.tierLabel === '满档' ? '#e8c77b' : isHigh ? '#5eead4' : '#60a5fa'
                        }}
                      />
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </div>

          <div>
            <div className="ww-brush-divider mb-3" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={level >= 25}
                  onClick={tuneStep}
                  className="ww-btn ww-btn--primary flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5" /> +5 强化并调谐
                </button>
                <button
                  type="button"
                  disabled={level >= 25}
                  onClick={tuneAll25}
                  className="ww-btn ww-btn--seal flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" /> 一键 +25
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="ww-btn ww-btn--ghost flex items-center gap-1 px-3 py-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 换新胚子
                </button>
              </div>
              <button
                type="button"
                disabled={substats.length === 0 || saving}
                onClick={async () => {
                  if (saving) return
                  setSaving(true)
                  try {
                    await onSaveToInventory({
                      ...previewEcho,
                      id: `sim_${Date.now()}_${Math.floor(Math.random() * 999)}`
                    })
                    onClose()
                  } finally {
                    setSaving(false)
                  }
                }}
                className="ww-btn ww-btn--ghost flex items-center gap-1.5 border-[rgba(94,234,212,0.5)] bg-teal-500/15 px-3.5 py-2 text-xs font-bold text-[var(--solis-secondary)] hover:bg-teal-500/25 disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> 收入仓库 / 试穿对比
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  )
}
