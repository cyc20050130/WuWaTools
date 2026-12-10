import { useMemo } from 'react'
import { motion } from 'motion/react'
import { Download } from 'lucide-react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { buildVersionSummaries } from '@shared/engines/gachaAnalytics'

function getPityColor(pity: number): string {
  if (pity <= 35) return '#34d399'
  if (pity <= 65) return '#e8c77b'
  return '#fb7185'
}

export function VersionView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const hotRules = useSolisStore((s) => s.hotRules)
  const appearance = useSolisStore((s) => s.appearance)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)

  const summaries = useMemo(
    () => buildVersionSummaries(activeProfile?.records ?? [], hotRules?.versions ?? []),
    [activeProfile?.records, hotRules?.versions]
  )

  const stagger = getStaggerContainer(appearance.motionQuality)
  const cardReveal = getCardRevealVariant(appearance.motionQuality)

  return (
    <div className="space-y-4 pb-10">
      {summaries.length === 0 ? (
        <div className="solis-card flex h-72 flex-col items-center justify-center gap-3 text-center">
          <div className="text-sm font-medium text-[var(--solis-text-muted)]">暂无版本唤取记录</div>
          <button
            onClick={() => setImportModalOpen(true)}
            className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-1.5 text-xs font-semibold text-black"
          >
            <Download className="h-3.5 w-3.5" /> 导入抽卡记录
          </button>
        </div>
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-3.5">
          {summaries.map((v) => (
            <motion.div
              key={v.version}
              variants={cardReveal}
              className="solis-card p-5 transition hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-[var(--solis-accent)] px-3 py-0.5 font-mono-num text-xs font-bold tabular-nums text-black">
                    {v.version}
                  </span>
                  <span className="text-sm font-semibold tracking-tight">{v.title}</span>
                </div>

                <div className="flex items-center gap-5 font-mono-num text-xs tabular-nums text-[var(--solis-text-muted)]">
                  <span>{v.totalPulls.toLocaleString()} 抽</span>
                  <span className="font-semibold text-[var(--solis-accent)]">
                    {v.fiveStars.length} 金
                  </span>
                  {Number.isFinite(v.avgPity) && v.avgPity > 0 && (
                    <span style={{ color: getPityColor(v.avgPity) }}>均 {v.avgPity}</span>
                  )}
                </div>
              </div>

              {v.fiveStars.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {v.fiveStars.map((f, idx) => {
                    const vis = resolveResonatorVisual(
                      f.record.name,
                      resonatorArtMap,
                      skinEnabledMap
                    )
                    const pityColor = getPityColor(f.pity)
                    return (
                      <div
                        key={`${f.record.id}_${idx}`}
                        className="flex items-center gap-2 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] py-1 pl-1.5 pr-3 text-xs transition hover:border-white/20 hover:bg-white/[0.07]"
                      >
                        {vis.avatarSrc && (
                          <img
                            src={vis.avatarSrc}
                            alt={f.record.name}
                            className="h-6 w-6 rounded-full object-cover object-top ring-1 ring-white/15"
                          />
                        )}
                        <span className="font-medium">{f.record.name}</span>
                        <span
                          className="font-mono-num font-bold tabular-nums"
                          style={{ color: pityColor }}
                        >
                          {f.pity}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  )
}
