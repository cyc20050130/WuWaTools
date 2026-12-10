import { useMemo } from 'react'
import { motion } from 'motion/react'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { getCardRevealVariant, getStaggerContainer } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { PITY_TIER_META, buildVersionSummaries } from '@shared/engines/gachaAnalytics'

export function VersionView() {
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const hotRules = useSolisStore((s) => s.hotRules)
  const appearance = useSolisStore((s) => s.appearance)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)

  const summaries = useMemo(
    () => buildVersionSummaries(activeProfile?.records ?? [], hotRules.versions),
    [activeProfile?.records, hotRules.versions]
  )

  const stagger = getStaggerContainer(appearance.motionQuality)
  const cardReveal = getCardRevealVariant(appearance.motionQuality)

  return (
    <div className="space-y-4 pb-10">
      {summaries.length === 0 ? (
        <div className="solis-card flex h-64 items-center justify-center text-sm text-[var(--solis-text-dim)]">
          暂无版本记录
        </div>
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-3.5">
          {summaries.map((v) => (
            <motion.div key={v.version} variants={cardReveal} className="solis-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-[var(--solis-accent)] px-3 py-0.5 font-mono-num text-xs font-bold text-black">
                    {v.version}
                  </span>
                  <span className="text-sm font-semibold">{v.title}</span>
                </div>

                <div className="flex items-center gap-5 font-mono-num text-xs text-[var(--solis-text-muted)]">
                  <span>{v.totalPulls} 抽</span>
                  <span className="font-semibold text-[var(--solis-accent)]">
                    {v.fiveStars.length} 金
                  </span>
                  {v.avgPity > 0 && <span>均 {v.avgPity}</span>}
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
                    return (
                      <div
                        key={`${f.record.id}_${idx}`}
                        className="flex items-center gap-2 rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] py-1 pl-1.5 pr-3 text-xs"
                      >
                        {vis.avatarSrc && (
                          <img
                            src={vis.avatarSrc}
                            alt={f.record.name}
                            className="h-6 w-6 rounded-full object-cover object-top"
                          />
                        )}
                        <span className="font-medium">{f.record.name}</span>
                        <span
                          className="font-mono-num font-bold"
                          style={{ color: PITY_TIER_META[f.tier].color }}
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
