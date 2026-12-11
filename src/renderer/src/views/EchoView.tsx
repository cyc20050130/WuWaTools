import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  AlertTriangle, ArrowRight, CheckCircle2, CloudDownload, Edit3, ImagePlus, Loader2,
  Plus, RefreshCw, RotateCcw, Scale, ScanLine, Sliders, Sparkles, Trash2, Trophy, Wand2, X, Zap
} from 'lucide-react'
import { EchoEnhanceSimulatorModal } from '@renderer/components/effects/EchoEnhanceSimulatorModal'
import { ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import {
  ELEMENT_LABELS, MAIN_STAT_LABELS, RESONATOR_CATALOG, SONATA_SETS,
  SUBSTAT_META, WEAPON_CATALOG, getResonatorById
} from '@shared/data/wuwaCatalog'
import { compareEmbryoTryOn, evaluateResonatorBuild, rankAccountTopEchoes, scoreEchoItem, solveOptimalEchoLoadout } from '@shared/engines/echoScoring'
import type { EchoCost, EchoItem, EchoItemScore, EchoSubstat, EchoWeightConfig, MainStatKey, OptimalLoadoutResult, ResonatorBuild, SubstatKey } from '@shared/types/domain'
import { GRADE_COLORS, SegmentedPills, TIER_COLORS, getRollTierPill } from './viewHelpers'

type LabTab = null | 'tryon' | 'top20' | 'weights' | 'kuro'

const SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_STAT_KEYS = Object.keys(MAIN_STAT_LABELS) as MainStatKey[]
const COST_PILLS = [{ id: 0 as const, label: '全部' }, { id: 4 as const, label: '4C' }, { id: 3 as const, label: '3C' }, { id: 1 as const, label: '1C' }]
const LAB_TABS = [
  { id: 'tryon' as const, label: '胚子试穿', icon: Scale },
  { id: 'top20' as const, label: '极品 Top 20', icon: Trophy },
  { id: 'weights' as const, label: '词条权重', icon: Sliders },
  { id: 'kuro' as const, label: '库街区同步', icon: CloudDownload }
]

const EchoSlotCard = memo(function EchoSlotCard({
  slotIndex, echo, scoreObj, onNew, onEdit, onTryOn
}: {
  slotIndex: number; echo: EchoItem | null; scoreObj: EchoItemScore | null
  onNew: (slot: number) => void; onEdit: (echo: EchoItem, slot: number) => void; onTryOn: (slot: number) => void
}) {
  if (!echo || !scoreObj) {
    return (
      <button onClick={() => onNew(slotIndex)} className="solis-card flex min-h-[220px] flex-col items-center justify-center border-dashed p-5 text-xs text-[var(--solis-text-dim)] hover:text-[var(--solis-accent)]">
        <Plus className="mb-1.5 h-5 w-5" /><span>槽位 {slotIndex + 1}</span>
      </button>
    )
  }

  const gradeColor = GRADE_COLORS[scoreObj.grade] ?? '#94a3b8'
  return (
    <div className="solis-card group flex flex-col justify-between p-4 transition hover:-translate-y-0.5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--solis-text-muted)]">
              <span className="font-mono-num font-semibold text-[var(--solis-accent)]">C{echo.cost}</span>
              <span className="truncate">{echo.sonataSet}</span>
            </div>
            <div className="mt-0.5 truncate text-sm font-semibold">{echo.name}</div>
          </div>
          <div className="text-right font-mono-num tabular-nums" style={{ color: gradeColor }}>
            <span className="text-lg font-bold">{scoreObj.score.toFixed(1)}</span>
            <span className="ml-1 text-[10px] font-bold">{scoreObj.grade}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
          <span className="text-[var(--solis-text-muted)]">{MAIN_STAT_LABELS[echo.mainStatKey] ?? echo.mainStatKey}</span>
          <span className="font-mono-num font-semibold tabular-nums">{echo.mainStatValue}%</span>
        </div>

        <div className="mt-3 space-y-2">
          {scoreObj.substatDetails.map((sub, i) => {
            const pill = getRollTierPill(sub)
            return (
              <div key={`${sub.key}_${i}`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`truncate ${sub.weight >= 0.6 ? 'text-[var(--solis-text)]' : sub.weight > 0 ? 'text-[var(--solis-text-muted)]' : 'text-[var(--solis-text-dim)] opacity-55'}`}>
                    {sub.label}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono-num rounded px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular-nums" style={{ color: pill.color, backgroundColor: pill.bg, border: `1px solid ${pill.border}` }}>
                      {pill.label}
                    </span>
                    <span className="font-mono-num w-11 text-right text-[11px] font-medium tabular-nums">
                      {sub.value}{sub.isPercent ? '%' : ''}
                    </span>
                  </div>
                </div>
                <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.max(14, sub.tierPercent)}%`, backgroundColor: TIER_COLORS[sub.tierLabel] ?? '#64748b' }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-3 border-t border-[var(--solis-border-subtle)] pt-2.5 text-[11px] opacity-65 transition group-hover:opacity-100">
        <button onClick={() => onEdit(echo, slotIndex)} className="flex items-center gap-1 hover:text-[var(--solis-accent)]"><Edit3 className="h-3 w-3" /> 编辑</button>
        <button onClick={() => onTryOn(slotIndex)} className="flex items-center gap-1 text-[var(--solis-secondary)] hover:underline"><Scale className="h-3 w-3" /> 试穿</button>
      </div>
    </div>
  )
})

export function EchoView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const selectedResonatorId = useSolisStore((s) => s.selectedResonatorId)
  const setSelectedResonatorId = useSolisStore((s) => s.setSelectedResonatorId)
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

  useEffect(() => { setOptimalResult(null) }, [selectedResonatorId])

  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const inventory = activeProfile?.echoInventory ?? []
  const buildsMap = activeProfile?.builds ?? {}
  const meta = getResonatorById(selectedResonatorId) ?? RESONATOR_CATALOG[0]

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
    for (const [id, b] of Object.entries(buildsMap)) if (b?.equippedEchoIds?.some((eid) => eid?.startsWith('kuro_'))) resIds.add(id)
    return { echoes: kuroEchoes.length, resonators: resIds.size }
  }, [inventory, buildsMap])

  const autoKeyRef = useRef('')
  useEffect(() => {
    const key = `${activeProfile?.uid ?? ''}:${populatedIds.size}`
    if (populatedIds.size === 0 || autoKeyRef.current === key) return
    autoKeyRef.current = key
    if (!buildsMap[meta.id]?.equippedEchoIds?.some(Boolean)) {
      const first = RESONATOR_CATALOG.find((r) => populatedIds.has(r.id))
      if (first && first.id !== selectedResonatorId) setSelectedResonatorId(first.id)
    }
  }, [activeProfile?.uid, populatedIds, buildsMap, meta.id, selectedResonatorId, setSelectedResonatorId])

  const quickBar = useMemo(() => {
    const pop = RESONATOR_CATALOG.filter((r) => populatedIds.has(r.id))
    return [...pop, ...RESONATOR_CATALOG.filter((r) => r.rarity === 5 && !populatedIds.has(r.id))].slice(0, 8)
  }, [populatedIds])

  const currentBuild: ResonatorBuild = useMemo(() => {
    const existing = buildsMap[meta.id]
    if (existing) return { ...existing, equippedEchoIds: [0, 1, 2, 3, 4].map((i) => existing.equippedEchoIds?.[i] ?? null) }
    return { resonatorId: meta.id, level: 90, resonanceChain: 0, weaponName: meta.signatureWeapon ?? '千古洑流', weaponLevel: 90, weaponRank: 1, equippedEchoIds: [null, null, null, null, null] }
  }, [buildsMap, meta])

  const weights: EchoWeightConfig = useMemo(
    () => ({ ...meta.defaultWeights, ...(customWeightsOverride[meta.id] ?? {}), ...(currentBuild.customWeights ?? {}) }),
    [meta, customWeightsOverride, currentBuild.customWeights]
  )
  const report = useMemo(() => evaluateResonatorBuild({ ...currentBuild, customWeights: weights }, inventory, meta), [currentBuild, weights, inventory, meta])
  const echoMap = useMemo(() => new Map(inventory.map((e) => [e.id, e])), [inventory])

  const candidatePool = useMemo(() => {
    const eqId = currentBuild.equippedEchoIds[tryOnSlot]
    return inventory
      .filter((e) => e.id !== eqId && (candCost === 0 || e.cost === candCost))
      .map((echo) => ({ echo, evalScore: scoreEchoItem(echo, weights) }))
      .sort((a, b) => (candSort === 'score' ? b.evalScore.score - a.evalScore.score : b.echo.cost - a.echo.cost || b.evalScore.score - a.evalScore.score))
  }, [inventory, currentBuild.equippedEchoIds, tryOnSlot, candCost, candSort, weights])

  const selectedCand = useMemo(() => candidatePool.find((x) => x.echo.id === candidateEchoId)?.echo ?? candidatePool[0]?.echo ?? null, [candidatePool, candidateEchoId])
  const tryOnDiff = useMemo(() => (selectedCand ? compareEmbryoTryOn({ ...currentBuild, customWeights: weights }, inventory, tryOnSlot, selectedCand) : null), [currentBuild, weights, inventory, tryOnSlot, selectedCand])
  const top20List = useMemo(
    () => rankAccountTopEchoes(inventory, { targetResonatorId: top20Scope === 'current' ? meta.id : undefined, customWeights: top20Scope === 'current' ? weights : undefined, limit: 30 }).filter((x) => top20Cost === 0 || x.echo.cost === top20Cost),
    [inventory, top20Scope, top20Cost, meta.id, weights]
  )

  const openNewEditor = (slotIndex?: number) => {
    const cost: EchoCost = slotIndex === 0 ? 4 : slotIndex === 1 || slotIndex === 2 ? 3 : 1
    setEditing({
      equipSlotIndex: slotIndex,
      echo: {
        id: `echo_${Date.now()}_${Math.floor(Math.random() * 999)}`, name: `${cost}C 声骸`, cost, level: 25,
        sonataSet: meta.recommendedSets[0] ?? SONATA_SETS[0],
        mainStatKey: cost === 4 ? 'crit_rate' : cost === 3 ? 'aero_dmg' : 'atk_pct',
        mainStatValue: cost === 4 ? 22 : cost === 3 ? 30 : 18,
        substats: [
          { key: 'crit_rate', value: 8.7 }, { key: 'crit_dmg', value: 17.4 },
          { key: meta.scalingStat === 'hp' ? 'hp_pct' : 'atk_pct', value: 9.4 },
          { key: meta.primaryDmgType, value: 8.6 }, { key: 'energy_regen', value: 9.2 }
        ]
      }
    })
  }

  const saveEdited = async () => {
    if (!editing) return
    await upsertEchoItem(editing.echo, editing.equipSlotIndex !== undefined ? { resonatorId: meta.id, slotIndex: editing.equipSlotIndex } : undefined)
    setEditing(null)
    pushToast('success', '已保存声骸')
  }

  const equipCandidate = async () => {
    if (!selectedCand) return
    await updateResonatorBuild(meta.id, (prev) => {
      const next = [...prev.equippedEchoIds]
      next[tryOnSlot] = selectedCand.id
      return { ...prev, equippedEchoIds: next }
    })
    pushToast('success', `已换装 ${selectedCand.name}`)
  }

  const handleSolveOptimal = () => {
    if (inventory.length === 0) { pushToast('info', '仓库暂无声骸，请先同步库街区或录入声骸'); return }
    const res = solveOptimalEchoLoadout(meta.id, inventory, {
      customWeights: weights,
      currentEquippedIds: currentBuild.equippedEchoIds.filter((x): x is string => Boolean(x)),
      maxCost: 12,
      allowEquippedByOthers: true
    })
    setOptimalResult(res)
  }

  const handleApplyOptimal = async () => {
    if (!optimalResult) return
    const nextIds: (string | null)[] = [0, 1, 2, 3, 4].map((i) => optimalResult.selectedIds[i] ?? null)
    await updateResonatorBuild(meta.id, (prev) => ({ ...prev, equippedEchoIds: nextIds }))
    setOptimalResult(null)
    pushToast('success', `已应用最优配装（COST ${optimalResult.totalCost}/12 · ${optimalResult.optimalScore.toFixed(1)} 分）`)
  }

  const handleOcrEcho = async () => {
    if (!window.solisApi?.ocrEchoScreenshot) { pushToast('info', '截图 OCR 仅在桌面端可用'); return }
    if (ocrScanning) return
    setOcrScanning(true)
    try {
      const res = await window.solisApi.ocrEchoScreenshot()
      if (res.success && res.echo) {
        const emptySlot = currentBuild.equippedEchoIds.findIndex((id) => !id)
        setEditing({ echo: res.echo, equipSlotIndex: emptySlot >= 0 ? emptySlot : undefined, ocrConfidence: res.confidence })
        pushToast('success', res.message)
      } else if (!res.message.includes('取消')) {
        pushToast('warning', res.message)
      }
    } finally { setOcrScanning(false) }
  }

  const elem = ELEMENT_LABELS[meta.element] ?? { label: '气动', color: '#34d399' }
  const visual = resolveResonatorVisual(meta.id, artMap, skinMap)
  const issues = report.diagnostics.filter((d) => d.severity !== 'ok')
  const weaponChoices = WEAPON_CATALOG.filter((w) => w.weaponType === meta.weaponType)
  const gradeColor = GRADE_COLORS[report.grade] ?? '#94a3b8'

  return (
    <div className="space-y-5 pb-10">
      <div className="solis-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickBar.map((r) => {
            const active = r.id === meta.id
            const rv = resolveResonatorVisual(r.id, artMap, skinMap)
            return (
              <button key={r.id} onClick={() => setSelectedResonatorId(r.id)} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${active ? 'bg-[var(--solis-accent)] text-black font-semibold' : 'bg-white/[0.04] text-[var(--solis-text-muted)] hover:bg-white/[0.08] hover:text-[var(--solis-text)]'}`}>
                {rv.avatarSrc && <img src={rv.avatarSrc} alt={r.name} className="h-5 w-5 rounded-full object-cover object-top" />}
                <span>{r.name}</span>
                {populatedIds.has(r.id) && !active && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
              </button>
            )
          })}
          <select value={meta.id} onChange={(e) => setSelectedResonatorId(e.target.value)} className="rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3 py-1 text-xs text-[var(--solis-text-muted)] outline-none focus:border-[var(--solis-accent)]">
            {RESONATOR_CATALOG.map((r) => <option key={r.id} value={r.id}>{populatedIds.has(r.id) ? `● ${r.name}` : r.name}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {kuroStats.echoes > 0 && (
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono-num text-[11px] tabular-nums text-emerald-300 xl:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />库街区 {kuroStats.resonators} 角色 · {kuroStats.echoes} 声骸
            </span>
          )}
          <button onClick={handleSolveOptimal} className="flex items-center gap-1.5 rounded-full border border-[var(--solis-secondary)]/45 bg-[var(--solis-secondary)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--solis-secondary)] transition hover:brightness-110">
            <Wand2 className="h-3.5 w-3.5" /> 一键最优配装
          </button>
          <button onClick={() => setEnhanceOpen(true)} className="flex items-center gap-1.5 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--solis-accent)] transition hover:brightness-110">
            <Zap className="h-3.5 w-3.5" /> 调谐模拟
          </button>
          <button disabled={ocrScanning} onClick={() => void handleOcrEcho()} className="flex items-center gap-1.5 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-[var(--solis-text)] transition hover:border-[var(--solis-border)] disabled:opacity-50">
            {ocrScanning ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--solis-accent)]" /> : <ScanLine className="h-3.5 w-3.5 text-[var(--solis-accent)]" />}
            {ocrScanning ? '识别中...' : '截图 OCR'}
          </button>
          <button onClick={() => openNewEditor()} className="solis-btn flex items-center gap-1 bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-semibold text-black">
            <Plus className="h-3.5 w-3.5" /> 录入
          </button>
        </div>
      </div>

      <AnimatePresence>
        {optimalResult && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={SOLIS_SPRINGS.snappy} className="solis-card border-[var(--solis-secondary)]/45 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]"><Wand2 className="h-4 w-4" />最优配装方案 · {meta.name}</span>
                <span className="font-mono-num rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-0.5 text-[11px] tabular-nums">COST {optimalResult.totalCost}/12</span>
                {optimalResult.activeSets.filter((s) => s.bonus !== 'none').map((s) => (
                  <span key={s.name} className="rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-2.5 py-0.5 text-[11px] text-[var(--solis-accent)]">
                    {s.name} {s.bonus === '5pc' ? '5件' : '2件'}
                  </span>
                ))}
                <span className="font-mono-num text-[10px] text-[var(--solis-text-dim)] tabular-nums">{optimalResult.computeTimeMs.toFixed(1)} ms</span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => void handleApplyOptimal()} className="solis-btn bg-[var(--solis-secondary)] px-3.5 py-1.5 font-bold text-black hover:brightness-110">应用最优配装</button>
                <button aria-label="关闭最优配装" onClick={() => setOptimalResult(null)} className="rounded-lg p-1 text-[var(--solis-text-muted)] hover:bg-white/10"><X className="h-4 w-4" /></button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="flex items-center gap-4 rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 px-4 py-2.5 font-mono-num tabular-nums lg:col-span-4">
                <div>
                  <div className="text-[10px] text-[var(--solis-text-dim)]">总评分对比</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold">
                    <span className="text-[var(--solis-text-muted)]">{optimalResult.currentScore.toFixed(1)}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                    <span className="text-[var(--solis-accent)]">{optimalResult.optimalScore.toFixed(1)}</span>
                    <span className={`text-xs ${optimalResult.scoreDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      ({optimalResult.scoreDelta >= 0 ? '+' : ''}{optimalResult.scoreDelta.toFixed(1)})
                    </span>
                  </div>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-[10px] text-[var(--solis-text-dim)]">期望伤害预估</div>
                  <div className={`mt-0.5 text-sm font-black ${optimalResult.dpsGainPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {optimalResult.dpsGainPct >= 0 ? '+' : ''}{optimalResult.dpsGainPct.toFixed(1)}%
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 lg:col-span-8">
                {optimalResult.selectedEchoes.map((e, i) => (
                  <div key={`${e.id}_${i}`} className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-1.5">
                    <span className="font-mono-num text-[10px] font-bold text-[var(--solis-accent)]">C{e.cost}</span>
                    <span className="max-w-[110px] truncate font-medium">{e.name}</span>
                    <span className="text-[10px] text-[var(--solis-text-dim)]">{MAIN_STAT_LABELS[e.mainStatKey] ?? e.mainStatKey}</span>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="solis-card group flex flex-col overflow-hidden xl:col-span-4">
          <div className="relative h-[340px] w-full overflow-hidden" style={{ background: `radial-gradient(circle at 50% 40%, ${elem.color}36 0%, transparent 72%)` }}>
            {visual.splashSrc && (
              <img src={visual.splashSrc} alt={meta.name} className={`h-full w-full transition-transform duration-500 group-hover:scale-[1.03] ${visual.isTransparentCutout ? 'object-contain object-bottom pt-3 drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]' : 'object-cover object-[50%_15%]'}`} />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--solis-bg)] via-[var(--solis-bg)]/45 to-transparent" />
            <div className="absolute right-3 top-3 flex items-center gap-1.5">
              {visual.altSkin && !visual.isCustom && (
                <button onClick={() => toggleSkin(meta.id)} className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] bg-black/60 px-2.5 py-1 text-[11px] font-medium text-[var(--solis-accent)] backdrop-blur-md transition hover:bg-[var(--solis-accent)] hover:text-black">
                  <Sparkles className="h-3 w-3" />{visual.altSkin.active ? '原皮' : visual.altSkin.skinName}
                </button>
              )}
              <button onClick={() => setArtGalleryModal(true, meta.id)} title="更换立绘 / Pixiv" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/85 backdrop-blur-md transition hover:border-[var(--solis-accent)] hover:text-[var(--solis-accent)]">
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
                    <span className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold text-black" style={{ backgroundColor: elem.color }}>
                      <ElementSigil element={meta.element} className="h-3 w-3" />{elem.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--solis-text-muted)]">
                    <select value={currentBuild.resonanceChain} onChange={(e) => void updateResonatorBuild(meta.id, (p) => ({ ...p, resonanceChain: Number(e.target.value) }))} className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-[var(--solis-text)] outline-none">
                      {[0, 1, 2, 3, 4, 5, 6].map((c) => <option key={c} value={c}>{c} 链</option>)}
                    </select>
                    <select
                      value={currentBuild.weaponName}
                      onChange={(e) => void updateResonatorBuild(meta.id, (p) => ({ ...p, weaponName: e.target.value, weaponCritRateBonus: undefined, weaponCritDmgBonus: undefined, weaponErBonus: undefined }))}
                      className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-[var(--solis-text)] outline-none"
                    >
                      {currentBuild.weaponName && !weaponChoices.some((w) => w.name === currentBuild.weaponName) && <option value={currentBuild.weaponName}>{currentBuild.weaponName}</option>}
                      {weaponChoices.map((w) => <option key={w.id} value={w.name}>{w.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="text-right font-mono-num tabular-nums" style={{ color: gradeColor }}>
                  <div className="text-3xl font-black leading-none">{report.totalScore.toFixed(1)}</div>
                  <div className="mt-1 text-xs font-bold">{report.grade} · {report.graduationPercent}%</div>
                </div>
              </div>

              <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, report.graduationPercent)}%` }} transition={SOLIS_SPRINGS.smooth} className="h-full rounded-full" style={{ background: `linear-gradient(90deg, var(--solis-secondary), ${gradeColor})` }} />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3 text-center">
                {[
                  { label: '暴击', val: `${report.totalCritRate}%`, cls: report.totalCritRate > 100 ? 'text-rose-400' : '' },
                  { label: '爆伤', val: `${report.totalCritDmg}%`, cls: 'text-[var(--solis-accent)]' },
                  { label: '充能', val: `${report.totalEnergyRegen}%`, cls: report.totalEnergyRegen < meta.recommendedEr ? 'text-orange-300' : 'text-[var(--solis-secondary)]' }
                ].map((st) => (
                  <div key={st.label}>
                    <div className="text-[11px] text-[var(--solis-text-dim)]">{st.label}</div>
                    <div className={`font-mono-num mt-0.5 text-sm font-bold tabular-nums ${st.cls}`}>{st.val}</div>
                  </div>
                ))}
              </div>

              {report.activeSets.some((s) => s.bonus !== 'none') && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                  {report.activeSets.filter((s) => s.bonus !== 'none').map((s) => (
                    <span key={s.name} className="rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-0.5 text-[var(--solis-text-muted)]">
                      {s.name} <span className="font-mono-num font-semibold tabular-nums text-[var(--solis-accent)]">{s.count}件</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
              {issues.length === 0 ? (
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-300"><CheckCircle2 className="h-3 w-3" /> 面板与循环达标</span>
              ) : (
                issues.map((d) => (
                  <span key={d.id} className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${d.severity === 'error' ? 'bg-rose-500/15 text-rose-300' : 'bg-orange-500/15 text-orange-300'}`}>
                    <AlertTriangle className="h-3 w-3" /> {d.title}
                  </span>
                ))
              )}
              <span className="ml-auto font-mono-num tabular-nums text-[var(--solis-text-dim)]">COST {report.totalCost}/12</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 xl:col-span-8">
          {[0, 1, 2, 3, 4].map((slot) => {
            const eid = currentBuild.equippedEchoIds[slot]
            return (
              <EchoSlotCard
                key={slot} slotIndex={slot} echo={eid ? echoMap.get(eid) ?? null : null} scoreObj={report.slotScores[slot]}
                onNew={openNewEditor} onEdit={(echo, s) => setEditing({ echo, equipSlotIndex: s })}
                onTryOn={(s) => { setTryOnSlot(s); setLabTab('tryon') }}
              />
            )
          })}
        </div>
      </div>

      <div className="solis-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {LAB_TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setLabTab(labTab === id ? null : id)} className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${labTab === id ? 'bg-[var(--solis-accent)] text-black font-semibold' : 'bg-white/[0.04] text-[var(--solis-text-muted)] hover:bg-white/[0.08] hover:text-[var(--solis-text)]'}`}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          {labTab && <button onClick={() => setLabTab(null)} className="text-xs text-[var(--solis-text-dim)] hover:text-[var(--solis-text)]">收起</button>}
        </div>

        <AnimatePresence>
          {labTab && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="mt-4 border-t border-[var(--solis-border-subtle)] pt-4">
                {labTab === 'tryon' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1">
                          {[0, 1, 2, 3, 4].map((s) => (
                            <button key={s} onClick={() => setTryOnSlot(s)} className={`rounded-full px-2.5 py-1 font-mono-num text-xs tabular-nums transition ${tryOnSlot === s ? 'bg-[var(--solis-accent)] text-black font-semibold' : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'}`}>
                              #{s + 1}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <SegmentedPills items={COST_PILLS} value={candCost} onChange={setCandCost} variant="soft" compact />
                          <button onClick={() => setCandSort((p) => (p === 'score' ? 'cost' : 'score'))} className="rounded-full border border-[var(--solis-border-subtle)] px-2 py-0.5 text-[11px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]">
                            {candSort === 'score' ? '按评分' : '按COST'}
                          </button>
                        </div>
                      </div>
                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {candidatePool.map(({ echo: cand, evalScore }) => (
                          <button key={cand.id} onClick={() => setCandidateEchoId(cand.id)} className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${selectedCand?.id === cand.id ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]' : 'border-[var(--solis-border-subtle)] bg-black/20 hover:border-[var(--solis-border)]'}`}>
                            <div className="min-w-0 truncate">
                              <span className="font-mono-num mr-1.5 text-[11px] font-semibold text-[var(--solis-accent)]">C{cand.cost}</span>
                              <span className="font-medium">{cand.name}</span>
                              <span className="ml-2 text-[11px] text-[var(--solis-text-dim)]">{MAIN_STAT_LABELS[cand.mainStatKey] ?? cand.mainStatKey}</span>
                            </div>
                            <span className="font-mono-num shrink-0 text-[11px] font-bold tabular-nums" style={{ color: GRADE_COLORS[evalScore.grade] ?? '#94a3b8' }}>
                              {evalScore.score.toFixed(1)} {evalScore.grade}
                            </span>
                          </button>
                        ))}
                        {candidatePool.length === 0 && <div className="py-6 text-center text-xs text-[var(--solis-text-dim)]">当前筛选下无候选胚子</div>}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-4 lg:col-span-7">
                      {tryOnDiff && selectedCand ? (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono-num tabular-nums text-[var(--solis-text-muted)]">槽位 {tryOnSlot + 1} ({tryOnDiff.currentSlotScore.toFixed(1)})</span>
                              <ArrowRight className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                              <span className="font-semibold">{selectedCand.name}</span>
                              <span className="font-mono-num font-bold tabular-nums text-[var(--solis-accent)]">{tryOnDiff.candidateSlotScore.toFixed(1)}</span>
                            </div>
                            <button onClick={equipCandidate} className="solis-btn bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-semibold text-black">确认换装</button>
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
                                <div className={`font-mono-num mt-1 text-sm font-bold tabular-nums ${s.val > 0 ? 'text-emerald-400' : s.val < 0 ? 'text-rose-400' : 'text-[var(--solis-text-muted)]'}`}>
                                  {s.val > 0 ? `+${s.val}` : s.val}{s.unit}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="py-8 text-center text-xs text-[var(--solis-text-dim)]">暂无候选胚子</div>
                      )}
                    </div>
                  </div>
                )}

                {labTab === 'top20' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <SegmentedPills value={top20Scope} onChange={setTop20Scope} items={[{ id: 'global' as const, label: '全角色最佳' }, { id: 'current' as const, label: `仅看 ${meta.name}` }]} />
                      <SegmentedPills items={COST_PILLS} value={top20Cost} onChange={setTop20Cost} variant="soft" compact />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                      {top20List.slice(0, 12).map((item, i) => (
                        <div key={item.echo.id} className="rounded-xl border border-[var(--solis-border-subtle)] bg-black/20 p-3 text-xs transition hover:border-[var(--solis-border)]">
                          <div className="flex items-center justify-between font-mono-num tabular-nums">
                            <span className="text-[var(--solis-text-dim)]">#{i + 1}</span>
                            <span className="font-bold" style={{ color: GRADE_COLORS[item.grade] ?? '#94a3b8' }}>{item.score.toFixed(1)} {item.grade}</span>
                          </div>
                          <div className="mt-1 truncate font-semibold">{item.echo.name}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">{item.bestResonatorName} · C{item.echo.cost}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {labTab === 'weights' && (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button onClick={() => void updateCustomWeights(meta.id, undefined)} className="flex items-center gap-1 text-xs text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]">
                        <RotateCcw className="h-3 w-3" /> 恢复默认
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {SUBSTAT_KEYS.map((key) => {
                        const w = weights[key] ?? 0
                        return (
                          <div key={key} className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2 text-xs">
                            <span className="w-16 shrink-0 text-[var(--solis-text-muted)]">{SUBSTAT_META[key].shortLabel}</span>
                            <input type="range" min={0} max={1.5} step={0.05} value={w} onChange={(e) => void updateCustomWeights(meta.id, { ...weights, [key]: Number(Number(e.target.value).toFixed(2)) })} className="flex-1 accent-[var(--solis-accent)]" />
                            <span className="font-mono-num w-9 text-right tabular-nums text-[var(--solis-accent)]">{w.toFixed(1)}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {labTab === 'kuro' && (
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <input type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} placeholder="粘贴库街区 Token（本地 DPAPI 加密）" className="min-w-[260px] flex-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 px-3.5 py-1.5 outline-none focus:border-[var(--solis-accent)]" />
                    <button onClick={async () => { if (!tokenInput.trim()) return; await saveKuroToken({ token: tokenInput.trim(), uid: activeProfile?.uid }); setTokenInput('') }} className="rounded-full bg-[var(--solis-accent)] px-4 py-1.5 font-semibold text-black">保存</button>
                    <button disabled={syncingKuro || !kuroStatus?.hasToken} onClick={async () => { setSyncingKuro(true); await syncKuroResonators(); setSyncingKuro(false) }} className="flex items-center gap-1 rounded-full border border-[var(--solis-border)] px-4 py-1.5 text-[var(--solis-accent)] disabled:opacity-40">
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
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setEditing(null)} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl">
                <motion.div initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 8 }} transition={SOLIS_SPRINGS.snappy} onClick={(e) => e.stopPropagation()} className="solis-card w-full max-w-lg p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">编辑声骸</span>
                      {editing.ocrConfidence !== undefined && (
                        <span className="font-mono-num rounded-full border border-[var(--solis-secondary)]/45 bg-[var(--solis-secondary)]/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--solis-secondary)]">
                          OCR 置信度 {Math.round(editing.ocrConfidence * 100)}%
                        </span>
                      )}
                    </div>
                    <button onClick={() => setEditing(null)} className="rounded-full p-1 text-[var(--solis-text-muted)] hover:bg-white/10"><X className="h-4 w-4" /></button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <input value={editing.echo.name} onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, name: e.target.value } })} className="col-span-2 rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5" />
                      <select value={editing.echo.cost} onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, cost: Number(e.target.value) as EchoCost } })} className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5">
                        <option value={4}>COST 4</option><option value={3}>COST 3</option><option value={1}>COST 1</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <select value={editing.echo.sonataSet} onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, sonataSet: e.target.value } })} className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5">
                        {SONATA_SETS.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <select value={editing.echo.mainStatKey} onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, mainStatKey: e.target.value as MainStatKey } })} className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5">
                        {MAIN_STAT_KEYS.map((k) => <option key={k} value={k}>{MAIN_STAT_LABELS[k]}</option>)}
                      </select>
                      <input type="number" step={0.1} value={editing.echo.mainStatValue} onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, mainStatValue: Number(e.target.value) || 0 } })} className="font-mono-num rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 px-2.5 py-1.5 tabular-nums" />
                    </div>

                    <div className="space-y-1.5 rounded-xl bg-black/20 p-3">
                      {editing.echo.substats.map((sub, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <select
                            value={sub.key}
                            onChange={(e) => {
                              const k = e.target.value as SubstatKey
                              const next: EchoSubstat[] = editing.echo.substats.map((s, i) => (i === idx ? { key: k, value: SUBSTAT_META[k].tiers[4] ?? SUBSTAT_META[k].tiers[0] } : s))
                              setEditing({ ...editing, echo: { ...editing.echo, substats: next } })
                            }}
                            className="w-32 rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2 py-1"
                          >
                            {SUBSTAT_KEYS.map((k) => <option key={k} value={k}>{SUBSTAT_META[k].shortLabel}</option>)}
                          </select>
                          <select
                            value={sub.value}
                            onChange={(e) => setEditing({ ...editing, echo: { ...editing.echo, substats: editing.echo.substats.map((s, i) => (i === idx ? { ...s, value: Number(e.target.value) } : s)) } })}
                            className="font-mono-num flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2 py-1 tabular-nums"
                          >
                            {SUBSTAT_META[sub.key].tiers.map((t) => <option key={t} value={t}>{t}{SUBSTAT_META[sub.key].isPercent ? '%' : ''}</option>)}
                          </select>
                          <button onClick={() => setEditing({ ...editing, echo: { ...editing.echo, substats: editing.echo.substats.filter((_, i) => i !== idx) } })} className="p-1 text-rose-400 hover:bg-rose-500/10">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      {editing.echo.substats.length < 5 && (
                        <button onClick={() => setEditing({ ...editing, echo: { ...editing.echo, substats: [...editing.echo.substats, { key: 'atk_pct', value: 8.6 }] } })} className="text-[11px] text-[var(--solis-accent)] hover:underline">
                          + 添加词条
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button onClick={() => { void deleteEchoItem(editing.echo.id); setEditing(null) }} className="text-rose-400 hover:underline">删除此声骸</button>
                      <div className="flex gap-2">
                        <button onClick={() => setEditing(null)} className="rounded-full border border-[var(--solis-border-subtle)] px-4 py-1.5 text-[var(--solis-text-muted)]">取消</button>
                        <button onClick={saveEdited} className="solis-btn bg-[var(--solis-accent)] px-4 py-1.5 font-semibold text-black">保存</button>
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
