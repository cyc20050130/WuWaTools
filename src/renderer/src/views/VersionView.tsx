import { useMemo } from 'react'
import { motion } from 'motion/react'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { buildVersionSummaries } from '@shared/engines/gachaAnalytics'
import { EmptyImportCard, FiveStarChip, getPityColor } from './viewHelpers'

export function VersionView() {
  const records = useSolisStore((s) => s.activeProfile?.records)
  const versions = useSolisStore((s) => s.hotRules?.versions)
  const motionQuality = useSolisStore((s) => s.appearance.motionQuality)
  const artMap = useSolisStore((s) => s.resonatorArtMap)
  const skinMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)

  const summaries = useMemo(() => buildVersionSummaries(records ?? [], versions ?? []), [records, versions])
  const reveal = useMemo(() => getCardRevealVariant(motionQuality), [motionQuality])

  if (summaries.length === 0) {
    return <div className="pb-10"><EmptyImportCard title="暂无版本唤取记录" onImport={() => setImportModalOpen(true)} /></div>
  }

  return (
    <motion.div variants={getStaggerContainer(motionQuality)} initial="hidden" animate="show" className="space-y-3.5 pb-10">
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
  )
}
