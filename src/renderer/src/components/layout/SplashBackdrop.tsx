import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react'
import { InkCloud } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_EASINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function SplashBackdrop() {
  const focusResonatorId = useSolisStore((s) => s.focusResonatorId)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const appearance = useSolisStore((s) => s.appearance)

  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [sysReduced, setSysReduced] = useState<boolean>(prefersReducedMotion)

  const isReduced = appearance.motionQuality === 'reduced' || sysReduced

  const rawX = useMotionValue(0)
  const rawY = useMotionValue(0)
  const springX = useSpring(rawX, { stiffness: 65, damping: 24, mass: 0.9 })
  const springY = useSpring(rawY, { stiffness: 65, damping: 24, mass: 0.9 })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setSysReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    if (isReduced) {
      rawX.set(0)
      rawY.set(0)
      return
    }
    const strength = appearance.motionQuality === 'ultra' ? 1 : 0.55
    const onMove = (e: MouseEvent) => {
      if (document.hidden) return
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5
      rawX.set(-nx * 22 * strength)
      rawY.set(-ny * 14 * strength)
    }
    const onVis = () => {
      if (document.hidden) {
        rawX.set(0)
        rawY.set(0)
      }
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [isReduced, appearance.motionQuality, rawX, rawY])

  const visual = useMemo(
    () => (focusResonatorId ? resolveResonatorVisual(focusResonatorId, resonatorArtMap, skinEnabledMap) : null),
    [focusResonatorId, resonatorArtMap, skinEnabledMap]
  )

  useEffect(() => {
    setFailedSrc(null)
  }, [focusResonatorId, visual?.splashSrc])

  const splashSrc = visual?.splashSrc && visual.splashSrc !== failedSrc ? visual.splashSrc : null
  const targetOpacity = appearance.wallpaperDataUrl ? 0.28 : 0.42

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
    >
      {/* Element-tinted atmospheric ink halo on the right */}
      <div
        className="absolute -right-24 top-1/2 h-[720px] w-[720px] -translate-y-1/2 rounded-full transition-colors duration-700"
        style={{
          background:
            'radial-gradient(circle at 55% 45%, rgba(var(--ww-element-rgb), 0.16) 0%, rgba(var(--ww-element-rgb), 0.05) 42%, transparent 72%)'
        }}
      />

      {/* Subtle eastern ink-cloud silhouette */}
      <InkCloud className="absolute -bottom-8 right-12 h-56 w-[420px] text-[var(--ww-element)] opacity-[0.06]" />

      {/* Right-anchored official splash with ink-wash mask & gentle parallax */}
      <div
        className="absolute bottom-0 right-0 top-[54px] w-[60vw] max-w-[820px]"
        style={{
          maskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 26%, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0.88) 100%)',
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 26%, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0.88) 100%)'
        }}
      >
        <motion.div
          style={isReduced ? undefined : { x: springX, y: springY }}
          className="relative h-full w-full will-change-transform"
        >
          <AnimatePresence mode="sync">
            {splashSrc && (
              <motion.img
                key={splashSrc}
                src={splashSrc}
                alt=""
                draggable={false}
                onError={() => setFailedSrc(splashSrc)}
                initial={
                  isReduced
                    ? { opacity: 0 }
                    : { opacity: 0, x: 20, scale: 1.025 }
                }
                animate={{ opacity: targetOpacity, x: 0, scale: 1 }}
                exit={
                  isReduced
                    ? { opacity: 0 }
                    : { opacity: 0, x: -14 }
                }
                transition={{ duration: isReduced ? 0.12 : 0.45, ease: SOLIS_EASINGS.silk }}
                className={`absolute bottom-0 right-0 h-full w-full ${
                  visual?.isTransparentCutout
                    ? 'object-contain object-right-bottom pt-4 drop-shadow-[0_18px_36px_rgba(0,0,0,0.65)]'
                    : 'object-cover object-top'
                }`}
              />
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Left-to-right & bottom ink-wash legibility scrims */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, color-mix(in srgb, var(--ww-ink-0) 86%, transparent) 0%, color-mix(in srgb, var(--ww-ink-0) 60%, transparent) 34%, color-mix(in srgb, var(--ww-ink-0) 22%, transparent) 68%, color-mix(in srgb, var(--ww-ink-0) 10%, transparent) 100%)'
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{
          background:
            'linear-gradient(0deg, color-mix(in srgb, var(--ww-ink-0) 84%, transparent) 0%, color-mix(in srgb, var(--ww-ink-0) 32%, transparent) 55%, transparent 100%)'
        }}
      />
    </div>
  )
}
