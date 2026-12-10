import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { HudCornerBrackets } from '@renderer/components/wuwa/WuWaEmblems'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'

export interface ModalShellProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  headerRight?: ReactNode
  variant?: 'modal' | 'drawer'
  maxWidth?: string
  hud?: boolean
  portal?: boolean
  bodyClassName?: string
  panelClassName?: string
  zIndexClass?: string
  children: ReactNode
}

export function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  icon,
  headerRight,
  variant = 'modal',
  maxWidth = 'max-w-4xl',
  hud = false,
  portal = false,
  bodyClassName = 'min-h-0 flex-1 overflow-y-auto',
  panelClassName = '',
  zIndexClass = 'z-50',
  children
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const isDrawer = variant === 'drawer'
  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className={`fixed inset-0 ${zIndexClass} flex ${isDrawer ? 'justify-end bg-black/55 backdrop-blur-sm' : 'items-center justify-center bg-black/70 p-4 backdrop-blur-md'}`}
        >
          <motion.div
            initial={isDrawer ? { x: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={isDrawer ? { x: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={isDrawer ? { x: '100%' } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className={
              isDrawer
                ? `flex h-full w-full ${maxWidth} flex-col border-l border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-5 shadow-2xl backdrop-blur-2xl ${panelClassName}`
                : `solis-card relative flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] shadow-2xl ${panelClassName}`
            }
          >
            {hud && !isDrawer && <HudCornerBrackets />}
            {(title || headerRight) && (
              <div className={`flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--solis-border-subtle)] ${isDrawer ? 'mb-4 pb-3' : 'px-6 py-4'}`}>
                <div className="flex items-center gap-2.5">
                  {icon}
                  <div>
                    {title && <h2 className="text-base font-bold tracking-wide">{title}</h2>}
                    {subtitle && <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">{subtitle}</div>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {headerRight}
                  <button aria-label="关闭" onClick={onClose} className="rounded-lg p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10 hover:text-[var(--solis-text)]">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            <div className={bodyClassName}>{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )

  if (portal && typeof document !== 'undefined') return createPortal(content, document.body)
  return content
}
