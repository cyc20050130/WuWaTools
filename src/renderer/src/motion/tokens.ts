import type { Transition, Variants } from 'motion/react'
import type { MotionQuality } from '@shared/types/domain'

export const SOLIS_SPRINGS = {
  snappy: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 } as Transition,
  pill: { type: 'spring', stiffness: 420, damping: 32, mass: 0.72 } as Transition,
  smooth: { type: 'spring', stiffness: 300, damping: 28, mass: 0.9 } as Transition,
  gentle: { type: 'spring', stiffness: 210, damping: 24, mass: 1.0 } as Transition,
  seal: { type: 'spring', stiffness: 520, damping: 30, mass: 0.75 } as Transition
}

export const SOLIS_EASINGS = {
  terminalOut: [0.16, 1, 0.3, 1] as const,
  silk: [0.22, 1, 0.36, 1] as const,
  terminalInOut: [0.65, 0, 0.35, 1] as const,
  inkBrush: [0.19, 1, 0.22, 1] as const
}

export const WW_SPRINGS = SOLIS_SPRINGS
export const WW_EASINGS = SOLIS_EASINGS

export const getViewTransition = (q: MotionQuality): Transition =>
  q === 'reduced'
    ? { duration: 0.06 }
    : { duration: q === 'balanced' ? 0.18 : 0.26, ease: SOLIS_EASINGS.inkBrush }

export const getViewVariants = (q: MotionQuality): Variants => {
  if (q === 'reduced') return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  const y = q === 'ultra' ? 12 : 7
  return {
    initial: { opacity: 0, y, scale: 0.994 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -y * 0.55, scale: 0.996 }
  }
}

export const getInkWipeVariants = (q: MotionQuality): Variants => {
  if (q === 'reduced') return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  return {
    initial: { opacity: 0, y: q === 'ultra' ? 10 : 6, filter: 'blur(3px)' },
    animate: {
      opacity: 1,
      y: 0,
      filter: 'blur(0px)',
      transition: { duration: q === 'ultra' ? 0.26 : 0.18, ease: SOLIS_EASINGS.inkBrush }
    },
    exit: {
      opacity: 0,
      y: -4,
      transition: { duration: 0.14, ease: SOLIS_EASINGS.terminalOut }
    }
  }
}

export const getStaggerContainer = (q: MotionQuality): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: q === 'ultra' ? 0.018 : q === 'balanced' ? 0.01 : 0 } }
})

export const getCardRevealVariant = (q: MotionQuality): Variants =>
  q === 'reduced'
    ? { hidden: { opacity: 1 }, show: { opacity: 1 } }
    : {
        hidden: { opacity: 0, y: 10 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: q === 'ultra' ? 0.26 : 0.18, ease: SOLIS_EASINGS.inkBrush }
        }
      }
