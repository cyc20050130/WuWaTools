import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Calculator, Sparkles } from 'lucide-react'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { computeVersionBudget } from '@shared/engines/dpPlanner'
import { analyzeGachaRecords, buildVersionSummaries } from '@shared/engines/gachaAnalytics'
import { EmptyImportCard, FiveStarChip, getPityColor } from './viewHelpers'

const TARGET_PRESETS = [
  { id: '0+0', label: '0+0', charCopies: 1, weaponCopies: 0 },
  { id: '0+1', label: '0+1', charCopies: 1, weaponCopies: 1 },
  { id: '2+1', label: '2+1', charCopies: 3, weaponCopies: 1 },
  { id: '6+1', label: '6+1', charCopies: 7, weaponCopies: 1 }
] as const

export function VersionView() {
  const records = useSolisStore((s) => s.activeProfile?.records)
  const versions = useSolisStore((s) => s.hotRules?.versions)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [versionDays, setVersionDays] = useState(42)
  const [existingAstrites, setExistingAstrites] = useState(4800)
  const [existingRadiantTides, setExistingRadiantTides] = useState(10)
  const [existingForgingTides, setExistingForgingTides] = useState(0)
  const [dailyActivity, setDailyActivity] = useState(true)
  const [luniteSubscription, setLuniteSubscription] = useState(true)
  const [pioneerPodcast, setPioneerPodcast] = useState(false)
  const [towerStars, setTowerStars] = useState(30)
  const [whimperingWastesAstrites, setWhimperingWastesAstrites] = useState(800)
  const [eventsAstrites, setEventsAstrites] = useState(4000)
  const [presetId, setPresetId] = useState<(typeof TARGET_PRESETS)[number]['id']>('0+1')

  const analytics = useMemo(() => analyzeGachaRecords(records ?? []), [records])
  const summaries = useMemo(() => buildVersionSummaries(records ?? [], versions ?? []), [records, versions])
  const reveal = useMemo(() => getCardRevealVariant(motionQuality), [motionQuality])
  const preset = TARGET_PRESETS.find((p) => p.id === presetId) ?? TARGET_PRESETS[1]

  const budget = useMemo(
    () =>
      computeVersionBudget({
        existingAstrites,
        existingRadiantTides,
        existingForgingTides,
        versionDays,
        dailyActivity,
        luniteSubscription,
        pioneerPodcast,
        towerStars,
        whimperingWastesAstrites,
        eventsAndExplorationAstrites: eventsAstrites,
        targetCopies: preset.charCopies,
        targetWeaponCopies: preset.weaponCopies,
        currentPity: analytics.currentLimitedCharPity,
        currentWeaponPity: analytics.banners['2']?.currentPity ?? 0,
        isGuaranteed: analytics.nextLimitedCharGuaranteed,
        bannerType: 'character'
      }),
    [
      existingAstrites, existingRadiantTides, existingForgingTides, versionDays, dailyActivity,
      luniteSubscription, pioneerPodcast, towerStars, whimperingWastesAstrites, eventsAstrites,
      preset, analytics
    ]
  )

  const probPct = Math.round(budget.dpSummary.targetSuccessProbability * 1000) / 10
  const probColor = probPct >= 80 ? '#4ade80' : probPct >= 50 ? '#e8c77b' : '#fb7185'

  const syncToConvene = () => {
    updatePlannerDraft({
      astrite: existingAstrites,
      radiantTide: existingRadiantTides,
      forgingTide: existingForgingTides,
      daysUntilEnd: versionDays,
      hasLuniteSub: luniteSubscription,
      hasPodcast: pioneerPodcast,
      eventAstrite: whimperingWastesAstrites + eventsAstrites,
      targetCharCopies: preset.charCopies,
      targetWeaponCopies: preset.weaponCopies
    })
    setActiveTab('convene')
    pushToast('success', `已同步版本预算（${budget.totalPulls} 抽 · 目标 ${preset.label}）至唤取总览`)
  }

  return (
    <div className="space-y-5 pb-10">
      <div className="solis-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[var(--solis-accent)]" />
            <span className="text-sm font-bold">版本星声预算 × DP 规划</span>
            <span className="font-mono-num rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-0.5 text-[11px] tabular-nums text-[var(--solis-text-muted)]">
              当前角色垫抽 {analytics.currentLimitedCharPity}/80{analytics.nextLimitedCharGuaranteed ? ' · 大保底' : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 p-0.5 text-xs">
              {TARGET_PRESETS.map((p) => (
                <button key={p.id} onClick={() => setPresetId(p.id)} className={`font-mono-num rounded-full px-3 py-1 font-semibold transition ${presetId === p.id ? 'bg-[var(--solis-accent)] text-black' : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'}`}>
                  {p.label}
                </button>
              ))}
            </div>
            <button onClick={syncToConvene} className="solis-btn flex items-center gap-1 bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-bold text-black hover:brightness-110">
              同步至唤取 <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              {[
                { label: '版本天数', val: versionDays, set: setVersionDays, step: 1, max: 90 },
                { label: '现有星声', val: existingAstrites, set: setExistingAstrites, step: 160, max: 200000 },
                { label: '浮金波纹', val: existingRadiantTides, set: setExistingRadiantTides, step: 1, max: 1000 },
                { label: '铸潮波纹', val: existingForgingTides, set: setExistingForgingTides, step: 1, max: 1000 },
                { label: '深塔星数', val: towerStars, set: setTowerStars, step: 3, max: 30 },
                { label: '海墟 / 活动星声', val: whimperingWastesAstrites + eventsAstrites, set: (v: number) => { setWhimperingWastesAstrites(0); setEventsAstrites(v) }, step: 200, max: 50000 }
              ].map((f) => (
                <label key={f.label} className="block rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 px-3 py-2">
                  <div className="text-[10px] text-[var(--solis-text-dim)]">{f.label}</div>
                  <input
                    type="number"
                    min={0}
                    max={f.max}
                    step={f.step}
                    value={f.val}
                    onChange={(e) => f.set(Math.max(0, Math.min(f.max, Number(e.target.value) || 0)))}
                    className="font-mono-num mt-0.5 w-full bg-transparent text-sm font-bold tabular-nums text-[var(--solis-text)] outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {[
                { label: '每日活跃 (60/天)', on: dailyActivity, toggle: () => setDailyActivity((v) => !v) },
                { label: '小月卡 (90/天)', on: luniteSubscription, toggle: () => setLuniteSubscription((v) => !v) },
                { label: '先约电台 (大月卡)', on: pioneerPodcast, toggle: () => setPioneerPodcast((v) => !v) }
              ].map((t) => (
                <button key={t.label} onClick={t.toggle} className={`rounded-full border px-3 py-1 transition ${t.on ? 'border-[var(--solis-border)] bg-[var(--solis-accent-soft)] font-semibold text-[var(--solis-accent)]' : 'border-[var(--solis-border-subtle)] bg-white/[0.03] text-[var(--solis-text-muted)]'}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 p-4 lg:col-span-5">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-[11px] text-[var(--solis-text-dim)]">版本总可用抽数</div>
                <div className="font-mono-num mt-0.5 text-3xl font-black tabular-nums text-[var(--solis-accent)]">
                  {budget.totalPulls} <span className="text-xs font-semibold text-[var(--solis-text-muted)]">抽</span>
                </div>
                <div className="font-mono-num text-[10px] tabular-nums text-[var(--solis-text-dim)]">
                  {budget.totalAstrites.toLocaleString()} 星声 + {budget.existingTidePulls} 球
                </div>
              </div>
              <div className="text-right font-mono-num tabular-nums">
                <div className="flex items-center justify-end gap-1 text-[11px] text-[var(--solis-text-dim)]"><Sparkles className="h-3 w-3 text-[var(--solis-secondary)]" />目标 {preset.label} 成功率</div>
                <div className="mt-0.5 text-3xl font-black leading-none" style={{ color: probColor }}>{probPct.toFixed(1)}%</div>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.min(100, Math.max(2, probPct))}%`, backgroundColor: probColor }} />
            </div>

            <div className="mt-3 flex items-center justify-between font-mono-num text-[11px] tabular-nums text-[var(--solis-text-muted)]">
              <span>期望 <b className="text-[var(--solis-text)]">{budget.dpSummary.expectedPulls}</b> 抽</span>
              <span>P50 <b className="text-[var(--solis-secondary)]">{budget.dpSummary.p50}</b></span>
              <span>P90 <b className="text-[var(--solis-accent)]">{budget.dpSummary.p90}</b></span>
            </div>
          </div>
        </div>
      </div>

      {summaries.length === 0 ? (
        <EmptyImportCard title="暂无历史版本唤取记录" onImport={() => setImportModalOpen(true)} />
      ) : (
        <motion.div variants={getStaggerContainer(motionQuality)} initial="hidden" animate="show" className="space-y-3.5">
          {summaries.map((v) => (
            <motion.div key={v.version} variants={reveal} className="solis-card p-5 transition hover:-translate-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-[var(--solis-accent)] px-3 py-0.5 font-mono-num text-xs font-bold tabular-nums text-black">{v.version}</span>
                  <span className="text-sm font-semibold tracking-tight">{v.title}</span>
                </div>
                <div className="flex items-center gap-5 font-mono-num text-xs tabular-nums text-[var(--solis-text-muted)]">
                  <span>{v.totalPulls.toLocaleString()} 抽</span>
                  <span className="font-semibold text-[var(--solis-accent)]">{v.fiveStars.length} 金</span>
                  {Number.isFinite(v.avgPity) && v.avgPity > 0 && <span style={{ color: getPityColor(v.avgPity) }}>均 {v.avgPity}</span>}
                </div>
              </div>
              {v.fiveStars.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {v.fiveStars.map((f, i) => (
                    <FiveStarChip key={`${f.record.id}_${i}`} name={f.record.name} pity={f.pity} artMap={artMap} skinMap={skinMap} size="md" />
                  ))}
                </div>
              )}
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  )
}
