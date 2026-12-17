import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  BarChart3,
  BookOpen,
  CalendarRange,
  ChevronDown,
  Download,
  Link2,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Share2,
  Sparkles,
  Trash2,
  User
} from 'lucide-react'
import { CinnabarSeal } from '@renderer/components/wuwa/WuWaEmblems'
import { useT } from '@renderer/i18n'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import type { ViewTab } from '@shared/types/domain'

const NAV_TABS: { id: ViewTab; labelKey: string; icon: typeof BarChart3 }[] = [
  { id: 'convene', labelKey: 'nav.convene', icon: BarChart3 },
  { id: 'echo', labelKey: 'nav.echo', icon: Sparkles },
  { id: 'archive', labelKey: 'nav.archive', icon: BookOpen },
  { id: 'version', labelKey: 'nav.version', icon: CalendarRange },
  { id: 'log', labelKey: 'nav.log', icon: List }
]

const STORAGE_KEY = 'ww_sidenav_collapsed'

export function maskUidDisplay(uid: string, mask: boolean): string {
  return !mask || uid.length < 6 ? uid : `${uid.slice(0, 3)}***${uid.slice(-3)}`
}

export function SideNav() {
  const { t } = useT()
  const activeTab = useSolisStore((s) => s.activeTab)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const profiles = useSolisStore((s) => s.profiles)
  const appearance = useSolisStore((s) => s.appearance)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const updateInfo = useSolisStore((s) => s.updateInfo)
  const switchProfile = useSolisStore((s) => s.switchProfile)
  const createProfile = useSolisStore((s) => s.createProfile)
  const deleteProfile = useSolisStore((s) => s.deleteProfile)
  const clearDemoProfiles = useSolisStore((s) => s.clearDemoProfiles)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setAppearanceDrawerOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const setShareModalOpen = useSolisStore((s) => s.setShareModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [uidMenuOpen, setUidMenuOpen] = useState(false)
  const [creatingUid, setCreatingUid] = useState(false)
  const [submittingUid, setSubmittingUid] = useState(false)
  const [newUid, setNewUid] = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newRegion, setNewRegion] = useState<'cn' | 'global'>('cn')

  const closeUidMenu = () => {
    setUidMenuOpen(false)
    setCreatingUid(false)
  }

  const isReduced = appearance.motionQuality === 'reduced'

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        // ignore storage restrictions
      }
      return next
    })
  }

  useEffect(() => {
    if (!uidMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUidMenuOpen(false)
        setCreatingUid(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [uidMenuOpen])

  const handleCreate = async () => {
    if (!newUid.trim() || submittingUid) return
    setSubmittingUid(true)
    try {
      await createProfile({ uid: newUid.trim(), label: newLabel.trim(), region: newRegion })
      setNewUid('')
      setNewLabel('')
      setCreatingUid(false)
      setUidMenuOpen(false)
    } finally {
      setSubmittingUid(false)
    }
  }

  const uidDisplay = activeProfile
    ? maskUidDisplay(activeProfile.uid, appearance.maskUidByDefault)
    : t('nav.addUid')

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 212 }}
      transition={isReduced ? { duration: 0.05 } : SOLIS_SPRINGS.snappy}
      className="relative z-30 flex h-full shrink-0 flex-col justify-between overflow-hidden border-r border-[var(--ww-panel-border)] bg-[var(--ww-panel-flat-bg)] select-none"
    >
      {/* Top highlight hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-[rgba(var(--ww-element-rgb),0.45)] via-white/15 to-transparent"
      />

      {/* Top section: Brand seal + Nav entries */}
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Brand seal header */}
        <div
          data-tauri-drag-region
          className={`solis-drag-region flex h-[54px] shrink-0 items-center ${collapsed ? 'justify-center px-2' : 'justify-between gap-1.5 px-3'}`}
        >
          <div data-tauri-drag-region className="flex min-w-0 items-center gap-2">
            <div className="relative shrink-0">
              <img
                src="./app-icon.png"
                alt={t('brand.title')}
                draggable={false}
                className="pointer-events-none h-9 w-9 rounded-xl object-cover ring-1 ring-[rgba(var(--ww-element-rgb),0.45)] shadow-[0_0_18px_-4px_rgba(var(--ww-element-rgb),0.55)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--ww-ink-1)] bg-[var(--ww-element)]"
              />
            </div>
            {!collapsed && (
              <div data-tauri-drag-region className="min-w-0 flex-1">
                <span data-tauri-drag-region className="ww-title block whitespace-nowrap text-[13px] font-bold leading-tight text-[var(--ww-paper)]">
                  {t('brand.title')}
                </span>
                <div className="mt-0.5 flex items-center">
                  <CinnabarSeal className="text-[9px] leading-none">{t('nav.sealTag')}</CinnabarSeal>
                </div>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={t('nav.collapseSidebar')}
              aria-label={t('nav.collapseSidebar')}
              className="solis-no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ww-paper-dim)] transition hover:bg-white/[0.06] hover:text-[var(--ww-paper)]"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="mb-1 flex justify-center">
            <button
              type="button"
              onClick={toggleCollapsed}
              title={t('nav.expandSidebar')}
              aria-label={t('nav.expandSidebar')}
              className="solis-no-drag flex h-6 w-10 items-center justify-center rounded-md text-[var(--ww-paper-dim)] transition hover:bg-white/[0.06] hover:text-[var(--ww-paper)]"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="ww-brush-divider mx-3 my-1" />

        {/* 5 Primary Terminal Navigation Entries */}
        <nav aria-label="Primary Navigation" className="solis-no-drag mt-2 flex flex-1 flex-col gap-1 overflow-y-auto px-2.5">
          {NAV_TABS.map((tab, idx) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            const label = t(tab.labelKey)
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileTap={isReduced ? undefined : { scale: 0.98 }}
                onClick={() => setActiveTab(tab.id)}
                title={`${label} (${idx + 1})`}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex h-10 w-full items-center rounded-lg transition-colors duration-200 ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-3'
                } ${
                  active
                    ? 'text-[var(--ww-paper)]'
                    : 'text-[var(--ww-paper-dim)] hover:bg-white/[0.04] hover:text-[var(--ww-paper)]'
                }`}
              >
                {active && (
                  <>
                    <motion.span
                      layoutId="ww-sidenav-active-bg"
                      transition={isReduced ? { duration: 0.05 } : SOLIS_SPRINGS.pill}
                      className="pointer-events-none absolute inset-0 rounded-lg border border-[rgba(var(--ww-element-rgb),0.28)]"
                      style={{
                        background:
                          'linear-gradient(90deg, rgba(var(--ww-element-rgb), 0.18) 0%, rgba(var(--ww-element-rgb), 0.04) 85%, transparent 100%)'
                      }}
                    />
                    <motion.span
                      layoutId="ww-sidenav-active-bar"
                      transition={isReduced ? { duration: 0.05 } : SOLIS_SPRINGS.pill}
                      className="pointer-events-none absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[var(--ww-element)] shadow-[0_0_12px_rgba(var(--ww-element-rgb),0.85)]"
                    />
                  </>
                )}
                <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      active
                        ? 'text-[var(--ww-element)] drop-shadow-[0_0_8px_rgba(var(--ww-element-rgb),0.6)]'
                        : 'group-hover:text-[var(--ww-element)]'
                    }`}
                  />
                  {!collapsed && <span className="truncate text-[13px] font-medium tracking-wide">{label}</span>}
                </span>
                {!collapsed && (
                  <span
                    className={`ww-num relative z-10 text-[10px] transition-opacity ${
                      active ? 'text-[var(--ww-element)] opacity-90' : 'text-[var(--ww-paper-faint)] opacity-50 group-hover:opacity-90'
                    }`}
                  >
                    {idx + 1}
                  </span>
                )}
              </motion.button>
            )
          })}
        </nav>
      </div>

      {/* Bottom utility cluster */}
      <div className="solis-no-drag shrink-0 space-y-2 px-2.5 pb-3 pt-2">
        <div className="ww-brush-divider mx-0.5 mb-2.5" />

        {/* UID Switcher (Portal Dropdown z-[200]) */}
        <button
          type="button"
          onClick={() => setUidMenuOpen((v) => !v)}
          title={`${t('nav.uidManager')}: ${uidDisplay}`}
          className={`group flex w-full items-center rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-btn-bg)] transition hover:border-[rgba(var(--ww-element-rgb),0.45)] hover:bg-[var(--ww-btn-hover-bg)] ${
            collapsed ? 'h-9 justify-center px-0' : 'justify-between px-2.5 py-2'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[rgba(var(--ww-element-rgb),0.14)] text-[var(--ww-element)]">
              <User className="h-3 w-3" />
              <span
                className={`absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full ${
                  activeProfile ? 'bg-[var(--solis-secondary)]' : 'bg-[var(--ww-cinnabar)]'
                }`}
              />
            </span>
            {!collapsed && (
              <span className="min-w-0 text-left">
                <span className="ww-num block truncate text-xs font-semibold text-[var(--ww-paper)]">{uidDisplay}</span>
                {activeProfile?.label && activeProfile.label !== activeProfile.uid && (
                  <span className="block truncate text-[10px] text-[var(--ww-paper-faint)]">{activeProfile.label}</span>
                )}
              </span>
            )}
          </span>
          {!collapsed && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ww-paper-faint)] transition group-hover:text-[var(--ww-paper)]" />}
        </button>

        {/* Prominent KuroBBS Entry */}
        <motion.button
          type="button"
          whileTap={isReduced ? undefined : { scale: 0.98 }}
          onClick={() => setGameLinkModalOpen(true)}
          title={kuroStatus?.hasToken ? t('nav.kuroLinked') : t('nav.kuroUnlinked')}
          className={`flex w-full items-center rounded-lg border transition ${
            collapsed ? 'h-9 justify-center px-0' : 'justify-between px-2.5 py-2'
          } ${
            kuroStatus?.hasToken
              ? 'border-emerald-500/35 bg-emerald-500/[0.1] text-[var(--ww-paper)] hover:border-emerald-500/60 hover:bg-emerald-500/[0.16]'
              : 'border-[rgba(200,70,58,0.5)] bg-[var(--ww-cinnabar-soft)] text-[var(--ww-paper)] hover:border-[var(--ww-cinnabar)] hover:brightness-110'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="relative flex shrink-0 items-center justify-center">
              <Link2 className={`h-4 w-4 ${kuroStatus?.hasToken ? 'text-emerald-500' : 'text-[var(--ww-cinnabar)]'}`} />
              <span
                className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ${
                  kuroStatus?.hasToken
                    ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.85)]'
                    : 'bg-[var(--ww-cinnabar)] shadow-[0_0_8px_rgba(200,70,58,0.9)]'
                }`}
              />
            </span>
            {!collapsed && <span className="truncate text-xs font-semibold tracking-wide">{t('nav.kuro')}</span>}
          </span>
          {!collapsed && (
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                kuroStatus?.hasToken
                  ? 'bg-emerald-500/15 text-[var(--solis-secondary)]'
                  : 'bg-[rgba(200,70,58,0.22)] text-[var(--ww-seal-text)]'
              }`}
            >
              {kuroStatus?.hasToken ? 'ON' : 'LINK'}
            </span>
          )}
        </motion.button>

        {/* Primary Import Action */}
        <motion.button
          type="button"
          whileTap={isReduced ? undefined : { scale: 0.98 }}
          onClick={() => setImportModalOpen(true)}
          title={t('nav.import')}
          className={`ww-btn ww-btn--primary flex w-full items-center justify-center gap-1.5 text-xs font-bold ${
            collapsed ? 'h-9 px-0' : 'py-2'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>{t('nav.import')}</span>}
        </motion.button>

        {/* Share + Settings Row */}
        <div className={`grid gap-1.5 ${collapsed ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            title={t('nav.shareTitle')}
            aria-label={t('nav.shareTitle')}
            className="ww-btn ww-btn--ghost flex h-8 items-center justify-center gap-1.5 px-2 text-[11px]"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span className="truncate">{t('nav.shareShort')}</span>}
          </button>
          <button
            type="button"
            onClick={() => setAppearanceDrawerOpen(true)}
            title={t('nav.settingsTitle')}
            aria-label={t('nav.settingsTitle')}
            className="ww-btn ww-btn--ghost relative flex h-8 items-center justify-center gap-1.5 px-2 text-[11px]"
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span className="truncate">{t('nav.settingsShort')}</span>}
            {updateInfo?.hasUpdate && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--ww-cinnabar)] shadow-[0_0_8px_rgba(200,70,58,0.9)]"
              />
            )}
          </button>
        </div>
      </div>

      {/* Portal UID Switcher Dropdown (fixed + z-[200], never clipped) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {uidMenuOpen && (
              <motion.div
                data-ww-overlay="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: isReduced ? 0.05 : 0.16 }}
                onClick={closeUidMenu}
                className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-[2px]"
              >
                <motion.div
                  initial={isReduced ? { opacity: 0 } : { opacity: 0, x: -10, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                  exit={isReduced ? { opacity: 0 } : { opacity: 0, x: -8, y: 4, scale: 0.97 }}
                  transition={isReduced ? { duration: 0.05 } : SOLIS_SPRINGS.snappy}
                  onClick={(e) => e.stopPropagation()}
                  style={{ left: `max(12px, min(${collapsed ? 84 : 224}px, calc(100vw - 332px)))` }}
                  className="ww-panel ww-panel--hero ww-ticks fixed bottom-4 max-h-[calc(100vh-32px)] w-80 max-w-[calc(100vw-24px)] overflow-y-auto p-4 shadow-2xl"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="ww-title font-semibold text-[var(--ww-paper)]">{t('nav.uidManager')}</span>
                      <CinnabarSeal>UID</CinnabarSeal>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {profiles.some((p) => p.isDemo) && (
                        <button
                          type="button"
                          onClick={() => void clearDemoProfiles()}
                          className="text-[11px] text-rose-400 hover:underline"
                        >
                          {t('nav.clearDemo')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCreatingUid((v) => !v)}
                        className="flex items-center gap-0.5 font-medium text-[var(--ww-element)] hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" /> {creatingUid ? t('nav.collapse') : t('nav.newUid')}
                      </button>
                    </div>
                  </div>

                  <div className="ww-brush-divider mb-3" />

                  {(creatingUid || profiles.length === 0) && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void handleCreate()
                      }}
                      className="mb-3 space-y-2 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/75 p-3"
                    >
                      <input
                        autoFocus
                        value={newUid}
                        onChange={(e) => setNewUid(e.target.value)}
                        placeholder={t('nav.uidPlaceholder')}
                        className="ww-num w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)] px-2.5 py-2 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                      />
                      <input
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder={t('nav.labelPlaceholder')}
                        className="w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-1)] px-2.5 py-2 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                      />
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex gap-1.5 text-[11px]">
                          {(
                            [
                              ['cn', t('nav.regionCn')],
                              ['global', t('nav.regionGlobal')]
                            ] as const
                          ).map(([r, label]) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setNewRegion(r)}
                              className={`rounded px-2.5 py-1 transition ${
                                newRegion === r
                                  ? 'bg-[var(--ww-element)] font-semibold text-[var(--ww-ink-0)]'
                                  : 'bg-[var(--ww-btn-bg)] text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="submit"
                          disabled={!newUid.trim() || submittingUid}
                          className="ww-btn ww-btn--primary px-3.5 py-1 text-xs font-semibold disabled:opacity-40"
                        >
                          {t('nav.createConfirm')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                    {profiles.length === 0 ? (
                      <div className="py-3 text-center text-xs text-[var(--ww-paper-faint)]">{t('nav.noProfiles')}</div>
                    ) : (
                      profiles.map((p) => {
                        const isCurrent = p.uid === activeProfile?.uid
                        return (
                          <div
                            key={p.uid}
                            className={`group flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition ${
                              isCurrent
                                ? 'border-[rgba(var(--ww-element-rgb),0.45)] bg-[rgba(var(--ww-element-rgb),0.12)] text-[var(--ww-paper)]'
                                : 'border-transparent bg-[var(--ww-btn-bg)] text-[var(--ww-paper-dim)] hover:border-[var(--ww-panel-border)] hover:bg-[var(--ww-btn-hover-bg)] hover:text-[var(--ww-paper)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void switchProfile(p.uid)
                                closeUidMenu()
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="truncate font-semibold">{p.label}</div>
                              <div className="ww-num text-[10px] opacity-75">
                                {maskUidDisplay(p.uid, appearance.maskUidByDefault)} · {p.fiveStarCount} {t('nav.goldCount')}
                              </div>
                            </button>
                            <button
                              type="button"
                              title={t('nav.deleteProfile')}
                              onClick={(e) => {
                                e.stopPropagation()
                                void deleteProfile(p.uid)
                              }}
                              className="ml-2 rounded p-1 text-rose-400/70 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.aside>
  )
}
