import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { CinnabarSeal, HudCornerBrackets } from '@renderer/components/wuwa/WuWaEmblems'
import { WW_SPRINGS } from '@renderer/motion/tokens'

export interface ModalShellProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  seal?: ReactNode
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
  seal,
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
          data-ww-overlay="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className={`fixed inset-0 ${zIndexClass} flex ${
            isDrawer
              ? 'justify-end bg-[var(--ww-ink-0)]/65 backdrop-blur-[3px]'
              : 'items-center justify-center bg-[var(--ww-ink-0)]/75 p-4 backdrop-blur-sm'
          }`}
        >
          <motion.div
            initial={isDrawer ? { x: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={isDrawer ? { x: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={isDrawer ? { x: '100%' } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={WW_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className={
              isDrawer
                ? `ww-panel ww-panel--hero relative flex h-full w-full ${maxWidth} flex-col border-l border-[var(--ww-panel-border)] p-5 shadow-2xl ${panelClassName}`
                : `ww-panel ww-panel--hero ${hud ? 'ww-ticks' : ''} relative flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden shadow-2xl ${panelClassName}`
            }
          >
            {hud && !isDrawer && <HudCornerBrackets />}

            {(title || headerRight) && (
              <div className={isDrawer ? 'mb-3 shrink-0' : 'shrink-0 px-6 pt-4'}>
                <div className={`flex flex-wrap items-center justify-between gap-2.5 ${isDrawer ? 'pb-3' : 'pb-3.5'}`}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    {icon && (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--ww-element-rgb),0.3)] bg-[rgba(var(--ww-element-rgb),0.1)] text-[var(--ww-element)]">
                        {icon}
                      </span>
                    )}
                    <div className="min-w-0">
                      {title && (
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="ww-title truncate text-base font-bold text-[var(--ww-paper)]">{title}</h2>
                          {seal !== undefined && seal !== null && (
                            typeof seal === 'string' ? <CinnabarSeal>{seal}</CinnabarSeal> : seal
                          )}
                        </div>
                      )}
                      {subtitle && <div className="mt-0.5 text-[11px] text-[var(--ww-paper-dim)]">{subtitle}</div>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {headerRight}
                    <button
                      type="button"
                      aria-label="关闭"
                      onClick={onClose}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ww-paper-dim)] transition hover:bg-white/10 hover:text-[var(--ww-paper)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="ww-brush-divider" />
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
