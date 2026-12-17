import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudDownload,
  Edit3,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  ScanLine,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
  X,
  Zap
} from 'lucide-react'
import { EchoEnhanceSimulatorModal } from '@renderer/components/effects/EchoEnhanceSimulatorModal'
import { CountUp } from '@renderer/components/wuwa/CountUp'
import { CinnabarSeal, ElementSigil, InkCloud, SonataIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { getElementColor } from '@renderer/components/wuwa/elementTheme'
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
  scoreEchoItem,
  solveOptimalEchoLoadout
} from '@shared/engines/echoScoring'
import type {
  EchoCost,
  EchoItem,
  EchoItemScore,
  EchoSubstat,
  EchoWeightConfig,
  MainStatKey,
  OptimalLoadoutResult,
  ResonatorBuild,
  SubstatKey
} from '@shared/types/domain'
import {
  GRADE_COLORS,
  GRADE_COLORS_LIGHT,
  SegmentedPills,
  TIER_COLORS,
  getRollTierPill,
  getSonataAccent
} from './viewHelpers'

type LabTab = null | 'tryon' | 'top20' | 'weights' | 'kuro'

const SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_STAT_KEYS = Object.keys(MAIN_STAT_LABELS) as MainStatKey[]
const COST_PILLS = [
  { id: 0 as const, label: '全部' },
  { id: 4 as const, label: '4C' },
  { id: 3 as const, label: '3C' },
  { id: 1 as const, label: '1C' }
]
const LAB_TABS = [
  { id: 'tryon' as const, label: '胚子试穿', icon: Scale },
  { id: 'top20' as const, label: '极品 Top 20', icon: Trophy },
  { id: 'weights' as const, label: '词条权重', icon: Sliders },
  { id: 'kuro' as const, label: '库街区同步', icon: CloudDownload }
]

const EchoSlotCard = memo(function EchoSlotCard({
  slotIndex,
  echo,
  scoreObj,
  activeSetBonus,
  isLight,
  onNew,
  onEdit,
  onTryOn
}: {
  slotIndex: number
  echo: EchoItem | null
  scoreObj: EchoItemScore | null
  activeSetBonus: 'none' | '2pc' | '5pc'
  isLight: boolean
  onNew: (slot: number) => void
  onEdit: (echo: EchoItem, slot: number) => void
  onTryOn: (slot: number) => void
}) {
  if (!echo || !scoreObj) {
    return (
      <button
        type="button"
        onClick={() => onNew(slotIndex)}
        className="ww-panel--flat flex min-h-[228px] flex-col items-center justify-center border-dashed p-5 text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))] transition hover:border-[var(--ww-element,var(--solis-accent))] hover:text-[var(--ww-element,var(--solis-accent))]"
      >
        <Plus className="mb-1.5 h-5 w-5" />
        <span>槽位 {slotIndex + 1}</span>
      </button>
    )
  }

  const gradeColor = (isLight ? GRADE_COLORS_LIGHT : GRADE_COLORS)[scoreObj.grade] ?? '#a9a397'
  const sonataAccent = getSonataAccent(echo.sonataSet)
  const isSetLit = activeSetBonus !== 'none'

  return (
    <div
      style={{
        backgroundImage: `radial-gradient(circle at 12% 0%, rgba(${sonataAccent.rgb}, ${isSetLit ? 0.16 : 0.08}) 0%, transparent 58%)`,
        borderColor: isSetLit ? `rgba(${sonataAccent.rgb}, 0.44)` : undefined,
        boxShadow: isSetLit
          ? `inset 0 1px 0 rgba(${sonataAccent.rgb}, 0.32), 0 10px 28px -16px rgba(${sonataAccent.rgb}, 0.48)`
          : undefined
      }}
      className="ww-panel--flat group relative flex flex-col justify-between overflow-hidden p-4 transition duration-200 hover:-translate-y-0.5"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
              style={{
                borderColor: `rgba(${sonataAccent.rgb}, ${isSetLit ? 0.55 : 0.28})`,
                backgroundColor: `rgba(${sonataAccent.rgb}, ${isSetLit ? 0.16 : 0.08})`,
                color: sonataAccent.color,
                boxShadow: isSetLit ? `0 0 14px -4px rgba(${sonataAccent.rgb}, 0.65)` : undefined
              }}
            >
              <SonataIcon name={echo.sonataSet} size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                <span className="ww-num font-bold" style={{ color: isLight ? '#92400e' : sonataAccent.color }}>
                  C{echo.cost}
                </span>
                <span className="truncate">{echo.sonataSet}</span>
                {isSetLit && (
                  <span
                    className="ww-num shrink-0 rounded px-1 py-0 text-[9px] font-bold"
                    style={{
                      color: isLight ? '#171a21' : sonataAccent.color,
                      backgroundColor: `rgba(${sonataAccent.rgb}, 0.2)`,
                      border: `1px solid rgba(${sonataAccent.rgb}, 0.45)`
                    }}
                  >
                    {activeSetBonus === '5pc' ? '5件' : '2件'}
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate text-sm font-semibold text-[var(--ww-paper,var(--solis-text))]">
                {echo.name}
              </div>
            </div>
          </div>

          <div className="ww-num shrink-0 text-right" style={{ color: gradeColor }}>
            <span className="text-lg font-bold">{scoreObj.score.toFixed(1)}</span>
            <span className="ml-1 text-[10px] font-bold">{scoreObj.grade}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-xs">
          <span className="text-[var(--ww-paper-dim,var(--solis-text-muted))]">
            {MAIN_STAT_LABELS[echo.mainStatKey] ?? echo.mainStatKey}
          </span>
          <span className="ww-num font-semibold text-[var(--ww-paper,var(--solis-text))]">{echo.mainStatValue}%</span>
        </div>

        <div className="mt-3 space-y-2">
          {scoreObj.substatDetails.map((sub, i) => {
            const pill = getRollTierPill(sub, isLight)
            return (
              <div key={`${sub.key}_${i}`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`truncate ${
                      sub.weight >= 0.6
                        ? 'text-[var(--ww-paper,var(--solis-text))]'
                        : sub.weight > 0
                          ? 'text-[var(--ww-paper-dim,var(--solis-text-muted))]'
                          : 'text-[var(--ww-paper-faint,var(--solis-text-dim))] opacity-55'
                    }`}
                  >
                    {sub.label}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="ww-num rounded px-1.5 py-[1px] text-[10px] font-bold leading-tight tracking-tight"
                      style={{
                        color: pill.color,
                        backgroundColor: pill.bg,
                        border: `1px solid ${pill.border}`,
                        boxShadow: pill.isMax ? '0 0 8px rgba(232,199,123,0.34)' : undefined
                      }}
                    >
                      {pill.label}
                    </span>
                    <span className="ww-num w-11 text-right text-[11px] font-medium text-[var(--ww-paper,var(--solis-text))]">
                      {sub.value}
                      {sub.isPercent ? '%' : ''}
                    </span>
                  </div>
                </div>
                <div className="mt-1 h-[2.5px] w-full overflow-hidden rounded-full bg-[var(--ww-ink-3)]/70">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(14, sub.tierPercent)}%`,
                      backgroundColor: TIER_COLORS[sub.tierLabel] ?? '#6d6a63'
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-3 border-t border-[var(--ww-panel-border)] pt-2.5 text-[11px] opacity-75 transition group-hover:opacity-100">
        <button
          type="button"
          onClick={() => onEdit(echo, slotIndex)}
          className="flex items-center gap-1 text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-element,var(--solis-accent))]"
        >
          <Edit3 className="h-3 w-3" /> 编辑
        </button>
        <button
          type="button"
          onClick={() => onTryOn(slotIndex)}
          className={`flex items-center gap-1 hover:underline ${
            isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'
          }`}
        >
          <Scale className="h-3 w-3" /> 试穿
        </button>
      </div>
    </div>
  )
})

export function EchoView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const themeId = useSolisStore((s) => s.appearance.themeId)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const selectedResonatorId = useSolisStore((s) => s.selectedResonatorId)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)
  const saveActiveProfile = useSolisStore((s) => s.saveActiveProfile)
  const upsertEchoItem = useSolisStore((s) => s.upsertEchoItem)
  const deleteEchoItem = useSolisStore((s) => s.deleteEchoItem)
  const updateResonatorBuild = useSolisStore((s) => s.updateResonatorBuild)
  const updateCustomWeights = useSolisStore((s) => s.updateCustomWeights)
  const customWeightsOverride = useSolisStore((s) => s.hotRules.customWeightsOverride)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const saveKuroToken = useSolisStore((s) => s.saveKuroToken)
  const syncKuroResonators = useSolisStore((s) => s.syncKuroResonators)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [labTab, setLabTab] = useState<LabTab>(null)
  const [tryOnSlot, setTryOnSlot] = useState(0)
  const [candidateEchoId, setCandidateEchoId] = useState('')
  const [candCost, setCandCost] = useState<0 | EchoCost>(0)
  const [candSort, setCandSort] = useState<'score' | 'cost'>('score')
  const [top20Scope, setTop20Scope] = useState<'global' | 'current'>('global')
  const [top20Cost, setTop20Cost] = useState<0 | EchoCost>(0)
  const [editing, setEditing] = useState<{ echo: EchoItem; equipSlotIndex?: number; ocrConfidence?: number } | null>(null)
  const [enhanceOpen, setEnhanceOpen] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [syncingKuro, setSyncingKuro] = useState(false)
  const [optimalResult, setOptimalResult] = useState<OptimalLoadoutResult | null>(null)
  const [ocrScanning, setOcrScanning] = useState(false)
  const [splashErr, setSplashErr] = useState(false)

  const isLight = themeId === 'daybreak-light'

  const pickResonator = (id: string) => {
    setSelectedResonatorId(id)
    setFocusResonatorId(id)
  }

  useEffect(() => {
    setOptimalResult(null)
  }, [selectedResonatorId])

  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const inventory = activeProfile?.echoInventory ?? []
  const buildsMap = activeProfile?.builds ?? {}
  const meta = useMemo(
    () => getResonatorById(selectedResonatorId) ?? RESONATOR_CATALOG[0],
    [selectedResonatorId, catalogRevision]
  )

  const populatedIds = useMemo(() => {
    const ids = new Set<string>()
    for (const [id, b] of Object.entries(buildsMap)) if (b?.equippedEchoIds?.some(Boolean)) ids.add(id)
    for (const e of inventory) if (e.equippedBy) ids.add(e.equippedBy)
    return ids
  }, [buildsMap, inventory])

  const kuroStats = useMemo(() => {
    const kuroEchoes = inventory.filter((e) => e.id.startsWith('kuro_') || Boolean(e.note?.includes('库街区')))
    const resIds = new Set<string>()
    for (const e of kuroEchoes) if (e.equippedBy) resIds.add(e.equippedBy)
    for (const [id, b] of Object.entries(buildsMap))
      if (b?.equippedEchoIds?.some((eid) => eid?.startsWith('kuro_'))) resIds.add(id)
    return { echoes: kuroEchoes.length, resonators: resIds.size }
  }, [inventory, buildsMap])

  const autoKeyRef = useRef('')
  useEffect(() => {
    const key = `${activeProfile?.uid ?? ''}:${populatedIds.size}`
    if (populatedIds.size === 0 || autoKeyRef.current === key) return
    autoKeyRef.current = key
    if (!buildsMap[meta.id]?.equippedEchoIds?.some(Boolean)) {
      const first = RESONATOR_CATALOG.find((r) => populatedIds.has(r.id))
      if (first && first.id !== selectedResonatorId) {
        setSelectedResonatorId(first.id)
        setFocusResonatorId(first.id)
      }
    }
  }, [activeProfile?.uid, populatedIds, buildsMap, meta.id, selectedResonatorId, setSelectedResonatorId, setFocusResonatorId, catalogRevision])

  const quickBar = useMemo(() => {
    const pop = RESONATOR_CATALOG.filter((r) => populatedIds.has(r.id))
    return [...pop, ...RESONATOR_CATALOG.filter((r) => r.rarity === 5 && !populatedIds.has(r.id))].slice(0, 8)
  }, [populatedIds, catalogRevision])

  const currentBuild: ResonatorBuild = useMemo(() => {
    const existing = buildsMap[meta.id]
    if (existing)
      return { ...existing, equippedEchoIds: [0, 1, 2, 3, 4].map((i) => existing.equippedEchoIds?.[i] ?? null) }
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

  const weights: EchoWeightConfig = useMemo(
    () => ({
      ...meta.defaultWeights,
      ...(customWeightsOverride[meta.id] ?? {}),
      ...(currentBuild.customWeights ?? {})
    }),
    [meta, customWeightsOverride, currentBuild.customWeights]
  )
  const report = useMemo(
    () => evaluateResonatorBuild({ ...currentBuild, customWeights: weights }, inventory, meta),
    [currentBuild, weights, inventory, meta]
  )
  const echoMap = useMemo(() => new Map(inventory.map((e) => [e.id, e])), [inventory])

  const activeSetBonusByName = useMemo(() => {
    const map = new Map<string, 'none' | '2pc' | '5pc'>()
    for (const s of report.activeSets) map.set(s.name, s.bonus)
    return map
  }, [report.activeSets])

  const candidatePool = useMemo(() => {
    const eqId = currentBuild.equippedEchoIds[tryOnSlot]
    return inventory
      .filter((e) => e.id !== eqId && (candCost === 0 || e.cost === candCost))
      .map((echo) => ({ echo, evalScore: scoreEchoItem(echo, weights) }))
      .sort((a, b) =>
        candSort === 'score'
          ? b.evalScore.score - a.evalScore.score
          : b.echo.cost - a.echo.cost || b.evalScore.score - a.evalScore.score
      )
  }, [inventory, currentBuild.equippedEchoIds, tryOnSlot, candCost, candSort, weights])

  const selectedCand = useMemo(
    () => candidatePool.find((x) => x.echo.id === candidateEchoId)?.echo ?? candidatePool[0]?.echo ?? null,
    [candidatePool, candidateEchoId]
  )
  const tryOnDiff = useMemo(
    () =>
      selectedCand
        ? compareEmbryoTryOn({ ...currentBuild, customWeights: weights }, inventory, tryOnSlot, selectedCand)
        : null,
    [currentBuild, weights, inventory, tryOnSlot, selectedCand]
  )
  const top20List = useMemo(
    () =>
      rankAccountTopEchoes(inventory, {
        targetResonatorId: top20Scope === 'current' ? meta.id : undefined,
        customWeights: top20Scope === 'current' ? weights : undefined,
        limit: 30
      }).filter((x) => top20Cost === 0 || x.echo.cost === top20Cost),
    [inventory, top20Scope, top20Cost, meta.id, weights, catalogRevision]
  )

  const openNewEditor = (slotIndex?: number) => {
    const cost: EchoCost = slotIndex === 0 ? 4 : slotIndex === 1 || slotIndex === 2 ? 3 : 1
    setEditing({
      equipSlotIndex: slotIndex,
      echo: {
        id: `echo_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        name: `${cost}C 声骸`,
        cost,
        level: 25,
        sonataSet: meta.recommendedSets[0] ?? SONATA_SETS[0],
        mainStatKey: cost === 4 ? 'crit_rate' : cost === 3 ? 'aero_dmg' : 'atk_pct',
        mainStatValue: cost === 4 ? 22 : cost === 3 ? 30 : 18,
        substats: [
          { key: 'crit_rate', value: 8.7 },
          { key: 'crit_dmg', value: 17.4 },
          { key: meta.scalingStat === 'hp' ? 'hp_pct' : 'atk_pct', value: 9.4 },
          { key: meta.primaryDmgType, value: 8.6 },
          { key: 'energy_regen', value: 9.2 }
        ]
      }
    })
  }

  const saveEdited = async () => {
    if (!editing) return
    const sanitized: EchoItem = {
      ...editing.echo,
      name: editing.echo.name.trim() || `${editing.echo.cost}C 声骸`,
      mainStatValue: Number.isFinite(editing.echo.mainStatValue) ? Math.max(0, editing.echo.mainStatValue) : 0,
      sonataSet: editing.echo.sonataSet || SONATA_SETS[0],
      substats: editing.echo.substats.slice(0, 5),
      equippedBy: editing.equipSlotIndex !== undefined ? meta.id : editing.echo.equippedBy
    }
    await upsertEchoItem(
      sanitized,
      editing.equipSlotIndex !== undefined ? { resonatorId: meta.id, slotIndex: editing.equipSlotIndex } : undefined
    )
    setEditing(null)
    pushToast('success', '已保存声骸')
  }

  const equipCandidate = async () => {
    if (!selectedCand || !activeProfile) return
    const displacedId = currentBuild.equippedEchoIds[tryOnSlot]
    const nextSlots = currentBuild.equippedEchoIds.map((id, idx) => {
      if (idx === tryOnSlot) return selectedCand.id
      return id === selectedCand.id ? null : id
    })
    const nextBuilds: Record<string, ResonatorBuild> = {}
    for (const [rid, b] of Object.entries(activeProfile.builds)) {
      if (rid === meta.id) continue
      const hasCand = b.equippedEchoIds.includes(selectedCand.id)
      nextBuilds[rid] = hasCand
        ? { ...b, equippedEchoIds: b.equippedEchoIds.map((id) => (id === selectedCand.id ? null : id)) }
        : b
    }
    nextBuilds[meta.id] = { ...currentBuild, equippedEchoIds: nextSlots }

    const nextInv = activeProfile.echoInventory.map((e) => {
      if (e.id === selectedCand.id) return { ...e, equippedBy: meta.id }
      if (e.id === displacedId && e.equippedBy === meta.id) return { ...e, equippedBy: undefined }
      return e
    })
    await saveActiveProfile({ ...activeProfile, echoInventory: nextInv, builds: nextBuilds })
    pushToast('success', `已换装 ${selectedCand.name}`)
  }

  const handleSolveOptimal = () => {
    if (inventory.length === 0) {
      pushToast('info', '仓库暂无声骸，请先同步库街区或录入声骸')
      return
    }
    const res = solveOptimalEchoLoadout(meta.id, inventory, {
      customWeights: weights,
      currentEquippedIds: currentBuild.equippedEchoIds.filter((x): x is string => Boolean(x)),
      maxCost: 12,
      allowEquippedByOthers: true
    })
    setOptimalResult(res)
  }

  const handleApplyOptimal = async () => {
    if (!optimalResult || !activeProfile) return
    const nextIds: (string | null)[] = [0, 1, 2, 3, 4].map((i) => optimalResult.selectedIds[i] ?? null)
    const selectedSet = new Set(optimalResult.selectedIds)

    const nextBuilds: Record<string, ResonatorBuild> = {}
    for (const [rid, b] of Object.entries(activeProfile.builds)) {
      if (rid === meta.id) continue
      const touched = b.equippedEchoIds.some((id) => Boolean(id && selectedSet.has(id)))
      nextBuilds[rid] = touched
        ? { ...b, equippedEchoIds: b.equippedEchoIds.map((id) => (id && selectedSet.has(id) ? null : id)) }
        : b
    }
    nextBuilds[meta.id] = { ...currentBuild, equippedEchoIds: nextIds }

    const nextInv = activeProfile.echoInventory.map((e) => {
      if (selectedSet.has(e.id)) return { ...e, equippedBy: meta.id }
      if (e.equippedBy === meta.id) return { ...e, equippedBy: undefined }
      return e
    })

    await saveActiveProfile(
      { ...activeProfile, echoInventory: nextInv, builds: nextBuilds },
      { createSnapshot: true, reason: `应用最优配装 · ${meta.name}` }
    )
    setOptimalResult(null)
    pushToast('success', `已应用最优配装（COST ${optimalResult.totalCost}/12 · ${optimalResult.optimalScore.toFixed(1)} 分）`)
  }

  const handleOcrEcho = async () => {
    if (!window.solisApi?.ocrEchoScreenshot) {
      pushToast('info', '截图 OCR 仅在桌面端可用')
      return
    }
    if (ocrScanning) return
    setOcrScanning(true)
    try {
      const res = await window.solisApi.ocrEchoScreenshot()
      if (res.success && res.echo) {
        const emptySlot = currentBuild.equippedEchoIds.findIndex((id) => !id)
        const ocrEcho: EchoItem = {
          ...res.echo,
          name: res.echo.name?.trim() || `${res.echo.cost}C 声骸`,
          sonataSet: res.echo.sonataSet || meta.recommendedSets[0] || SONATA_SETS[0],
          mainStatValue: Number.isFinite(res.echo.mainStatValue) ? Math.max(0, res.echo.mainStatValue) : 0,
          substats: (res.echo.substats ?? []).slice(0, 5)
        }
        setEditing({
          echo: ocrEcho,
          equipSlotIndex: emptySlot >= 0 ? emptySlot : undefined,
          ocrConfidence: res.confidence
        })
        pushToast('success', res.message)
      } else if (!res.message.includes('取消')) {
        pushToast('warning', res.message)
      }
    } finally {
      setOcrScanning(false)
    }
  }

  const elemToken = getElementColor(meta.element)
  const elem = { label: ELEMENT_LABELS[meta.element]?.label ?? elemToken.labelZh, color: elemToken.hex }
  const visual = resolveResonatorVisual(meta.id, artMap, skinMap)
  useEffect(() => {
    setSplashErr(false)
  }, [visual.splashSrc])

  const issues = report.diagnostics.filter((d) => d.severity !== 'ok')
  const weaponChoices = useMemo(
    () => WEAPON_CATALOG.filter((w) => w.weaponType === meta.weaponType),
    [meta.weaponType, catalogRevision]
  )
  const gradeColor = (isLight ? GRADE_COLORS_LIGHT : GRADE_COLORS)[report.grade] ?? '#a9a397'
  const showSplash = Boolean(visual.splashSrc && !splashErr)

  return (
    <div className="space-y-5 pb-10 xl:pr-8">
      <div className="ww-panel--flat flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickBar.map((r) => {
            const active = r.id === meta.id
            const rv = resolveResonatorVisual(r.id, artMap, skinMap)
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => pickResonator(r.id)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'ww-glow bg-[var(--ww-element,var(--solis-accent))] font-semibold text-[var(--ww-btn-primary-text,#07090c)]'
                    : 'bg-[var(--ww-chip-bg)] text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/60 hover:text-[var(--ww-paper,var(--solis-text))]'
                }`}
              >
                {rv.avatarSrc && (
                  <img
                    src={rv.avatarSrc}
                    alt={r.name}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                    className="h-5 w-5 rounded-full object-cover object-top"
                  />
                )}
                <span>{r.name}</span>
                {populatedIds.has(r.id) && !active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--ww-jade,#5eead4)]" />
                )}
              </button>
            )
          })}
          <select
            value={meta.id}
            onChange={(e) => pickResonator(e.target.value)}
            className="rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3 py-1 text-xs text-[var(--ww-paper-dim,var(--solis-text-muted))] outline-none focus:border-[var(--ww-element,var(--solis-accent))]"
          >
            {RESONATOR_CATALOG.map((r) => (
              <option key={r.id} value={r.id}>
                {populatedIds.has(r.id) ? `● ${r.name}` : r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {kuroStats.echoes > 0 && (
            <span
              className={`ww-num hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] xl:flex ${
                isLight
                  ? 'border-[#0f766e]/35 bg-[#0f766e]/10 text-[#0f766e]'
                  : 'border-[rgba(94,234,212,0.3)] bg-[rgba(94,234,212,0.1)] text-[var(--ww-jade,#5eead4)]'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-[#0f766e]' : 'bg-[var(--ww-jade,#5eead4)]'}`} />
              库街区 {kuroStats.resonators} 角色 · {kuroStats.echoes} 声骸
            </span>
          )}
          <button
            type="button"
            onClick={handleSolveOptimal}
            className={`ww-btn flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
              isLight
                ? 'border-[#0f766e]/40 text-[#0f766e]'
                : 'border-[rgba(94,234,212,0.38)] bg-[rgba(94,234,212,0.08)] text-[var(--ww-jade,#5eead4)]'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" /> 一键最优配装
          </button>
          <button
            type="button"
            onClick={() => setEnhanceOpen(true)}
            className={`ww-btn flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
              isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" /> 调谐模拟
          </button>
          <button
            type="button"
            disabled={ocrScanning}
            onClick={() => void handleOcrEcho()}
            className="ww-btn flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            {ocrScanning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ww-element,var(--solis-accent))]" />
            ) : (
              <ScanLine className="h-3.5 w-3.5 text-[var(--ww-element,var(--solis-accent))]" />
            )}
            {ocrScanning ? '识别中...' : '截图 OCR'}
          </button>
          <button
            type="button"
            onClick={() => openNewEditor()}
            className="ww-btn ww-btn--primary flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" /> 录入
          </button>
        </div>
      </div>

      <AnimatePresence>
        {optimalResult && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SOLIS_SPRINGS.snappy}
            className="ww-panel ww-ticks border-[rgba(94,234,212,0.42)] p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className={`flex items-center gap-1.5 font-bold ${isLight ? 'text-[#0f766e]' : 'text-[var(--ww-jade,#5eead4)]'}`}>
                  <Wand2 className="h-4 w-4" />
                  最优配装方案 · {meta.name}
                </span>
                <span className="ww-chip ww-num text-[11px]">COST {optimalResult.totalCost}/12</span>
                {optimalResult.activeSets
                  .filter((s) => s.bonus !== 'none')
                  .map((s) => {
                    const acc = getSonataAccent(s.name)
                    return (
                      <span
                        key={s.name}
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          borderColor: `rgba(${acc.rgb}, 0.45)`,
                          backgroundColor: `rgba(${acc.rgb}, 0.14)`,
                          color: isLight ? '#171a21' : acc.color
                        }}
                      >
                        <SonataIcon name={s.name} size={13} />
                        {s.name} {s.bonus === '5pc' ? '5件' : '2件'}
                      </span>
                    )
                  })}
                <span className="ww-num text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                  {optimalResult.computeTimeMs.toFixed(1)} ms
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyOptimal()}
                  className="ww-btn ww-btn--primary px-3.5 py-1.5 font-bold"
                >
                  应用最优配装
                </button>
                <button
                  type="button"
                  aria-label="关闭最优配装"
                  onClick={() => setOptimalResult(null)}
                  className="rounded-lg p-1 text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="ww-num flex items-center gap-4 rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-4 py-2.5 lg:col-span-4">
                <div>
                  <div className="text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">总评分对比</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold">
                    <span className="text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                      {optimalResult.currentScore.toFixed(1)}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ww-element,var(--solis-accent))]" />
                    <span className={isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}>
                      {optimalResult.optimalScore.toFixed(1)}
                    </span>
                    <span
                      className={`text-xs ${
                        optimalResult.scoreDelta >= 0
                          ? isLight
                            ? 'text-[#0f766e]'
                            : 'text-[var(--ww-jade,#5eead4)]'
                          : isLight
                            ? 'text-[#b83227]'
                            : 'text-[#d95346]'
                      }`}
                    >
                      ({optimalResult.scoreDelta >= 0 ? '+' : ''}
                      {optimalResult.scoreDelta.toFixed(1)})
                    </span>
                  </div>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">期望伤害预估</div>
                  <div
                    className={`mt-0.5 text-sm font-black ${
                      optimalResult.dpsGainPct >= 0
                        ? isLight
                          ? 'text-[#0f766e]'
                          : 'text-[var(--ww-jade,#5eead4)]'
                        : isLight
                          ? 'text-[#b83227]'
                          : 'text-[#d95346]'
                    }`}
                  >
                    {optimalResult.dpsGainPct >= 0 ? '+' : ''}
                    {optimalResult.dpsGainPct.toFixed(1)}%
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 lg:col-span-8">
                {optimalResult.selectedEchoes.map((e, i) => {
                  const acc = getSonataAccent(e.sonataSet)
                  return (
                    <div
                      key={`${e.id}_${i}`}
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5"
                    >
                      <span style={{ color: acc.color }}>
                        <SonataIcon name={e.sonataSet} size={14} />
                      </span>
                      <span className="ww-num text-[10px] font-bold" style={{ color: isLight ? '#92400e' : acc.color }}>
                        C{e.cost}
                      </span>
                      <span className="max-w-[110px] truncate font-medium">{e.name}</span>
                      <span className="text-[10px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                        {MAIN_STAT_LABELS[e.mainStatKey] ?? e.mainStatKey}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="ww-panel ww-panel--hero ww-ticks group relative flex flex-col overflow-hidden xl:col-span-4">
          <InkCloud className="pointer-events-none absolute -right-10 top-6 h-36 w-56 opacity-20" />
          <div
            className="relative h-[320px] w-full overflow-hidden"
            style={{ background: `radial-gradient(circle at 50% 38%, ${elem.color}38 0%, transparent 72%)` }}
          >
            {showSplash ? (
              <img
                src={visual.splashSrc}
                alt={meta.name}
                onError={() => setSplashErr(true)}
                className={`h-full w-full transition-transform duration-500 group-hover:scale-[1.03] ${
                  visual.isTransparentCutout
                    ? 'object-contain object-bottom pt-3 drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]'
                    : 'object-cover object-[50%_15%]'
                }`}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center pb-10">
                <div
                  className="flex h-24 w-24 items-center justify-center rounded-full border"
                  style={{
                    borderColor: `rgba(${elemToken.rgb}, 0.48)`,
                    background: `radial-gradient(circle, rgba(${elemToken.rgb}, 0.24) 0%, transparent 74%)`,
                    color: elem.color,
                    boxShadow: `0 0 36px -8px rgba(${elemToken.rgb}, 0.55)`
                  }}
                >
                  <ElementSigil element={meta.element} className="h-12 w-12" />
                </div>
                <span className="mt-3 text-[11px] tracking-[0.22em] text-[var(--ww-paper-dim)]">
                  {elemToken.labelEn.toUpperCase()}
                </span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--ww-ink-1,#0c1016)] via-[var(--ww-ink-1,#0c1016)]/55 to-transparent" />
            <div className="absolute right-3 top-3 flex items-center gap-1.5">
              {visual.altSkin && !visual.isCustom && (
                <button
                  type="button"
                  onClick={() => toggleSkin(meta.id)}
                  className="flex items-center gap-1 rounded-full border border-[rgba(232,199,123,0.45)] bg-[#07090c]/75 px-2.5 py-1 text-[11px] font-medium text-[#e8c77b] transition hover:bg-[#e8c77b] hover:text-[#07090c]"
                >
                  <Sparkles className="h-3 w-3" />
                  {visual.altSkin.active ? '原皮' : visual.altSkin.skinName}
                </button>
              )}
              <button
                type="button"
                onClick={() => setArtGalleryModal(true, meta.id)}
                title="更换立绘 / Pixiv"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-[#07090c]/70 text-[#ece6d8] transition hover:border-[var(--ww-element,var(--solis-accent))] hover:text-[var(--ww-element,var(--solis-accent))]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative -mt-10 flex flex-1 flex-col justify-between p-5 pt-0">
            <div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="ww-title text-2xl font-bold text-[var(--ww-paper,var(--solis-text))]">
                      {meta.name}
                    </h2>
                    <span
                      className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold text-[#07090c]"
                      style={{ backgroundColor: elem.color }}
                    >
                      <ElementSigil element={meta.element} className="h-3 w-3" />
                      {elem.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                    <select
                      value={currentBuild.resonanceChain}
                      onChange={(e) =>
                        void updateResonatorBuild(meta.id, (p) => ({
                          ...p,
                          resonanceChain: Number(e.target.value)
                        }))
                      }
                      className="rounded border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-1.5 py-0.5 text-xs text-[var(--ww-paper,var(--solis-text))] outline-none"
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
                        void updateResonatorBuild(meta.id, (p) => ({
                          ...p,
                          weaponName: e.target.value,
                          weaponCritRateBonus: undefined,
                          weaponCritDmgBonus: undefined,
                          weaponErBonus: undefined
                        }))
                      }
                      className="rounded border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-1.5 py-0.5 text-xs text-[var(--ww-paper,var(--solis-text))] outline-none"
                    >
                      {currentBuild.weaponName &&
                        !weaponChoices.some((w) => w.name === currentBuild.weaponName) && (
                          <option value={currentBuild.weaponName}>{currentBuild.weaponName}</option>
                        )}
                      {weaponChoices.map((w) => (
                        <option key={w.id} value={w.name}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="ww-num text-right" style={{ color: gradeColor }}>
                  <CountUp value={report.totalScore} decimals={1} className="text-3xl font-black leading-none" />
                  <div className="mt-1 text-xs font-bold">
                    {report.grade} · {report.graduationPercent}%
                  </div>
                </div>
              </div>

              <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ww-ink-3)]/70">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, report.graduationPercent)}%` }}
                  transition={SOLIS_SPRINGS.smooth}
                  className="h-full rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${isLight ? '#0f766e' : 'var(--ww-jade, #5eead4)'}, ${gradeColor})`
                  }}
                />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] p-3 text-center">
                {[
                  {
                    label: '暴击',
                    val: `${report.totalCritRate}%`,
                    cls:
                      report.totalCritRate > 100
                        ? isLight
                          ? 'text-[#b83227]'
                          : 'text-[#d95346]'
                        : 'text-[var(--ww-paper,var(--solis-text))]'
                  },
                  {
                    label: '爆伤',
                    val: `${report.totalCritDmg}%`,
                    cls: isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'
                  },
                  {
                    label: '充能',
                    val: `${report.totalEnergyRegen}%`,
                    cls:
                      report.totalEnergyRegen < meta.recommendedEr
                        ? isLight
                          ? 'text-[#c2410c]'
                          : 'text-[#e87d56]'
                        : isLight
                          ? 'text-[#0f766e]'
                          : 'text-[var(--ww-jade,#5eead4)]'
                  }
                ].map((st) => (
                  <div key={st.label}>
                    <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">{st.label}</div>
                    <div className={`ww-num mt-0.5 text-sm font-bold ${st.cls}`}>{st.val}</div>
                  </div>
                ))}
              </div>

              {report.activeSets.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {report.activeSets.map((s) => {
                    const acc = getSonataAccent(s.name)
                    const active = s.bonus !== 'none'
                    return (
                      <div
                        key={s.name}
                        style={
                          active
                            ? {
                                borderColor: `rgba(${acc.rgb}, 0.5)`,
                                backgroundColor: `rgba(${acc.rgb}, ${isLight ? 0.12 : 0.14})`,
                                boxShadow: `0 0 18px -8px rgba(${acc.rgb}, 0.6)`
                              }
                            : undefined
                        }
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                          active
                            ? 'text-[var(--ww-paper)]'
                            : 'border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)]/50 text-[var(--ww-paper-faint,var(--solis-text-dim))] opacity-70'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span style={{ color: active ? acc.color : undefined }}>
                            <SonataIcon name={s.name} size={17} />
                          </span>
                          <span className="truncate font-medium">{s.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className="ww-num text-[11px] font-bold"
                            style={{ color: active ? (isLight ? '#171a21' : acc.color) : undefined }}
                          >
                            {s.count}/5
                          </span>
                          {s.bonus === '5pc' && <CinnabarSeal>5件激活</CinnabarSeal>}
                          {s.bonus === '2pc' && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{
                                color: isLight ? '#171a21' : acc.color,
                                backgroundColor: `rgba(${acc.rgb}, 0.18)`,
                                border: `1px solid rgba(${acc.rgb}, 0.42)`
                              }}
                            >
                              2件激活
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
              {issues.length === 0 ? (
                <span
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-1 ${
                    isLight
                      ? 'border-[#0f766e]/35 bg-[#0f766e]/10 text-[#0f766e]'
                      : 'border-[rgba(94,234,212,0.3)] bg-[rgba(94,234,212,0.12)] text-[var(--ww-jade,#5eead4)]'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" /> 面板与循环达标
                </span>
              ) : (
                issues.map((d) => (
                  <span
                    key={d.id}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${
                      d.severity === 'error'
                        ? isLight
                          ? 'bg-[#b83227]/12 text-[#b83227]'
                          : 'bg-[rgba(200,70,58,0.18)] text-[#e87d56]'
                        : isLight
                          ? 'bg-[#b47b1e]/14 text-[#92400e]'
                          : 'bg-[rgba(232,199,123,0.14)] text-[var(--ww-gold,#e8c77b)]'
                    }`}
                  >
                    <AlertTriangle className="h-3 w-3" /> {d.title}
                  </span>
                ))
              )}
              <span className="ww-num ml-auto text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                COST {report.totalCost}/12
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 xl:col-span-8">
          {[0, 1, 2, 3, 4].map((slot) => {
            const eid = currentBuild.equippedEchoIds[slot]
            const echo = eid ? echoMap.get(eid) ?? null : null
            const activeBonus = echo ? activeSetBonusByName.get(echo.sonataSet) ?? 'none' : 'none'
            return (
              <EchoSlotCard
                key={slot}
                slotIndex={slot}
                echo={echo}
                scoreObj={report.slotScores[slot]}
                activeSetBonus={activeBonus}
                isLight={isLight}
                onNew={openNewEditor}
                onEdit={(item, s) => setEditing({ echo: item, equipSlotIndex: s })}
                onTryOn={(s) => {
                  setTryOnSlot(s)
                  setLabTab('tryon')
                }}
              />
            )
          })}
        </div>
      </div>

      <div className="ww-panel--flat p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {LAB_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setLabTab(labTab === id ? null : id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  labTab === id
                    ? 'bg-[var(--ww-element,var(--solis-accent))] font-semibold text-[var(--ww-btn-primary-text,#07090c)]'
                    : 'bg-[var(--ww-chip-bg)] text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/60 hover:text-[var(--ww-paper,var(--solis-text))]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          {labTab && (
            <button
              type="button"
              onClick={() => setLabTab(null)}
              className="text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))] hover:text-[var(--ww-paper,var(--solis-text))]"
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
              <div className="mt-4 border-t border-[var(--ww-panel-border)] pt-4">
                {labTab === 'tryon' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1">
                          {[0, 1, 2, 3, 4].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setTryOnSlot(s)}
                              className={`ww-num rounded-full px-2.5 py-1 text-xs transition ${
                                tryOnSlot === s
                                  ? 'bg-[var(--ww-element,var(--solis-accent))] font-semibold text-[var(--ww-btn-primary-text,#07090c)]'
                                  : 'bg-[var(--ww-chip-bg)] text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-paper,var(--solis-text))]'
                              }`}
                            >
                              #{s + 1}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <SegmentedPills items={COST_PILLS} value={candCost} onChange={setCandCost} variant="soft" compact />
                          <button
                            type="button"
                            onClick={() => setCandSort((p) => (p === 'score' ? 'cost' : 'score'))}
                            className="ww-chip text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-paper,var(--solis-text))]"
                          >
                            {candSort === 'score' ? '按评分' : '按COST'}
                          </button>
                        </div>
                      </div>
                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {candidatePool.map(({ echo: cand, evalScore }) => {
                          const acc = getSonataAccent(cand.sonataSet)
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => setCandidateEchoId(cand.id)}
                              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                                selectedCand?.id === cand.id
                                  ? 'border-[var(--ww-element,var(--solis-accent))] bg-[rgba(var(--ww-element-rgb,232,199,123),0.14)]'
                                  : 'border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] hover:border-[rgba(var(--ww-element-rgb,232,199,123),0.4)]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2 truncate">
                                <span style={{ color: acc.color }}>
                                  <SonataIcon name={cand.sonataSet} size={15} />
                                </span>
                                <span className="ww-num text-[11px] font-semibold" style={{ color: isLight ? '#92400e' : acc.color }}>
                                  C{cand.cost}
                                </span>
                                <span className="truncate font-medium">{cand.name}</span>
                                <span className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                                  {MAIN_STAT_LABELS[cand.mainStatKey] ?? cand.mainStatKey}
                                </span>
                              </div>
                              <span
                                className="ww-num shrink-0 text-[11px] font-bold"
                                style={{ color: (isLight ? GRADE_COLORS_LIGHT : GRADE_COLORS)[evalScore.grade] ?? '#a9a397' }}
                              >
                                {evalScore.score.toFixed(1)} {evalScore.grade}
                              </span>
                            </button>
                          )
                        })}
                        {candidatePool.length === 0 && (
                          <div className="py-6 text-center text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                            当前筛选下无候选胚子
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] p-4 lg:col-span-7">
                      {tryOnDiff && selectedCand ? (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="ww-num text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                                槽位 {tryOnSlot + 1} ({tryOnDiff.currentSlotScore.toFixed(1)})
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 text-[var(--ww-element,var(--solis-accent))]" />
                              <span className="font-semibold">{selectedCand.name}</span>
                              <span className={`ww-num font-bold ${isLight ? 'text-[#92400e]' : 'text-[var(--ww-gold,#e8c77b)]'}`}>
                                {tryOnDiff.candidateSlotScore.toFixed(1)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void equipCandidate()}
                              className="ww-btn ww-btn--primary px-3.5 py-1.5 text-xs font-semibold"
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
                              <div key={s.label} className="rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)]/70 p-2.5">
                                <div className="text-[11px] text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                                  {s.label}
                                </div>
                                <div
                                  className={`ww-num mt-1 text-sm font-bold ${
                                    s.val > 0
                                      ? isLight
                                        ? 'text-[#0f766e]'
                                        : 'text-[var(--ww-jade,#5eead4)]'
                                      : s.val < 0
                                        ? isLight
                                          ? 'text-[#b83227]'
                                          : 'text-[#d95346]'
                                        : 'text-[var(--ww-paper-dim,var(--solis-text-muted))]'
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
                        <div className="py-8 text-center text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                          暂无候选胚子
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {labTab === 'top20' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <SegmentedPills
                        value={top20Scope}
                        onChange={setTop20Scope}
                        items={[
                          { id: 'global' as const, label: '全角色最佳' },
                          { id: 'current' as const, label: `仅看 ${meta.name}` }
                        ]}
                      />
                      <SegmentedPills items={COST_PILLS} value={top20Cost} onChange={setTop20Cost} variant="soft" compact />
                    </div>
                    {top20List.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                        暂无符合条件的声骸评分记录
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                        {top20List.slice(0, 12).map((item, i) => {
                          const acc = getSonataAccent(item.echo.sonataSet)
                          return (
                            <div
                              key={item.echo.id}
                              style={{ borderColor: `rgba(${acc.rgb}, 0.28)` }}
                              className="rounded-xl border bg-[var(--ww-chip-bg)] p-3 text-xs transition hover:border-[rgba(var(--ww-element-rgb),0.45)]"
                            >
                              <div className="ww-num flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-[var(--ww-paper-faint,var(--solis-text-dim))]">
                                  #{i + 1}
                                  <span style={{ color: acc.color }}>
                                    <SonataIcon name={item.echo.sonataSet} size={14} />
                                  </span>
                                </span>
                                <span
                                  className="font-bold"
                                  style={{ color: (isLight ? GRADE_COLORS_LIGHT : GRADE_COLORS)[item.grade] ?? '#a9a397' }}
                                >
                                  {item.score.toFixed(1)} {item.grade}
                                </span>
                              </div>
                              <div className="mt-1 truncate font-semibold text-[var(--ww-paper,var(--solis-text))]">
                                {item.echo.name}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--ww-paper-dim,var(--solis-text-muted))]">
                                {item.bestResonatorName} · C{item.echo.cost}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {labTab === 'weights' && (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void updateCustomWeights(meta.id, undefined)}
                        className="flex items-center gap-1 text-xs text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:text-[var(--ww-paper,var(--solis-text))]"
                      >
                        <RotateCcw className="h-3 w-3" /> 恢复默认
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {SUBSTAT_KEYS.map((key) => {
                        const w = weights[key] ?? 0
                        return (
                          <div
                            key={key}
                            className="flex items-center gap-2.5 rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3 py-2 text-xs"
                          >
                            <span className="w-16 shrink-0 text-[var(--ww-paper-dim,var(--solis-text-muted))]">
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
                                  ...weights,
                                  [key]: Number(Number(e.target.value).toFixed(2))
                                })
                              }
                              className="flex-1 accent-[var(--ww-element,var(--solis-accent))]"
                            />
                            <span className="ww-num w-9 text-right text-[var(--ww-paper)]">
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
                      className="min-w-[260px] flex-1 rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-3.5 py-1.5 text-[var(--ww-paper,var(--solis-text))] outline-none focus:border-[var(--ww-element,var(--solis-accent))]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!tokenInput.trim()) return
                        await saveKuroToken({ token: tokenInput.trim(), uid: activeProfile?.uid })
                        setTokenInput('')
                      }}
                      className="ww-btn ww-btn--primary px-4 py-1.5 font-semibold"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      disabled={syncingKuro || !kuroStatus?.hasToken}
                      onClick={async () => {
                        setSyncingKuro(true)
                        await syncKuroResonators()
                        setSyncingKuro(false)
                      }}
                      className="ww-btn flex items-center gap-1 px-4 py-1.5 disabled:opacity-40"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingKuro ? 'animate-spin' : ''}`} /> 同步面板
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {editing && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setEditing(null)}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl"
              >
                <motion.div
                  initial={{ scale: 0.96, y: 12 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.96, y: 8 }}
                  transition={SOLIS_SPRINGS.snappy}
                  onClick={(e) => e.stopPropagation()}
                  className="ww-panel ww-panel--hero ww-ticks w-full max-w-lg p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span style={{ color: getSonataAccent(editing.echo.sonataSet).color }}>
                        <SonataIcon name={editing.echo.sonataSet} size={18} />
                      </span>
                      <span className="ww-title text-sm font-bold text-[var(--ww-paper,var(--solis-text))]">
                        编辑声骸
                      </span>
                      {editing.ocrConfidence !== undefined && (
                        <span
                          className={`ww-chip ww-num text-[10px] font-semibold ${
                            isLight
                              ? 'border-[#0f766e]/40 text-[#0f766e]'
                              : 'border-[rgba(94,234,212,0.4)] text-[var(--ww-jade,#5eead4)]'
                          }`}
                        >
                          OCR 置信度 {Math.round(editing.ocrConfidence * 100)}%
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-full p-1 text-[var(--ww-paper-dim,var(--solis-text-muted))] hover:bg-[var(--ww-ink-3)]/60"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        value={editing.echo.name}
                        onChange={(e) =>
                          setEditing({ ...editing, echo: { ...editing.echo, name: e.target.value } })
                        }
                        className="col-span-2 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-[var(--ww-paper,var(--solis-text))] outline-none focus:border-[var(--ww-element,var(--solis-accent))]"
                      />
                      <select
                        value={editing.echo.cost}
                        onChange={(e) =>
                          setEditing({ ...editing, echo: { ...editing.echo, cost: Number(e.target.value) as EchoCost } })
                        }
                        className="rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-[var(--ww-paper,var(--solis-text))]"
                      >
                        <option value={4}>COST 4</option>
                        <option value={3}>COST 3</option>
                        <option value={1}>COST 1</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={editing.echo.sonataSet}
                        onChange={(e) =>
                          setEditing({ ...editing, echo: { ...editing.echo, sonataSet: e.target.value } })
                        }
                        className="rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-[var(--ww-paper,var(--solis-text))]"
                      >
                        {editing.echo.sonataSet && !SONATA_SETS.includes(editing.echo.sonataSet) && (
                          <option value={editing.echo.sonataSet}>{editing.echo.sonataSet}</option>
                        )}
                        {SONATA_SETS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <select
                        value={editing.echo.mainStatKey}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            echo: { ...editing.echo, mainStatKey: e.target.value as MainStatKey }
                          })
                        }
                        className="rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-[var(--ww-paper,var(--solis-text))]"
                      >
                        {MAIN_STAT_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {MAIN_STAT_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={editing.echo.mainStatValue}
                        onChange={(e) => {
                          const v = Number(e.target.value)
                          setEditing({
                            ...editing,
                            echo: { ...editing.echo, mainStatValue: Number.isFinite(v) ? Math.max(0, v) : 0 }
                          })
                        }}
                        className="ww-num rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] px-2.5 py-1.5 text-[var(--ww-paper,var(--solis-text))]"
                      />
                    </div>

                    <div className="space-y-1.5 rounded-xl border border-[var(--ww-panel-border)] bg-[var(--ww-chip-bg)] p-3">
                      {editing.echo.substats.map((sub, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <select
                            value={sub.key}
                            onChange={(e) => {
                              const k = e.target.value as SubstatKey
                              const next: EchoSubstat[] = editing.echo.substats.map((s, i) =>
                                i === idx ? { key: k, value: SUBSTAT_META[k].tiers[4] ?? SUBSTAT_META[k].tiers[0] } : s
                              )
                              setEditing({ ...editing, echo: { ...editing.echo, substats: next } })
                            }}
                            className="w-32 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)] px-2 py-1 text-[var(--ww-paper,var(--solis-text))]"
                          >
                            {SUBSTAT_KEYS.map((k) => (
                              <option key={k} value={k}>
                                {SUBSTAT_META[k].shortLabel}
                              </option>
                            ))}
                          </select>
                          <select
                            value={sub.value}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                echo: {
                                  ...editing.echo,
                                  substats: editing.echo.substats.map((s, i) =>
                                    i === idx ? { ...s, value: Number(e.target.value) } : s
                                  )
                                }
                              })
                            }
                            className="ww-num flex-1 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)] px-2 py-1 text-[var(--ww-paper,var(--solis-text))]"
                          >
                            {SUBSTAT_META[sub.key].tiers.map((t) => (
                              <option key={t} value={t}>
                                {t}
                                {SUBSTAT_META[sub.key].isPercent ? '%' : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                echo: {
                                  ...editing.echo,
                                  substats: editing.echo.substats.filter((_, i) => i !== idx)
                                }
                              })
                            }
                            className="p-1 text-[#d95346] hover:bg-[rgba(200,70,58,0.14)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      {editing.echo.substats.length < 5 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              echo: {
                                ...editing.echo,
                                substats: [...editing.echo.substats, { key: 'atk_pct', value: 8.6 }]
                              }
                            })
                          }
                          className="text-[11px] text-[var(--ww-element,var(--solis-accent))] hover:underline"
                        >
                          + 添加词条
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          void deleteEchoItem(editing.echo.id)
                          setEditing(null)
                        }}
                        className="text-[#d95346] hover:underline"
                      >
                        删除此声骸
                      </button>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="ww-btn ww-btn--ghost px-4 py-1.5"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdited()}
                          className="ww-btn ww-btn--primary px-4 py-1.5 font-semibold"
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
        open={enhanceOpen}
        onClose={() => setEnhanceOpen(false)}
        resonatorName={meta.name}
        defaultSet={meta.recommendedSets[0] ?? SONATA_SETS[0]}
        weights={weights}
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
