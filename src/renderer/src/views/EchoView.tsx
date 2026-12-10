import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudDownload,
  Edit3,
  ImagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  X,
  Zap
} from 'lucide-react'
import { EchoEnhanceSimulatorModal } from '@renderer/components/effects/EchoEnhanceSimulatorModal'
import { ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import {
  ELEMENT_LABELS,
  MAIN_STAT_LABELS,
  RESONATOR_CATALOG,
  SONATA_SETS,
  SUBSTAT_META,
  WEAPON_CATALOG,
  getResonatorById
} from '@shared/data/wuwaCatalog'
import {
  compareEmbryoTryOn,
  evaluateResonatorBuild,
  rankAccountTopEchoes,
  scoreEchoItem
} from '@shared/engines/echoScoring'
import type {
  EchoCost,
  EchoItem,
  EchoSubstat,
  EchoWeightConfig,
  MainStatKey,
  ResonatorBuild,
  SubstatEvaluation,
  SubstatKey
} from '@shared/types/domain'

type LabTab = null | 'tryon' | 'top20' | 'weights' | 'kuro'

const SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_STAT_KEYS = Object.keys(MAIN_STAT_LABELS) as MainStatKey[]

const GRADE_COLORS: Record<string, string> = {
  ACE: '#e8c77b',
  SSS: '#5eead4',
  SS: '#60a5fa',
  S: '#c084fc',
  A: '#4ade80',
  B: '#94a3b8',
  C: '#64748b'
}

const TIER_COLORS: Record<string, string> = {
  满档: '#e8c77b',
  高档: '#5eead4',
  中档: '#60a5fa',
  低档: '#64748b'
}

function getRollTierPillStyle(sub: SubstatEvaluation): {
  label: string
  color: string
  bg: string
  border: string
} {
  const tierNum = sub.tierIndex + 1
  if (sub.tierIndex === sub.tierCount - 1) {
    return {
      label: `T${tierNum}`,
      color: '#e8c77b',
      bg: 'rgba(232,199,123,0.16)',
      border: 'rgba(232,199,123,0.38)'
    }
  }
  if (sub.tierPercent >= 65) {
    return {
      label: `T${tierNum}`,
      color: '#5eead4',
      bg: 'rgba(94,234,212,0.14)',
      border: 'rgba(94,234,212,0.32)'
    }
  }
  if (sub.tierPercent >= 35) {
    return {
      label: `T${tierNum}`,
      color: '#60a5fa',
      bg: 'rgba(96,165,250,0.14)',
      border: 'rgba(96,165,250,0.28)'
    }
  }
  return {
    label: `T${tierNum}`,
    color: '#94a3b8',
    bg: 'rgba(148,163,184,0.12)',
    border: 'rgba(148,163,184,0.22)'
  }
}

export function EchoView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const selectedResonatorId = useSolisStore((s) => s.selectedResonatorId)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
  const upsertEchoItem = useSolisStore((s) => s.upsertEchoItem)
  const deleteEchoItem = useSolisStore((s) => s.deleteEchoItem)
  const updateResonatorBuild = useSolisStore((s) => s.updateResonatorBuild)
  const updateCustomWeights = useSolisStore((s) => s.updateCustomWeights)
  const hotRules = useSolisStore((s) => s.hotRules)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const saveKuroToken = useSolisStore((s) => s.saveKuroToken)
  const syncKuroResonators = useSolisStore((s) => s.syncKuroResonators)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleResonatorSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [labTab, setLabTab] = useState<LabTab>(null)
  const [tryOnSlot, setTryOnSlot] = useState<number>(0)
  const [candidateEchoId, setCandidateEchoId] = useState<string>('')
  const [candidateCostFilter, setCandidateCostFilter] = useState<0 | EchoCost>(0)
  const [candidateSort, setCandidateSort] = useState<'score' | 'cost'>('score')
  const [top20Scope, setTop20Scope] = useState<'global' | 'current'>('global')
  const [top20CostFilter, setTop20CostFilter] = useState<0 | EchoCost>(0)
  const [editingEcho, setEditingEcho] = useState<{
    echo: EchoItem
    equipSlotIndex?: number
  } | null>(null)
  const [enhanceSimOpen, setEnhanceSimOpen] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [syncingKuro, setSyncingKuro] = useState(false)

  useEffect(() => {
    if (!editingEcho) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingEcho(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editingEcho])

  const inventory = activeProfile?.echoInventory ?? []
  const buildsMap = activeProfile?.builds ?? {}
  const meta = getResonatorById(selectedResonatorId) ?? RESONATOR_CATALOG[0]

  // 统计已配置/库街区同步的角色与声骸
  const populatedResonatorIds = useMemo(() => {
    const ids = new Set<string>()
    for (const [resId, b] of Object.entries(buildsMap)) {
      if (b?.equippedEchoIds?.some(Boolean)) {
        ids.add(resId)
      }
    }
    for (const echo of inventory) {
      if (echo.equippedBy) ids.add(echo.equippedBy)
    }
    return ids
  }, [buildsMap, inventory])

  const kuroSyncedStats = useMemo(() => {
    const kuroEchoes = inventory.filter(
      (e) => e.id.startsWith('kuro_') || Boolean(e.note?.includes('库街区'))
    )
    const kuroResIds = new Set<string>()
    for (const e of kuroEchoes) {
      if (e.equippedBy) kuroResIds.add(e.equippedBy)
    }
    for (const [resId, b] of Object.entries(buildsMap)) {
      if (b?.equippedEchoIds?.some((id) => Boolean(id && id.startsWith('kuro_')))) {
        kuroResIds.add(resId)
      }
    }
    return { echoCount: kuroEchoes.length, resonatorCount: kuroResIds.size }
  }, [inventory, buildsMap])

  // 仅在切换 UID 或首次同步出有声骸的角色时自动选中，不干扰用户手动切换空角色
  const autoSelectKeyRef = useRef<string>('')
  useEffect(() => {
    const key = `${activeProfile?.uid ?? ''}:${populatedResonatorIds.size}`
    if (populatedResonatorIds.size === 0 || autoSelectKeyRef.current === key) return
    autoSelectKeyRef.current = key
    const activeBuild = buildsMap[meta.id]
    const activeHasEchoes = Boolean(activeBuild?.equippedEchoIds?.some(Boolean))
    if (!activeHasEchoes) {
      const firstMatch = RESONATOR_CATALOG.find((r) => populatedResonatorIds.has(r.id))
      if (firstMatch && firstMatch.id !== selectedResonatorId) {
        setSelectedResonatorId(firstMatch.id)
      }
    }
  }, [activeProfile?.uid, populatedResonatorIds, buildsMap, meta.id, selectedResonatorId, setSelectedResonatorId])

  const quickBarResonators = useMemo(() => {
    const populated = RESONATOR_CATALOG.filter((r) => populatedResonatorIds.has(r.id))
    const fallback = RESONATOR_CATALOG.filter(
      (r) => r.rarity === 5 && !populatedResonatorIds.has(r.id)
    )
    return [...populated, ...fallback].slice(0, 8)
  }, [populatedResonatorIds])

  const currentBuild: ResonatorBuild = useMemo(() => {
    const existing = buildsMap[meta.id]
    if (existing) {
      return {
        ...existing,
        equippedEchoIds:
          Array.isArray(existing.equippedEchoIds) && existing.equippedEchoIds.length === 5
            ? existing.equippedEchoIds
            : [
                existing.equippedEchoIds?.[0] ?? null,
                existing.equippedEchoIds?.[1] ?? null,
                existing.equippedEchoIds?.[2] ?? null,
                existing.equippedEchoIds?.[3] ?? null,
                existing.equippedEchoIds?.[4] ?? null
              ]
      }
    }
    return {
      resonatorId: meta.id,
      level: 90,
      resonanceChain: 0,
      weaponName: meta.signatureWeapon ?? '千古洑流',
      weaponLevel: 90,
      weaponRank: 1,
      equippedEchoIds: [null, null, null, null, null]
    }
  }, [buildsMap, meta])

  const effectiveWeights: EchoWeightConfig = useMemo(() => {
    const hotOverride = hotRules.customWeightsOverride[meta.id]
    return {
      ...meta.defaultWeights,
      ...(hotOverride ?? {}),
      ...(currentBuild.customWeights ?? {})
    }
  }, [meta, hotRules.customWeightsOverride, currentBuild.customWeights])

  const buildReport = useMemo(
    () =>
      evaluateResonatorBuild(
        { ...currentBuild, customWeights: effectiveWeights },
        inventory,
        meta
      ),
    [currentBuild, effectiveWeights, inventory, meta]
  )

  const echoMap = useMemo(() => new Map(inventory.map((e) => [e.id, e])), [inventory])

  const candidatePool = useMemo(() => {
    const equippedId = currentBuild.equippedEchoIds[tryOnSlot]
    const list = inventory
      .filter((e) => e.id !== equippedId && (candidateCostFilter === 0 || e.cost === candidateCostFilter))
      .map((echo) => ({
        echo,
        evalScore: scoreEchoItem(echo, effectiveWeights)
      }))
    list.sort((a, b) =>
      candidateSort === 'score'
        ? b.evalScore.score - a.evalScore.score
        : b.echo.cost - a.echo.cost || b.evalScore.score - a.evalScore.score
    )
    return list
  }, [inventory, currentBuild.equippedEchoIds, tryOnSlot, candidateCostFilter, candidateSort, effectiveWeights])

  const selectedCandidate = useMemo(() => {
    if (candidateEchoId) {
      const found = candidatePool.find((item) => item.echo.id === candidateEchoId)
      if (found) return found.echo
    }
    return candidatePool[0]?.echo ?? null
  }, [candidatePool, candidateEchoId])

  const tryOnDiff = useMemo(() => {
    if (!selectedCandidate) return null
    return compareEmbryoTryOn(
      { ...currentBuild, customWeights: effectiveWeights },
      inventory,
      tryOnSlot,
      selectedCandidate
    )
  }, [currentBuild, effectiveWeights, inventory, tryOnSlot, selectedCandidate])

  const top20List = useMemo(() => {
    const ranked = rankAccountTopEchoes(inventory, {
      targetResonatorId: top20Scope === 'current' ? meta.id : undefined,
      customWeights: top20Scope === 'current' ? effectiveWeights : undefined,
      limit: 30
    })
    return ranked.filter((item) => top20CostFilter === 0 || item.echo.cost === top20CostFilter)
  }, [inventory, top20Scope, top20CostFilter, meta.id, effectiveWeights])

  const openNewEchoEditor = (slotIndex?: number) => {
    const defaultCost: EchoCost =
      slotIndex === 0 ? 4 : slotIndex === 1 || slotIndex === 2 ? 3 : 1
    const defaultMain: MainStatKey =
      defaultCost === 4 ? 'crit_rate' : defaultCost === 3 ? 'aero_dmg' : 'atk_pct'
    const defaultMainVal = defaultCost === 4 ? 22.0 : defaultCost === 3 ? 30.0 : 18.0
    const draft: EchoItem = {
      id: `echo_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: defaultCost === 4 ? '4C 声骸' : defaultCost === 3 ? '3C 声骸' : '1C 声骸',
      cost: defaultCost,
      level: 25,
      sonataSet: meta.recommendedSets[0] ?? SONATA_SETS[0],
      mainStatKey: defaultMain,
      mainStatValue: defaultMainVal,
      substats: [
        { key: 'crit_rate', value: 8.7 },
        { key: 'crit_dmg', value: 17.4 },
        { key: meta.scalingStat === 'hp' ? 'hp_pct' : 'atk_pct', value: 9.4 },
        { key: meta.primaryDmgType, value: 8.6 },
        { key: 'energy_regen', value: 9.2 }
      ]
    }
    setEditingEcho({ echo: draft, equipSlotIndex: slotIndex })
  }

  const handleSaveEditedEcho = async () => {
    if (!editingEcho) return
    await upsertEchoItem(
      editingEcho.echo,
      editingEcho.equipSlotIndex !== undefined
        ? { resonatorId: meta.id, slotIndex: editingEcho.equipSlotIndex }
        : undefined
    )
    setEditingEcho(null)
    pushToast('success', '已保存声骸')
  }

  const handleEquipCandidate = async () => {
    if (!selectedCandidate) return
    await updateResonatorBuild(meta.id, (prev) => {
      const nextSlots = [...prev.equippedEchoIds]
      nextSlots[tryOnSlot] = selectedCandidate.id
      return { ...prev, equippedEchoIds: nextSlots }
    })
    pushToast('success', `已换装 ${selectedCandidate.name}`)
  }

  const elemInfo = ELEMENT_LABELS[meta.element] ?? { label: '气动', color: '#34d399' }
  const activeVisual = resolveResonatorVisual(meta.id, resonatorArtMap, skinEnabledMap)
  const issues = buildReport.diagnostics.filter((d) => d.severity !== 'ok')

  return (
    <div className="space-y-5 pb-10">
      {/* 极简角色切换条 */}
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickBarResonators.map((r) => {
            const active = r.id === meta.id
            const hasEchoes = populatedResonatorIds.has(r.id)
            const rv = resolveResonatorVisual(r.id, resonatorArtMap, skinEnabledMap)
            return (
              <button
                key={r.id}
                onClick={() => setSelectedResonatorId(r.id)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[var(--solis-accent)] text-black font-semibold'
                    : 'bg-white/[0.04] text-[var(--solis-text-muted)] hover:bg-white/[0.08] hover:text-[var(--solis-text)]'
                }`}
              >
                {rv.avatarSrc && (
                  <img
                    src={rv.avatarSrc}
                    alt={r.name}
                    className="h-5 w-5 rounded-full object-cover object-top"
                  />
                )}
                <span>{r.name}</span>
                {hasEchoes && !active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                )}
              </button>
            )
          })}

          <select
            value={meta.id}
            onChange={(e) => setSelectedResonatorId(e.target.value)}
            className="rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-1 text-xs text-[var(--solis-text-muted)] outline-none focus:border-[var(--solis-accent)]"
          >
            {RESONATOR_CATALOG.map((r) => (
              <option key={r.id} value={r.id}>
                {populatedResonatorIds.has(r.id) ? `● ${r.name}` : r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {kuroSyncedStats.echoCount > 0 && (
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono-num text-[11px] tabular-nums text-emerald-300 lg:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              库街区 {kuroSyncedStats.resonatorCount} 角色 · {kuroSyncedStats.echoCount} 声骸
            </span>
          )}
          <button
            onClick={() => setEnhanceSimOpen(true)}
            className="flex items-center gap-1.5 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--solis-accent)] transition hover:brightness-110"
          >
            <Zap className="h-3.5 w-3.5" /> 调谐模拟
          </button>
          <button
            onClick={() => openNewEchoEditor()}
            className="solis-btn flex items-center gap-1 bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
          >
            <Plus className="h-3.5 w-3.5" /> 录入
          </button>
        </div>
      </div>

      {/* 主体：左侧沉浸式立绘玻璃展台 + 右侧 5 槽位声骸卡片 */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* 左栏：全身立绘 + 总评分 + 极简诊断 */}
        <div className="solis-card group flex flex-col overflow-hidden xl:col-span-4">
          <div
            className="relative h-[340px] w-full overflow-hidden"
            style={{
              background: `radial-gradient(circle at 50% 40%, ${elemInfo.color}36 0%, transparent 72%)`
            }}
          >
            {activeVisual.splashSrc && (
              <img
                src={activeVisual.splashSrc}
                alt={meta.name}
                className={`h-full w-full transition-transform duration-500 group-hover:scale-[1.03] ${
                  activeVisual.isTransparentCutout
                    ? 'object-contain object-bottom pt-3 drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]'
                    : 'object-cover object-[50%_15%]'
                }`}
              />
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--solis-bg)] via-[var(--solis-bg)]/45 to-transparent" />

            {/* 画册顶部悬浮控制（皮肤切换清晰可见） */}
            <div className="absolute right-3 top-3 flex items-center gap-1.5">
              {activeVisual.altSkin && !activeVisual.isCustom && (
                <button
                  onClick={() => toggleResonatorSkin(meta.id)}
                  className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-black/60 px-2.5 py-1 text-[11px] font-medium text-[var(--solis-accent)] backdrop-blur-md transition hover:bg-[var(--solis-accent)] hover:text-black"
                >
                  <Sparkles className="h-3 w-3" />
                  {activeVisual.altSkin.active ? '原皮' : activeVisual.altSkin.skinName}
                </button>
              )}
              <button
                onClick={() => setArtGalleryModal(true, meta.id)}
                title="更换立绘 / Pixiv"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/85 backdrop-blur-md transition hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative -mt-10 flex flex-1 flex-col justify-between p-5 pt-0">
            <div>
              <div className="flex items-end justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold">{meta.name}</h2>
                    <span
                      className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold text-black"
                      style={{ backgroundColor: elemInfo.color }}
                    >
                      <ElementSigil element={meta.element} className="h-3 w-3" />
                      {elemInfo.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--solis-text-muted)]">
                    <select
                      value={currentBuild.resonanceChain}
                      onChange={(e) =>
                        void updateResonatorBuild(meta.id, (prev) => ({
                          ...prev,
                          resonanceChain: Number(e.target.value)
                        }))
                      }
                      className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-[var(--solis-text)] outline-none"
                    >
                      {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                        <option key={c} value={c}>
                          {c} 链
                        </option>
                      ))}
                    </select>
                    <select
                      value={currentBuild.weaponName}
                      onChange={(e) =>
                        void updateResonatorBuild(meta.id, (prev) => ({
                          ...prev,
                          weaponName: e.target.value,
                          weaponCritRateBonus: undefined,
                          weaponCritDmgBonus: undefined,
                          weaponErBonus: undefined
                        }))
                      }
                      className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-[var(--solis-text)] outline-none"
                    >
                      {currentBuild.weaponName &&
                        !WEAPON_CATALOG.some(
                          (w) =>
                            w.weaponType === meta.weaponType &&
                            w.name === currentBuild.weaponName
                        ) && (
                          <option value={currentBuild.weaponName}>
                            {currentBuild.weaponName}
                          </option>
                        )}
                      {WEAPON_CATALOG.filter((w) => w.weaponType === meta.weaponType).map((w) => (
                        <option key={w.id} value={w.name}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="text-right font-mono-num tabular-nums">
                  <div
                    className="text-3xl font-black leading-none"
                    style={{ color: GRADE_COLORS[buildReport.grade] }}
                  >
                    {buildReport.totalScore.toFixed(1)}
                  </div>
                  <div
                    className="mt-1 text-xs font-bold"
                    style={{ color: GRADE_COLORS[buildReport.grade] }}
                  >
                    {buildReport.grade} · {buildReport.graduationPercent}%
                  </div>
                </div>
              </div>

              {/* 简洁进度条 */}
              <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, buildReport.graduationPercent)}%` }}
                  transition={SOLIS_SPRINGS.smooth}
                  className="h-full rounded-full"
                  style={{
                    background: `linear-gradient(90deg, var(--solis-secondary), ${GRADE_COLORS[buildReport.grade]})`
                  }}
                />
              </div>

              {/* 双暴与充能三联数值 */}
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3 text-center">
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">暴击</div>
                  <div
                    className={`font-mono-num mt-0.5 text-sm font-bold tabular-nums ${
                      buildReport.totalCritRate > 100 ? 'text-rose-400' : ''
                    }`}
                  >
                    {buildReport.totalCritRate}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">爆伤</div>
                  <div className="font-mono-num mt-0.5 text-sm font-bold tabular-nums text-[var(--solis-accent)]">
                    {buildReport.totalCritDmg}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--solis-text-dim)]">充能</div>
                  <div
                    className={`font-mono-num mt-0.5 text-sm font-bold tabular-nums ${
                      buildReport.totalEnergyRegen < meta.recommendedEr
                        ? 'text-orange-300'
                        : 'text-[var(--solis-secondary)]'
                    }`}
                  >
                    {buildReport.totalEnergyRegen}%
                  </div>
                </div>
              </div>

              {buildReport.activeSets.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                  {buildReport.activeSets
                    .filter((s) => s.bonus !== 'none')
                    .map((s) => (
                      <span
                        key={s.name}
                        className="rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-0.5 text-[var(--solis-text-muted)]"
                      >
                        {s.name}{' '}
                        <span className="font-mono-num font-semibold tabular-nums text-[var(--solis-accent)]">
                          {s.count}件
                        </span>
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* 极简诊断胶囊 */}
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              {issues.length === 0 ? (
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> 面板与循环达标
                </span>
              ) : (
                issues.map((d) => (
                  <span
                    key={d.id}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${
                      d.severity === 'error'
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-orange-500/15 text-orange-300'
                    }`}
                  >
                    <AlertTriangle className="h-3 w-3" /> {d.title}
                  </span>
                ))
              )}
              <span className="ml-auto font-mono-num text-[var(--solis-text-dim)]">
                COST {buildReport.totalCost}/12
              </span>
            </div>
          </div>
        </div>

        {/* 右栏：5 槽位玻璃声骸卡片 */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 xl:col-span-8">
          {[0, 1, 2, 3, 4].map((slotIndex) => {
            const echoId = currentBuild.equippedEchoIds[slotIndex]
            const echo = echoId ? echoMap.get(echoId) ?? null : null
            const scoreObj = buildReport.slotScores[slotIndex]

            if (!echo || !scoreObj) {
              return (
                <button
                  key={slotIndex}
                  onClick={() => openNewEchoEditor(slotIndex)}
                  className="solis-card flex min-h-[220px] flex-col items-center justify-center border-dashed p-5 text-xs text-[var(--solis-text-dim)] hover:text-[var(--solis-accent)]"
                >
                  <Plus className="mb-1.5 h-5 w-5" />
                  <span>槽位 {slotIndex + 1}</span>
                </button>
              )
            }

            return (
              <div
                key={slotIndex}
                className="solis-card group flex flex-col justify-between p-4 hover:-translate-y-0.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--solis-text-muted)]">
                        <span className="font-mono-num font-semibold text-[var(--solis-accent)]">
                          C{echo.cost}
                        </span>
                        <span className="truncate">{echo.sonataSet}</span>
                      </div>
                      <div className="mt-0.5 truncate text-sm font-semibold">{echo.name}</div>
                    </div>

                    <div className="text-right font-mono-num tabular-nums">
                      <span
                        className="text-lg font-bold"
                        style={{ color: GRADE_COLORS[scoreObj.grade] }}
                      >
                        {scoreObj.score.toFixed(1)}
                      </span>
                      <span
                        className="ml-1 text-[10px] font-bold"
                        style={{ color: GRADE_COLORS[scoreObj.grade] }}
                      >
                        {scoreObj.grade}
                      </span>
                    </div>
                  </div>

                  {/* 主词条 */}
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                    <span className="text-[var(--solis-text-muted)]">
                      {MAIN_STAT_LABELS[echo.mainStatKey] ?? echo.mainStatKey}
                    </span>
                    <span className="font-mono-num font-semibold tabular-nums">
                      {echo.mainStatValue}%
                    </span>
                  </div>

                  {/* 极简 5 副词条 + T1-T8 档位色彩胶囊 */}
                  <div className="mt-3 space-y-2">
                    {scoreObj.substatDetails.map((sub, idx) => {
                      const pill = getRollTierPillStyle(sub)
                      return (
                        <div key={`${sub.key}_${idx}`}>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`truncate ${
                                sub.weight >= 0.6
                                  ? 'text-[var(--solis-text)]'
                                  : sub.weight > 0
                                    ? 'text-[var(--solis-text-muted)]'
                                    : 'text-[var(--solis-text-dim)] opacity-55'
                              }`}
                            >
                              {sub.label}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className="font-mono-num rounded px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular-nums"
                                style={{
                                  color: pill.color,
                                  backgroundColor: pill.bg,
                                  border: `1px solid ${pill.border}`
                                }}
                              >
                                {pill.label}
                              </span>
                              <span className="font-mono-num w-11 text-right text-[11px] font-medium tabular-nums">
                                {sub.value}
                                {sub.isPercent ? '%' : ''}
                              </span>
                            </div>
                          </div>
                            <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.max(14, sub.tierPercent)}%`,
                                backgroundColor: TIER_COLORS[sub.tierLabel] ?? '#64748b'
                              }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end gap-3 border-t border-[var(--solis-border-subtle)] pt-2.5 text-[11px] opacity-65 transition group-hover:opacity-100">
                  <button
                    onClick={() => setEditingEcho({ echo, equipSlotIndex: slotIndex })}
                    className="flex items-center gap-1 hover:text-[var(--solis-accent)]"
                  >
                    <Edit3 className="h-3 w-3" /> 编辑
                  </button>
                  <button
                    onClick={() => {
                      setTryOnSlot(slotIndex)
                      setLabTab('tryon')
                    }}
                    className="flex items-center gap-1 text-[var(--solis-secondary)] hover:underline"
                  >
                    <Scale className="h-3 w-3" /> 试穿
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 按需展开的底部工具栏（默认收起，保持页面克制清爽） */}
      <div className="solis-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'tryon' as const, label: '胚子试穿', icon: Scale },
              { id: 'top20' as const, label: '极品 Top 20', icon: Trophy },
              { id: 'weights' as const, label: '词条权重', icon: Sliders },
              { id: 'kuro' as const, label: '库街区同步', icon: CloudDownload }
            ].map((t) => {
              const Icon = t.icon
              const active = labTab === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => setLabTab(active ? null : t.id)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[var(--solis-accent)] text-black font-semibold'
                      : 'bg-white/[0.04] text-[var(--solis-text-muted)] hover:bg-white/[0.08] hover:text-[var(--solis-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              )
            })}
          </div>
          {labTab && (
            <button
              onClick={() => setLabTab(null)}
              className="text-xs text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]"
            >
              收起
            </button>
          )}
        </div>

        <AnimatePresence>
          {labTab && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-4 border-t border-[var(--solis-border-subtle)] pt-4">
                {labTab === 'tryon' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1">
                          {[0, 1, 2, 3, 4].map((s) => (
                            <button
                              key={s}
                              onClick={() => setTryOnSlot(s)}
                              className={`rounded-full px-2.5 py-1 font-mono-num text-xs tabular-nums transition ${
                                tryOnSlot === s
                                  ? 'bg-[var(--solis-accent)] text-black font-semibold'
                                  : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                              }`}
                            >
                              #{s + 1}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1 text-[11px]">
                          {([0, 4, 3, 1] as const).map((c) => (
                            <button
                              key={c}
                              onClick={() => setCandidateCostFilter(c)}
                              className={`rounded-full px-2 py-0.5 font-mono-num tabular-nums transition ${
                                candidateCostFilter === c
                                  ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)] font-semibold'
                                  : 'text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]'
                              }`}
                            >
                              {c === 0 ? '全部' : `${c}C`}
                            </button>
                          ))}
                          <button
                            onClick={() =>
                              setCandidateSort((prev) => (prev === 'score' ? 'cost' : 'score'))
                            }
                            className="ml-1 rounded-full border border-[var(--solis-border-subtle)] px-2 py-0.5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                          >
                            {candidateSort === 'score' ? '按评分' : '按COST'}
                          </button>
                        </div>
                      </div>

                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {candidatePool.map(({ echo: cand, evalScore }) => (
                          <button
                            key={cand.id}
                            onClick={() => setCandidateEchoId(cand.id)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                              selectedCandidate?.id === cand.id
                                ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                                : 'border-[var(--solis-border-subtle)] bg-black/20 hover:border-[var(--solis-border)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-mono-num mr-1.5 text-[11px] font-semibold text-[var(--solis-accent)]">
                                C{cand.cost}
                              </span>
                              <span className="font-medium">{cand.name}</span>
                              <span className="ml-2 text-[11px] text-[var(--solis-text-dim)]">
                                {MAIN_STAT_LABELS[cand.mainStatKey]}
                              </span>
                            </div>
                            <span
                              className="font-mono-num shrink-0 text-[11px] font-bold tabular-nums"
                              style={{ color: GRADE_COLORS[evalScore.grade] }}
                            >
                              {evalScore.score.toFixed(1)} {evalScore.grade}
                            </span>
                          </button>
                        ))}
                        {candidatePool.length === 0 && (
                          <div className="py-6 text-center text-xs text-[var(--solis-text-dim)]">
                            当前筛选下无候选胚子
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-4 lg:col-span-7">
                      {tryOnDiff && selectedCandidate ? (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono-num text-[var(--solis-text-muted)] tabular-nums">
                                槽位 {tryOnSlot + 1} ({tryOnDiff.currentSlotScore.toFixed(1)})
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                              <span className="font-semibold text-[var(--solis-text)]">
                                {selectedCandidate.name}
                              </span>
                              <span className="font-mono-num font-bold tabular-nums text-[var(--solis-accent)]">
                                {tryOnDiff.candidateSlotScore.toFixed(1)}
                              </span>
                            </div>
                            <button
                              onClick={handleEquipCandidate}
                              className="solis-btn bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
                            >
                              确认换装
                            </button>
                          </div>
                          <div className="grid grid-cols-5 gap-2 text-center">
                            {[
                              { label: '评分', val: tryOnDiff.deltaScore, unit: '' },
                              { label: '毕业度', val: tryOnDiff.deltaGraduationPercent, unit: '%' },
                              { label: '暴击', val: tryOnDiff.deltaCritRate, unit: '%' },
                              { label: '爆伤', val: tryOnDiff.deltaCritDmg, unit: '%' },
                              { label: '充能', val: tryOnDiff.deltaEnergyRegen, unit: '%' }
                            ].map((s) => (
                              <div key={s.label} className="rounded-xl bg-white/[0.04] p-2.5">
                                <div className="text-[11px] text-[var(--solis-text-dim)]">{s.label}</div>
                                <div
                                  className={`font-mono-num mt-1 text-sm font-bold tabular-nums ${
                                    s.val > 0
                                      ? 'text-emerald-400'
                                      : s.val < 0
                                        ? 'text-rose-400'
                                        : 'text-[var(--solis-text-muted)]'
                                  }`}
                                >
                                  {s.val > 0 ? `+${s.val}` : s.val}
                                  {s.unit}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="py-8 text-center text-xs text-[var(--solis-text-dim)]">
                          暂无候选胚子
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {labTab === 'top20' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => setTop20Scope('global')}
                          className={`rounded-full px-3 py-1 transition ${
                            top20Scope === 'global'
                              ? 'bg-[var(--solis-accent)] text-black font-semibold'
                              : 'bg-white/5 text-[var(--solis-text-muted)]'
                          }`}
                        >
                          全角色最佳
                        </button>
                        <button
                          onClick={() => setTop20Scope('current')}
                          className={`rounded-full px-3 py-1 transition ${
                            top20Scope === 'current'
                              ? 'bg-[var(--solis-accent)] text-black font-semibold'
                              : 'bg-white/5 text-[var(--solis-text-muted)]'
                          }`}
                        >
                          仅看 {meta.name}
                        </button>
                      </div>

                      <div className="flex gap-1 text-[11px]">
                        {([0, 4, 3, 1] as const).map((c) => (
                          <button
                            key={c}
                            onClick={() => setTop20CostFilter(c)}
                            className={`rounded-full px-2.5 py-0.5 font-mono-num tabular-nums transition ${
                              top20CostFilter === c
                                ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)] font-semibold'
                                : 'text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]'
                            }`}
                          >
                            {c === 0 ? '全部' : `${c}C`}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                      {top20List.slice(0, 12).map((item, idx) => (
                        <div
                          key={item.echo.id}
                          className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3 text-xs transition hover:border-[var(--solis-border)]"
                        >
                          <div className="flex items-center justify-between font-mono-num tabular-nums">
                            <span className="text-[var(--solis-text-dim)]">#{idx + 1}</span>
                            <span
                              className="font-bold"
                              style={{ color: GRADE_COLORS[item.grade] }}
                            >
                              {item.score.toFixed(1)} {item.grade}
                            </span>
                          </div>
                          <div className="mt-1 truncate font-semibold">{item.echo.name}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                            {item.bestResonatorName} · C{item.echo.cost}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {labTab === 'weights' && (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button
                        onClick={() => void updateCustomWeights(meta.id, undefined)}
                        className="flex items-center gap-1 text-xs text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                      >
                        <RotateCcw className="h-3 w-3" /> 恢复默认
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {SUBSTAT_KEYS.map((key) => {
                        const w = effectiveWeights[key] ?? 0
                        return (
                          <div
                            key={key}
                            className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2 text-xs"
                          >
                            <span className="w-16 shrink-0 text-[var(--solis-text-muted)]">
                              {SUBSTAT_META[key].shortLabel}
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.05}
                              value={w}
                              onChange={(e) =>
                                void updateCustomWeights(meta.id, {
                                  ...effectiveWeights,
                                  [key]: Number(Number(e.target.value).toFixed(2))
                                })
                              }
                              className="flex-1 accent-[var(--solis-accent)]"
                            />
                            <span className="font-mono-num w-9 text-right text-[var(--solis-accent)]">
                              {w.toFixed(1)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {labTab === 'kuro' && (
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <input
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="粘贴库街区 Token（本地 DPAPI 加密）"
                      className="min-w-[260px] flex-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3.5 py-1.5 outline-none focus:border-[var(--solis-accent)]"
                    />
                    <button
                      onClick={async () => {
                        if (!tokenInput.trim()) return
                        await saveKuroToken({ token: tokenInput.trim(), uid: activeProfile?.uid })
                        setTokenInput('')
                      }}
                      className="rounded-full bg-[var(--solis-accent)] px-4 py-1.5 font-semibold text-black"
                    >
                      保存
                    </button>
                    <button
                      disabled={syncingKuro || !kuroStatus?.hasToken}
                      onClick={async () => {
                        setSyncingKuro(true)
                        await syncKuroResonators()
                        setSyncingKuro(false)
                      }}
                      className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] px-4 py-1.5 text-[var(--solis-accent)] disabled:opacity-40"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingKuro ? 'animate-spin' : ''}`} />
                      同步面板
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 声骸编辑器弹窗 (Portal) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {editingEcho && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setEditingEcho(null)}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl"
              >
                <motion.div
                  initial={{ scale: 0.96, y: 12 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.96, y: 8 }}
                  transition={SOLIS_SPRINGS.snappy}
                  onClick={(e) => e.stopPropagation()}
                  className="solis-card w-full max-w-lg p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-sm font-bold">编辑声骸</span>
                    <button
                      onClick={() => setEditingEcho(null)}
                      className="rounded-full p-1 text-[var(--solis-text-muted)] hover:bg-white/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        value={editingEcho.echo.name}
                        onChange={(e) =>
                          setEditingEcho({
                            ...editingEcho,
                            echo: { ...editingEcho.echo, name: e.target.value }
                          })
                        }
                        className="col-span-2 rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5"
                      />
                      <select
                        value={editingEcho.echo.cost}
                        onChange={(e) =>
                          setEditingEcho({
                            ...editingEcho,
                            echo: { ...editingEcho.echo, cost: Number(e.target.value) as EchoCost }
                          })
                        }
                        className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5"
                      >
                        <option value={4}>COST 4</option>
                        <option value={3}>COST 3</option>
                        <option value={1}>COST 1</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={editingEcho.echo.sonataSet}
                        onChange={(e) =>
                          setEditingEcho({
                            ...editingEcho,
                            echo: { ...editingEcho.echo, sonataSet: e.target.value }
                          })
                        }
                        className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2 py-1.5"
                      >
                        {SONATA_SETS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <select
                        value={editingEcho.echo.mainStatKey}
                        onChange={(e) =>
                          setEditingEcho({
                            ...editingEcho,
                            echo: { ...editingEcho.echo, mainStatKey: e.target.value as MainStatKey }
                          })
                        }
                        className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2 py-1.5"
                      >
                        {MAIN_STAT_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {MAIN_STAT_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step={0.1}
                        value={editingEcho.echo.mainStatValue}
                        onChange={(e) =>
                          setEditingEcho({
                            ...editingEcho,
                            echo: { ...editingEcho.echo, mainStatValue: Number(e.target.value) || 0 }
                          })
                        }
                        className="font-mono-num rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5"
                      />
                    </div>

                    <div className="space-y-1.5 rounded-xl bg-black/20 p-3">
                      {editingEcho.echo.substats.map((sub, idx) => {
                        const tiers = SUBSTAT_META[sub.key].tiers
                        return (
                          <div key={idx} className="flex items-center gap-2">
                            <select
                              value={sub.key}
                              onChange={(e) => {
                                const nextKey = e.target.value as SubstatKey
                                const nextSubs: EchoSubstat[] = editingEcho.echo.substats.map(
                                  (s, i) =>
                                    i === idx
                                      ? { key: nextKey, value: SUBSTAT_META[nextKey].tiers[4] ?? SUBSTAT_META[nextKey].tiers[0] }
                                      : s
                                )
                                setEditingEcho({
                                  ...editingEcho,
                                  echo: { ...editingEcho.echo, substats: nextSubs }
                                })
                              }}
                              className="w-32 rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2 py-1"
                            >
                              {SUBSTAT_KEYS.map((k) => (
                                <option key={k} value={k}>
                                  {SUBSTAT_META[k].shortLabel}
                                </option>
                              ))}
                            </select>
                            <select
                              value={sub.value}
                              onChange={(e) => {
                                const val = Number(e.target.value)
                                const nextSubs = editingEcho.echo.substats.map((s, i) =>
                                  i === idx ? { ...s, value: val } : s
                                )
                                setEditingEcho({
                                  ...editingEcho,
                                  echo: { ...editingEcho.echo, substats: nextSubs }
                                })
                              }}
                              className="font-mono-num flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2 py-1"
                            >
                              {tiers.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                  {SUBSTAT_META[sub.key].isPercent ? '%' : ''}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() =>
                                setEditingEcho({
                                  ...editingEcho,
                                  echo: {
                                    ...editingEcho.echo,
                                    substats: editingEcho.echo.substats.filter((_, i) => i !== idx)
                                  }
                                })
                              }
                              className="p-1 text-rose-400 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      })}
                      {editingEcho.echo.substats.length < 5 && (
                        <button
                          onClick={() =>
                            setEditingEcho({
                              ...editingEcho,
                              echo: {
                                ...editingEcho.echo,
                                substats: [...editingEcho.echo.substats, { key: 'atk_pct', value: 8.6 }]
                              }
                            })
                          }
                          className="text-[11px] text-[var(--solis-accent)] hover:underline"
                        >
                          + 添加词条
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button
                        onClick={() => {
                          void deleteEchoItem(editingEcho.echo.id)
                          setEditingEcho(null)
                        }}
                        className="text-rose-400 hover:underline"
                      >
                        删除此声骸
                      </button>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setEditingEcho(null)}
                          className="rounded-full border border-[var(--solis-border-subtle)] px-4 py-1.5 text-[var(--solis-text-muted)]"
                        >
                          取消
                        </button>
                        <button
                          onClick={handleSaveEditedEcho}
                          className="solis-btn bg-[var(--solis-accent)] px-4 py-1.5 font-semibold text-black"
                        >
                          保存
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <EchoEnhanceSimulatorModal
        open={enhanceSimOpen}
        onClose={() => setEnhanceSimOpen(false)}
        resonatorName={meta.name}
        defaultSet={meta.recommendedSets[0] ?? SONATA_SETS[0]}
        weights={effectiveWeights}
        onSaveToInventory={async (echo) => {
          await upsertEchoItem(echo)
          setCandidateEchoId(echo.id)
          setLabTab('tryon')
          pushToast('success', '已收入仓库，可试穿对比')
        }}
      />
    </div>
  )
}
