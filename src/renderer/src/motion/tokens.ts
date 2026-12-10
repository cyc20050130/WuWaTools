import type { Transition, Variants } from 'motion/react'
import type { MotionQuality } from '@shared/types/domain'

/**
 * Solis 集中式动效 Token 系统
 * 后续新增复杂自定义动效时只需在此扩展或覆盖，业务组件自动继承统一物理手感与性能档位。
 */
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

export function getViewTransition(quality: MotionQuality): Transition {
  if (quality === 'reduced') {
    return { duration: 0.06 }
  }
  if (quality === 'balanced') {
    return { duration: 0.18, ease: SOLIS_EASINGS.terminalOut }
  }
  return { duration: 0.26, ease: SOLIS_EASINGS.terminalOut }
}

export function getViewVariants(quality: MotionQuality): Variants {
  if (quality === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 }
    }
  }
  const offset = quality === 'ultra' ? 14 : 8
  return {
    initial: { opacity: 0, y: offset, scale: 0.992 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -offset * 0.6, scale: 0.995 }
  }
}

export function getStaggerContainer(quality: MotionQuality): Variants {
  const stagger = quality === 'ultra' ? 0.018 : quality === 'balanced' ? 0.01 : 0
  return {
    hidden: {},
    show: {
      transition: {
        staggerChildren: stagger
      }
    }
  }
}

export function getCardRevealVariant(quality: MotionQuality): Variants {
  if (quality === 'reduced') {
    return {
      hidden: { opacity: 1 },
      show: { opacity: 1 }
    }
  }
  return {
    hidden: { opacity: 0, y: 10 },
    show: {
      opacity: 1,
      y: 0,
      transition: {
        duration: quality === 'ultra' ? 0.28 : 0.18,
        ease: SOLIS_EASINGS.terminalOut
      }
    }
  }
}
