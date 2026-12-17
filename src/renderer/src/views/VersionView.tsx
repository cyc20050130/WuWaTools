import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Calculator, Sparkles } from 'lucide-react'
import { CountUp } from '@renderer/components/wuwa/CountUp'
import { CinnabarSeal, CurrencyIcon, InkCloud } from '@renderer/components/wuwa/WuWaEmblems'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { computeVersionBudget } from '@shared/engines/dpPlanner'
import { analyzeGachaRecords, buildVersionSummaries } from '@shared/engines/gachaAnalytics'
import { EmptyImportCard, FiveStarChip, SegmentedPills, getPityColor } from './viewHelpers'

const TARGET_PRESETS = [
  { id: '0+0', label: '0+0', charCopies: 1, weaponCopies: 0 },
  { id: '0+1', label: '0+1', charCopies: 1, weaponCopies: 1 },
  { id: '2+1', label: '2+1', charCopies: 3, weaponCopies: 1 },
  { id: '6+1', label: '6+1', charCopies: 7, weaponCopies: 1 }
] as const

const clampInt = (raw: string, max: number) => {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(max, Math.floor(n))
}

export function VersionView() {
  const records = useSolisStore((s) => s.activeProfile?.records)
  const versions = useSolisStore((s) => s.hotRules?.versions)
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const updatePlannerDraft = useSolisStore((s) => s.updatePlannerDraft)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)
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

  const isLight = themeId === 'daybreak-light'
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
      existingAstrites,
      existingRadiantTides,
      existingForgingTides,
      versionDays,
      dailyActivity,
      luniteSubscription,
      pioneerPodcast,
      towerStars,
      whimperingWastesAstrites,
      eventsAstrites,
      preset,
      analytics
    ]
  )

  const rawProb = budget.dpSummary.targetSuccessProbability
  const probPct = Number.isFinite(rawProb) ? Math.max(0, Math.min(100, Math.round(rawProb * 1000) / 10)) : 0
  const probColor = isLight
    ? probPct >= 80
      ? '#0f766e'
      : probPct >= 50
        ? '#b47b1e'
        : '#b83227'
    : probPct >= 80
      ? '#5eead4'
      : probPct >= 50
        ? '#e8c77b'
        : '#d95346'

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
    <div className="space-y-5 pb-10 xl:pr-10">
      <div className="ww-panel ww-panel--hero ww-ticks relative overflow-hidden p-5">
        <InkCloud className="pointer-events-none absolute -right-8 -top-6 h-36 w-60 opacity-20" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Calculator className="h-4 w-4 text-[var(--ww-element,var(--solis-accent))]" />
            <span className="ww-title text-sm font-bold text-[var(--ww-paper,var(--solis-text))]">
              版本星声预算 × DP 规划
            </span>
            <span className="ww-chip ww-num text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
              当前角色垫抽 {analytics.currentLimitedCharPity}/80
            </span>
            {analytics.nextLimitedCharGuaranteed && <CinnabarSeal>大保底</CinnabarSeal>}
          </div>
          <div className="flex items-center gap-2">
            <SegmentedPills
              items={TARGET_PRESETS.map((p) => ({ id: p.id, label: p.label }))}
              value={presetId}
              onChange={setPresetId}
              compact
            />
            <button
              type="button"
              onClick={syncToConvene}
              className="ww-btn ww-btn--primary flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold"
            >
              同步至唤取 <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="ww-brush-divider my-4" />

        <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              {[
                { label: '版本天数', val: versionDays, set: setVersionDays, step: 1, max: 90, icon: null },
                { label: '现有星声', val: existingAstrites, set: setExistingAstrites, step: 160, max: 200000, icon: 'astrite' as const },
                { label: '浮金波纹', val: existingRadiantTides, set: setExistingRadiantTides, step: 1, max: 1000, icon: 'radiantTide' as const },
                { label: '铸潮波纹', val: existingForgingTides, set: setExistingForgingTides, step: 1, max: 1000, icon: 'forgingTide' as const },
                { label: '深塔星数', val: towerStars, set: setTowerStars, step: 3, max: 30, icon: null },
                {
                  label: '海墟 / 活动星声',
                  val: whimperingWastesAstrites + eventsAstrites,
                  set: (v: number) => {
                    setWhimperingWastesAstrites(0)
                    setEventsAstrites(v)
                  },
                  step: 200,
                  max: 50000,
                  icon: 'astrite' as const
                }
              ].map((f) => (
                <label
                  key={f.label}
                  className="block rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3 py-2 transition focus-within:border-[rgba(var(--ww-element-rgb,232,199,123),0.52)]"
                >
                  <div className="flex items-center gap-1.5 text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                    {f.icon && <CurrencyIcon kind={f.icon} size={13} />}
                    <span>{f.label}</span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={f.max}
                    step={f.step}
                    value={f.val}
                    onChange={(e) => f.set(clampInt(e.target.value, f.max))}
                    className="ww-num mt-0.5 w-full bg-transparent text-sm font-bold text-[var(--ww-paper,var(--solis-text))] outline-none"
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
                <button
                  key={t.label}
                  type="button"
                  onClick={t.toggle}
                  className={`ww-chip transition ${
                    t.on
                      ? 'ww-chip--element font-semibold'
                      : 'text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-paper,var(--solis-text))]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ww-panel--flat flex flex-col justify-between p-4 lg:col-span-5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">版本总可用抽数</div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <CountUp
                    value={budget.totalPulls}
                    className={`ww-num text-3xl font-black ${
                      isLight ? 'text-[#92400e]' : 'text-[var(--ww-element,var(--solis-accent))]'
                    }`}
                  />
                  <span className="text-xs font-semibold text-[var(--ww-paper-dim,var(--solis-text-muted))]">抽</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                  <span className="inline-flex items-center gap-1">
                    <CurrencyIcon kind="astrite" size={13} />
                    <CountUp value={budget.totalAstrites} className="ww-num" />
                  </span>
                  <span className="opacity-40">+</span>
                  <span className="inline-flex items-center gap-1">
                    <CurrencyIcon kind="radiantTide" size={13} />
                    <span className="ww-num">{budget.existingTidePulls} 球</span>
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-1 text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                  <Sparkles className={`h-3 w-3 ${isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}`} />
                  目标 {preset.label} 成功率
                </div>
                <div className="mt-0.5 text-3xl font-black leading-none" style={{ color: probColor }}>
                  <CountUp value={probPct} decimals={1} className="ww-num" />
                  <span className="text-lg">%</span>
                </div>
              </div>
            </div>

            <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[var(--ww-ink-3)]/70">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(2, probPct))}%`,
                  background: `linear-gradient(90deg, ${isLight ? '#0f766e' : 'var(--ww-jade, #5eead4)'}, ${probColor})`
                }}
              />
            </div>

            <div className="ww-num mt-3 flex items-center justify-between text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
              <span>
                期望 <b className="text-[var(--ww-paper,var(--solis-text))]">{budget.dpSummary.expectedPulls}</b> 抽
              </span>
              <span>
                P50 <b className={isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}>{budget.dpSummary.p50}</b>
              </span>
              <span>
                P90 <b className={isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}>{budget.dpSummary.p90}</b>
              </span>
            </div>
          </div>
        </div>
      </div>

      {summaries.length === 0 ? (
        <EmptyImportCard title="暂无历史版本唤取记录" onImport={() => setImportModalOpen(true)} />
      ) : (
        <motion.div
          variants={getStaggerContainer(motionQuality)}
          initial="hidden"
          animate="show"
          className="space-y-3"
        >
          {summaries.map((v, idx) => (
            <motion.div
              key={v.version}
              variants={reveal}
              className="ww-panel--flat p-5 transition hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="ww-chip ww-chip--element ww-num px-3 py-0.5 text-xs font-bold">{v.version}</span>
                  <span className="ww-title text-sm font-semibold text-[var(--ww-paper,var(--solis-text))]">
                    {v.title}
                  </span>
                  {idx === 0 && <CinnabarSeal>最新</CinnabarSeal>}
                </div>
                <div className="ww-num flex items-center gap-5 text-xs text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                  <span>{v.totalPulls.toLocaleString()} 抽</span>
                  <span className={`font-semibold ${isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}`}>
                    {v.fiveStars.length} 金
                  </span>
                  {Number.isFinite(v.avgPity) && v.avgPity > 0 && (
                    <span style={{ color: getPityColor(v.avgPity, isLight) }}>均 {v.avgPity}</span>
                  )}
                </div>
              </div>
              {v.fiveStars.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[var(--ww-panel-border)] pt-3">
                  {v.fiveStars.map((f, i) => (
                    <FiveStarChip
                      key={`${f.record.id}_${i}`}
                      name={f.record.name}
                      pity={f.pity}
                      artMap={artMap}
                      skinMap={skinMap}
                      size="md"
                      isLight={isLight}
                      onSelect={(id) => setFocusResonatorId(id)}
                    />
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
