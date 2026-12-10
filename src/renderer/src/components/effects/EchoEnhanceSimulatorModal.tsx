import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { RotateCcw, Save, Sparkles, X, Zap } from 'lucide-react'
import { HudCornerBrackets, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { MAIN_STAT_LABELS, SONATA_SETS, SUBSTAT_META } from '@shared/data/wuwaCatalog'
import { scoreEchoItem } from '@shared/engines/echoScoring'
import type {
  EchoCost,
  EchoItem,
  EchoSubstat,
  EchoWeightConfig,
  MainStatKey,
  SubstatKey
} from '@shared/types/domain'

interface EchoEnhanceSimulatorModalProps {
  open: boolean
  onClose: () => void
  resonatorName: string
  defaultSet: string
  weights: EchoWeightConfig
  onSaveToInventory: (echo: EchoItem) => Promise<void>
}

const ALL_SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_OPTIONS: { key: MainStatKey; val4: number; val3: number; val1: number }[] = [
  { key: 'crit_rate', val4: 22.0, val3: 22.0, val1: 18.0 },
  { key: 'crit_dmg', val4: 44.0, val3: 44.0, val1: 18.0 },
  { key: 'aero_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'spectro_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'havoc_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'fusion_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'glacio_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'electro_dmg', val4: 30.0, val3: 30.0, val1: 18.0 },
  { key: 'atk_pct', val4: 33.0, val3: 30.0, val1: 18.0 },
  { key: 'hp_pct', val4: 33.0, val3: 30.0, val1: 22.8 },
  { key: 'energy_regen', val4: 32.0, val3: 32.0, val1: 18.0 }
]

interface ShockParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  a: number
  color: string
  diamond: boolean
}

/**
 * 数据坞 · 声骸调谐核心反应堆 Canvas（帧率无关物理节奏 + 平滑充能弧 + 呼吸核心光晕 + 共鸣冲击波）
 */
function TuneReactorCanvas({
  pulseTrigger,
  isJackpot,
  level
}: {
  pulseTrigger: number
  isJackpot: boolean
  level: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const targetLevelRef = useRef(level)
  const burstRef = useRef<{
    ringR: number
    ringA: number
    echoR: number
    echoA: number
    particles: ShockParticle[]
    jackpot: boolean
  }>({
    ringR: 0,
    ringA: 0,
    echoR: 0,
    echoA: 0,
    particles: [],
    jackpot: false
  })

  useEffect(() => {
    targetLevelRef.current = level
  }, [level])

  useEffect(() => {
    if (pulseTrigger === 0) return
    const cx = 140
    const cy = 140
    const count = isJackpot ? 56 : 26
    const colors = isJackpot
      ? ['#fef08a', '#e8c77b', '#facc15', '#ffffff']
      : ['#5eead4', '#38bdf8', '#e8c77b']

    burstRef.current = {
      ringR: 28,
      ringA: 0.95,
      echoR: 16,
      echoA: isJackpot ? 0.72 : 0.42,
      jackpot: isJackpot,
      particles: Array.from({ length: count }, (_, i) => {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.22
        const spd = (isJackpot ? 2.4 : 1.5) + Math.random() * (isJackpot ? 4.4 : 2.6)
        return {
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 1.4 + Math.random() * (isJackpot ? 3.0 : 1.9),
          a: 1,
          color: colors[i % colors.length],
          diamond: isJackpot && i % 3 === 0
        }
      })
    }
  }, [pulseTrigger, isJackpot])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = 280 * dpr
    canvas.height = 280 * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    let angle = 0
    let displayLevel = targetLevelRef.current
    let lastTs = performance.now()
    let rafId = 0

    const draw = (now: number) => {
      const dt = Math.min((now - lastTs) / 16.6667, 2.5)
      lastTs = now

      const targetLv = targetLevelRef.current
      displayLevel += (targetLv - displayLevel) * Math.min(1, 0.14 * dt)
      if (Math.abs(targetLv - displayLevel) < 0.02) displayLevel = targetLv

      const progress = Math.max(0, Math.min(1, displayLevel / 25))
      angle += (0.0085 + progress * 0.011) * dt
      const breath = 0.5 + 0.5 * Math.sin(now * 0.0024)

      ctx.clearRect(0, 0, 280, 280)
      const cx = 140
      const cy = 140

      // 呼吸核心光晕（随等级由薄雾青平滑过渡到香槟金）
      const coreGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 98)
      const isMaxed = progress >= 0.98
      coreGrad.addColorStop(
        0,
        isMaxed
          ? `rgba(232, 199, 123, ${(0.18 + breath * 0.08).toFixed(3)})`
          : `rgba(94, 234, 212, ${(0.12 + breath * 0.06).toFixed(3)})`
      )
      coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = coreGrad
      ctx.beginPath()
      ctx.arc(cx, cy, 98, 0, Math.PI * 2)
      ctx.fill()

      // 充能底座轨道
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, 95, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)'
      ctx.lineWidth = 3.5
      ctx.stroke()
      ctx.restore()

      // 外圈盘古终端刻度环
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(angle)
      ctx.strokeStyle = isMaxed ? '#e8c77b' : '#5eead4'
      ctx.globalAlpha = 0.34 + breath * 0.1
      ctx.lineWidth = 1.25
      ctx.setLineDash([5, 7])
      ctx.beginPath()
      ctx.arc(0, 0, 110, 0, Math.PI * 2)
      ctx.stroke()

      // 内圈反向谐波环
      ctx.rotate(-angle * 1.95)
      ctx.setLineDash([14, 10])
      ctx.strokeStyle = '#e8c77b'
      ctx.globalAlpha = 0.46 + breath * 0.12
      ctx.lineWidth = 1.75
      ctx.beginPath()
      ctx.arc(0, 0, 81, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()

      // 平滑等级充能弧 + 尾迹星点
      if (progress > 0.005) {
        const startAng = -Math.PI / 2
        const endAng = startAng + Math.PI * 2 * progress
        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, cy, 95, startAng, endAng)
        ctx.strokeStyle = isMaxed ? '#e8c77b' : '#5eead4'
        ctx.lineWidth = 3.8
        ctx.lineCap = 'round'
        ctx.shadowColor = isMaxed ? 'rgba(232, 199, 123, 0.7)' : 'rgba(94, 234, 212, 0.6)'
        ctx.shadowBlur = 12
        ctx.stroke()

        const tipX = cx + Math.cos(endAng) * 95
        const tipY = cy + Math.sin(endAng) * 95
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      // 调谐冲击波与二阶回响波
      const b = burstRef.current
      if (b.ringA > 0.01) {
        b.ringR += (b.jackpot ? 4.4 : 3.2) * dt
        b.ringA *= Math.pow(0.925, dt)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = b.jackpot ? '#e8c77b' : '#5eead4'
        ctx.globalAlpha = b.ringA
        ctx.lineWidth = b.jackpot ? 3.0 : 1.8
        ctx.beginPath()
        ctx.arc(cx, cy, b.ringR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      if (b.echoA > 0.01) {
        b.echoR += (b.jackpot ? 2.9 : 2.1) * dt
        b.echoA *= Math.pow(0.935, dt)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = '#fef08a'
        ctx.globalAlpha = b.echoA * 0.75
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(cx, cy, b.echoR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      if (b.particles.length > 0) {
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        const drag = Math.pow(0.952, dt)
        const fade = Math.pow(0.945, dt)
        for (const p of b.particles) {
          if (p.a <= 0.01) continue
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vx *= drag
          p.vy *= drag
          p.a *= fade
          ctx.globalAlpha = p.a
          ctx.fillStyle = p.color
          if (p.diamond) {
            ctx.beginPath()
            ctx.moveTo(p.x, p.y - p.r * 1.45)
            ctx.lineTo(p.x + p.r * 0.85, p.y)
            ctx.lineTo(p.x, p.y + p.r * 1.45)
            ctx.lineTo(p.x - p.r * 0.85, p.y)
            ctx.closePath()
            ctx.fill()
          } else {
            ctx.beginPath()
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        ctx.restore()
      }

      rafId = requestAnimationFrame(draw)
    }

    rafId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafId)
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
  const [sonataSet, setSonataSet] = useState<string>(defaultSet || SONATA_SETS[0])
  const [mainStatKey, setMainStatKey] = useState<MainStatKey>('crit_dmg')
  const [level, setLevel] = useState<number>(0)
  const [substats, setSubstats] = useState<EchoSubstat[]>([])
  const [pulseTrigger, setPulseTrigger] = useState(0)
  const [lastRollBanner, setLastRollBanner] = useState<{
    text: string
    isJackpot: boolean
  } | null>(null)
  const [totalTunersSpent, setTotalTunersSpent] = useState(0)
  const [simCount, setSimCount] = useState(1)

  const mainStatValue = useMemo(() => {
    const found = MAIN_OPTIONS.find((m) => m.key === mainStatKey)
    if (!found) return 30
    return cost === 4 ? found.val4 : cost === 3 ? found.val3 : found.val1
  }, [mainStatKey, cost])

  const previewEcho: EchoItem = useMemo(
    () => ({
      id: `sim_echo_${Date.now()}`,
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

  const rollOneSubstat = (existing: EchoSubstat[]): { next: EchoSubstat; isJackpot: boolean; tierLabel: string } => {
    const used = new Set(existing.map((s) => s.key))
    const pool = ALL_SUBSTAT_KEYS.filter((k) => !used.has(k))
    const pickedKey = pool[Math.floor(Math.random() * pool.length)] ?? 'atk_pct'
    const tiers = SUBSTAT_META[pickedKey].tiers
    // 贴近真实鸣潮中段偏多、两端稀有的权重分布
    const tierIdx = Math.min(
      tiers.length - 1,
      Math.floor(Math.pow(Math.random(), 0.92) * tiers.length)
    )
    const value = tiers[tierIdx]
    const isMax = tierIdx === tiers.length - 1
    const isCrit = pickedKey === 'crit_rate' || pickedKey === 'crit_dmg'
    const isJackpot = isMax || (isCrit && tierIdx >= Math.floor(tiers.length * 0.6))
    const tierLabel = isMax ? '满档' : tierIdx >= tiers.length - 3 ? '高档' : '普通'
    return { next: { key: pickedKey, value }, isJackpot, tierLabel }
  }

  const handleTuneStep = () => {
    if (level >= 25 || substats.length >= 5) return
    const { next, isJackpot, tierLabel } = rollOneSubstat(substats)
    const nextSubs = [...substats, next]
    setSubstats(nextSubs)
    setLevel((lv) => Math.min(25, lv + 5))
    setTotalTunersSpent((t) => t + 10)
    setLastRollBanner({
      text: `${isJackpot ? '✦ 声痕共鸣！' : '调谐解锁：'}${SUBSTAT_META[next.key].shortLabel} +${next.value}${SUBSTAT_META[next.key].isPercent ? '%' : ''} (${tierLabel})`,
      isJackpot
    })
    setPulseTrigger((n) => n + 1)
  }

  const handleTuneAll25 = () => {
    if (level >= 25) return
    let cur = [...substats]
    let anyJackpot = false
    let added = 0
    while (cur.length < 5) {
      const r = rollOneSubstat(cur)
      cur.push(r.next)
      if (r.isJackpot) anyJackpot = true
      added += 1
    }
    setSubstats(cur)
    setLevel(25)
    setTotalTunersSpent((t) => t + added * 10)
    setLastRollBanner({
      text: anyJackpot ? '✦ 一键 +25 拉满 · 触发极品双暴/满档声痕共鸣！' : '已一键强化调谐至 +25（5 词条全解锁）',
      isJackpot: anyJackpot
    })
    setPulseTrigger((n) => n + 1)
  }

  const handleReset = () => {
    setLevel(0)
    setSubstats([])
    setLastRollBanner(null)
    setSimCount((c) => c + 1)
  }

  const handleSave = async () => {
    await onSaveToInventory({
      ...previewEcho,
      id: `sim_${Date.now()}_${Math.floor(Math.random() * 999)}`
    })
    onClose()
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.94, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card relative max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-6 shadow-2xl"
          >
            <HudCornerBrackets />

            <div className="mb-4 flex items-center justify-between border-b border-[var(--solis-border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <TacetMarkIcon className="h-6 w-6 text-[var(--solis-accent)]" />
                <div>
                  <div className="font-mono-num text-[10px] tracking-[0.2em] text-[var(--solis-accent)]">
                    DATA BANK // ECHO TUNING & ENHANCE SIMULATOR
                  </div>
                  <h2 className="text-base font-bold">
                    数据坞声骸强化调谐模拟器 · 当前按【{resonatorName}】权重实时评分
                  </h2>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* 左侧：声痕调谐核心反应堆 + 胚子配置 */}
              <div className="flex flex-col items-center justify-between rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4 md:col-span-5">
                <div className="grid w-full grid-cols-3 gap-2 text-xs">
                  <select
                    disabled={level > 0}
                    value={cost}
                    onChange={(e) => setCost(Number(e.target.value) as EchoCost)}
                    className="rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2 py-1 disabled:opacity-50"
                  >
                    <option value={4}>COST 4</option>
                    <option value={3}>COST 3</option>
                    <option value={1}>COST 1</option>
                  </select>
                  <select
                    disabled={level > 0}
                    value={mainStatKey}
                    onChange={(e) => setMainStatKey(e.target.value as MainStatKey)}
                    className="col-span-2 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2 py-1 disabled:opacity-50"
                  >
                    {MAIN_OPTIONS.map((m) => (
                      <option key={m.key} value={m.key}>
                        主词条：{MAIN_STAT_LABELS[m.key]}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={level > 0}
                    value={sonataSet}
                    onChange={(e) => setSonataSet(e.target.value)}
                    className="col-span-3 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2 py-1 disabled:opacity-50"
                  >
                    {SONATA_SETS.map((s) => (
                      <option key={s} value={s}>
                        合鸣套装：{s}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 核心 Canvas 反应堆 */}
                <div className="relative my-2 flex items-center justify-center">
                  <TuneReactorCanvas
                    pulseTrigger={pulseTrigger}
                    isJackpot={Boolean(lastRollBanner?.isJackpot)}
                    level={level}
                  />
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono-num text-[10px] tracking-[0.2em] text-[var(--solis-text-dim)]">
                      ENHANCE LV
                    </span>
                    <span className="font-mono-num text-4xl font-black text-[var(--solis-accent)]">
                      +{level}
                    </span>
                    <span className="mt-1 rounded bg-[var(--solis-accent-soft)] px-2 py-0.5 font-mono-num text-xs font-bold text-[var(--solis-accent)]">
                      {evalScore.score.toFixed(1)} 分 · {evalScore.grade}
                    </span>
                  </div>
                </div>

                <div className="flex w-full items-center justify-between font-mono-num text-[11px] text-[var(--solis-text-muted)]">
                  <span>累计消耗调谐器：{totalTunersSpent}</span>
                  <span>胚子编号 #{simCount}</span>
                </div>
              </div>

              {/* 右侧：5 条副词条动态解锁槽 + 调谐操作台 */}
              <div className="flex flex-col justify-between space-y-4 md:col-span-7">
                <div>
                  <AnimatePresence mode="wait">
                    {lastRollBanner ? (
                      <motion.div
                        key={pulseTrigger}
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        className={`mb-3 rounded border px-3.5 py-2 text-xs font-bold ${
                          lastRollBanner.isJackpot
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200 shadow-[0_0_20px_rgba(250,204,21,0.28)]'
                            : 'border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-text)]'
                        }`}
                      >
                        {lastRollBanner.text}
                      </motion.div>
                    ) : (
                      <div className="mb-3 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 px-3.5 py-2 text-xs text-[var(--solis-text-muted)]">
                        点击下方「+5 强化并调谐」体验真实鸣潮 13 类副词条与 8 档离散 roll 值解锁演出。
                      </div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-2">
                    {[0, 1, 2, 3, 4].map((slotIdx) => {
                      const detail = evalScore.substatDetails[slotIdx]
                      const unlockLv = (slotIdx + 1) * 5
                      if (!detail) {
                        return (
                          <div
                            key={slotIdx}
                            className="flex h-12 items-center justify-between rounded border border-dashed border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/35 px-3.5 text-xs text-[var(--solis-text-dim)]"
                          >
                            <span>副词条槽位 0{slotIdx + 1} · 未调谐</span>
                            <span className="font-mono-num">+{unlockLv} 解锁</span>
                          </div>
                        )
                      }

                      const isHigh = detail.tierLabel === '满档' || detail.tierLabel === '高档'
                      return (
                        <motion.div
                          key={`${slotIdx}_${detail.key}`}
                          initial={{ opacity: 0, x: 14, scale: 0.97 }}
                          animate={{ opacity: 1, x: 0, scale: 1 }}
                          transition={{ ...SOLIS_SPRINGS.smooth, delay: Math.min(slotIdx * 0.035, 0.14) }}
                          className={`rounded-xl border px-3.5 py-2 text-xs transition-colors ${
                            detail.tierLabel === '满档'
                              ? 'border-[var(--solis-accent)]/70 bg-[var(--solis-accent-soft)]'
                              : isHigh && detail.weight >= 0.6
                                ? 'border-[var(--solis-secondary)]/50 bg-[var(--solis-secondary)]/10'
                                : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{detail.label}</span>
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[10px]">
                                {detail.tierLabel} T{detail.tierIndex + 1}/{detail.tierCount}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 font-mono-num">
                              <span className="text-sm font-black">
                                {detail.value}
                                {detail.isPercent ? '%' : ''}
                              </span>
                              <span className="w-12 text-right font-bold text-[var(--solis-accent)]">
                                +{detail.score.toFixed(1)}
                              </span>
                            </div>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.max(14, detail.tierPercent)}%` }}
                              transition={SOLIS_SPRINGS.smooth}
                              className="h-full rounded-full"
                              style={{
                                backgroundColor:
                                  detail.tierLabel === '满档'
                                    ? '#e8c77b'
                                    : isHigh
                                      ? '#5eead4'
                                      : '#60a5fa'
                              }}
                            />
                          </div>
                        </motion.div>
                      )
                    })}
                  </div>
                </div>

                {/* 操作按钮栏 */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--solis-border-subtle)] pt-3">
                  <div className="flex gap-2">
                    <button
                      disabled={level >= 25}
                      onClick={handleTuneStep}
                      className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-2 text-xs font-bold text-black shadow-[0_0_16px_var(--solis-glow)] disabled:opacity-40"
                    >
                      <Zap className="h-3.5 w-3.5" /> +5 强化并调谐
                    </button>
                    <button
                      disabled={level >= 25}
                      onClick={handleTuneAll25}
                      className="solis-btn flex items-center gap-1.5 border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3.5 py-2 text-xs font-bold text-[var(--solis-accent)] disabled:opacity-40"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> 一键 +25
                    </button>
                    <button
                      onClick={handleReset}
                      className="flex items-center gap-1 rounded border border-[var(--solis-border-subtle)] px-3 py-2 text-xs text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> 换新胚子
                    </button>
                  </div>

                  <button
                    disabled={substats.length === 0}
                    onClick={() => void handleSave()}
                    className="solis-btn flex items-center gap-1.5 bg-[var(--solis-secondary)] px-3.5 py-2 text-xs font-bold text-black disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" /> 收入仓库 / 试穿对比
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
