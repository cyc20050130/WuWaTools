import type { Transition, Variants } from 'motion/react'
import type { MotionQuality } from '@shared/types/domain'

export const SOLIS_SPRINGS = {
  snappy: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 } as Transition,
  pill: { type: 'spring', stiffness: 420, damping: 32, mass: 0.72 } as Transition,
  smooth: { type: 'spring', stiffness: 300, damping: 28, mass: 0.9 } as Transition,
  gentle: { type: 'spring', stiffness: 210, damping: 24, mass: 1.0 } as Transition
}

export const SOLIS_EASINGS = {
  terminalOut: [0.16, 1, 0.3, 1] as const,
  silk: [0.22, 1, 0.36, 1] as const,
  terminalInOut: [0.65, 0, 0.35, 1] as const
}

export const getViewTransition = (q: MotionQuality): Transition =>
  q === 'reduced' ? { duration: 0.06 } : { duration: q === 'balanced' ? 0.18 : 0.26, ease: SOLIS_EASINGS.terminalOut }

export const getViewVariants = (q: MotionQuality): Variants => {
  if (q === 'reduced') return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  const y = q === 'ultra' ? 14 : 8
  return { initial: { opacity: 0, y, scale: 0.992 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -y * 0.6, scale: 0.995 } }
}

export const getStaggerContainer = (q: MotionQuality): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: q === 'ultra' ? 0.018 : q === 'balanced' ? 0.01 : 0 } }
})

export const getCardRevealVariant = (q: MotionQuality): Variants =>
  q === 'reduced'
    ? { hidden: { opacity: 1 }, show: { opacity: 1 } }
    : { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: q === 'ultra' ? 0.28 : 0.18, ease: SOLIS_EASINGS.terminalOut } } }
