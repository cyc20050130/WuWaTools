import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { AlertCircle, ClipboardCheck, Download, Link2, Loader2, RefreshCw, Upload, UserPlus, X } from 'lucide-react'
import { ResonanceShaderCanvas } from '@renderer/components/effects/ResonanceShaderCanvas'
import { SideNav } from '@renderer/components/layout/SideNav'
import { SplashBackdrop } from '@renderer/components/layout/SplashBackdrop'
import { TitleStrip } from '@renderer/components/layout/TitleStrip'
import { FrequencyLoader } from '@renderer/components/wuwa/FrequencyLoader'
import { CinnabarSeal, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { useT } from '@renderer/i18n'
import { WW_EASINGS, WW_SPRINGS, getInkWipeVariants } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ConveneView } from '@renderer/views/ConveneView'
import type { ViewTab } from '@shared/types/domain'

const EchoView = lazy(() => import('@renderer/views/EchoView').then((m) => ({ default: m.EchoView })))
const ArchiveView = lazy(() => import('@renderer/views/ArchiveView').then((m) => ({ default: m.ArchiveView })))
const VersionView = lazy(() => import('@renderer/views/VersionView').then((m) => ({ default: m.VersionView })))
const LogView = lazy(() => import('@renderer/views/LogView').then((m) => ({ default: m.LogView })))

const ImportHubModal = lazy(() => import('@renderer/components/modals/ImportHubModal').then((m) => ({ default: m.ImportHubModal })))
const AppearanceDrawer = lazy(() => import('@renderer/components/modals/AppearanceDrawer').then((m) => ({ default: m.AppearanceDrawer })))
const SharePosterModal = lazy(() => import('@renderer/components/modals/SharePosterModal').then((m) => ({ default: m.SharePosterModal })))
const GameLinkModal = lazy(() => import('@renderer/components/modals/GameLinkModal').then((m) => ({ default: m.GameLinkModal })))
const ArtGalleryModal = lazy(() => import('@renderer/components/modals/ArtGalleryModal').then((m) => ({ default: m.ArtGalleryModal })))

const SHORTCUT_TABS: ViewTab[] = ['convene', 'echo', 'archive', 'version', 'log']

function LazyOnOpen({ open, children }: { open: boolean; children: ReactNode }) {
  const [everOpened, setEverOpened] = useState(open)
  useEffect(() => {
    if (open && !everOpened) setEverOpened(true)
  }, [open, everOpened])
  return everOpened ? <Suspense fallback={null}>{children}</Suspense> : null
}

function isEditable(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

function EmptyProfileCanvas({
  onOpenImport,
  onOpenKuroLink,
  onCreateProfile
}: {
  onOpenImport: () => void
  onOpenKuroLink: () => void
  onCreateProfile: (p: { uid: string; label: string; region: 'cn' | 'global' }) => Promise<void>
}) {
  const { t } = useT()
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const kuroSyncing = useSolisStore((s) => s.kuroSyncing)
  const kuroLastError = useSolisStore((s) => s.kuroLastError)
  const fetchKuroWidget = useSolisStore((s) => s.fetchKuroWidget)
  const syncKuroResonators = useSolisStore((s) => s.syncKuroResonators)

  const [creating, setCreating] = useState(false)
  const [uid, setUid] = useState('')
  const [label, setLabel] = useState('')
  const [region, setRegion] = useState<'cn' | 'global'>('cn')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uid.trim() || submitting) return
    setSubmitting(true)
    try {
      await onCreateProfile({ uid: uid.trim(), label: label.trim(), region })
    } finally {
      setSubmitting(false)
    }
  }

  const syncKuroNow = async () => {
    await fetchKuroWidget()
    await syncKuroResonators()
  }

  return (
    <div className="flex h-full min-h-[520px] items-center justify-center pb-12">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: WW_EASINGS.inkBrush }}
        className="ww-panel ww-panel--hero ww-ticks w-full max-w-xl px-8 py-10 text-center"
      >
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[rgba(var(--ww-element-rgb),0.4)] bg-[rgba(var(--ww-element-rgb),0.12)] shadow-[0_0_28px_-6px_rgba(var(--ww-element-rgb),0.55)]">
          <TacetMarkIcon className="h-7 w-7 text-[var(--ww-element)]" />
        </div>
        <div className="flex items-center justify-center gap-2">
          <h2 className="ww-title text-xl font-semibold text-[var(--ww-paper)]">{t('brand.title')}</h2>
          <CinnabarSeal>{t('nav.sealTag')}</CinnabarSeal>
        </div>
        <p className="mt-2 text-xs tracking-wider text-[var(--ww-paper-dim)]">{t('app.emptySubtitle')}</p>

        {(kuroStatus?.hasToken || kuroWidget) && (
          <div className="ww-panel ww-panel--flat mt-5 px-4 py-3 text-left text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--ww-paper)]">
                  {kuroWidget
                    ? `${kuroWidget.roleName || '漂泊者'} · ${kuroWidget.waveplatesCurrent}/${kuroWidget.waveplatesMax}`
                    : t('nav.kuroLinked')}
                </div>
                {kuroLastError && (
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ww-seal-text)]">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {kuroLastError}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={kuroSyncing}
                onClick={() => void syncKuroNow()}
                className="ww-btn ww-btn--primary flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold disabled:opacity-50"
              >
                {kuroSyncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {kuroSyncing ? t('app.syncing') : t('app.syncKuroNow')}
              </button>
            </div>
          </div>
        )}

        <div className="ww-brush-divider mx-auto my-6 max-w-xs" />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              id: 'import',
              label: t('app.importLocalLog'),
              icon: <Download className="h-4 w-4" />,
              cls: 'border-[rgba(var(--ww-element-rgb),0.45)] bg-[rgba(var(--ww-element-rgb),0.14)] text-[var(--ww-element)]',
              onClick: onOpenImport
            },
            {
              id: 'kuro',
              label: t('app.linkKuro'),
              icon: <Link2 className="h-4 w-4" />,
              cls: 'border-[rgba(200,70,58,0.45)] bg-[var(--ww-cinnabar-soft)] text-[var(--ww-seal-text)]',
              onClick: onOpenKuroLink
            },
            {
              id: 'uid',
              label: t('app.createUid'),
              icon: <UserPlus className="h-4 w-4" />,
              cls: 'border-[var(--ww-panel-border)] bg-[var(--ww-btn-bg)] text-[var(--ww-paper)] group-hover:border-[rgba(var(--ww-element-rgb),0.45)] group-hover:text-[var(--ww-element)]',
              onClick: () => setCreating((v) => !v)
            }
          ].map((a) => (
            <motion.button
              key={a.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={a.onClick}
              className={`ww-panel ww-panel--flat group flex flex-col items-center gap-2.5 p-4 text-center transition hover:border-[rgba(var(--ww-element-rgb),0.5)] ${
                a.id === 'uid' && creating ? 'border-[rgba(var(--ww-element-rgb),0.55)]' : ''
              }`}
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-lg border transition group-hover:scale-105 ${a.cls}`}>
                {a.icon}
              </span>
              <span className="text-xs font-semibold text-[var(--ww-paper)]">{a.label}</span>
            </motion.button>
          ))}
        </div>

        <AnimatePresence initial={false}>
          {creating && (
            <motion.form
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: 'auto', marginTop: 18 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              transition={WW_SPRINGS.smooth}
              onSubmit={(e) => void submit(e)}
              className="overflow-hidden text-left"
            >
              <div className="ww-panel ww-panel--flat space-y-2.5 p-4">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    autoFocus
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    placeholder={t('nav.uidPlaceholder')}
                    className="ww-num w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-3 py-2 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                  />
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={t('nav.labelPlaceholder')}
                    className="w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-3 py-2 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-1.5 text-[11px]">
                    {(
                      [
                        ['cn', t('nav.regionCn')],
                        ['global', t('nav.regionGlobal')]
                      ] as const
                    ).map(([r, labelText]) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRegion(r)}
                        className={`rounded px-2.5 py-1 transition ${
                          region === r
                            ? 'bg-[var(--ww-element)] font-semibold text-[var(--ww-ink-0)]'
                            : 'bg-[var(--ww-btn-bg)] text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]'
                        }`}
                      >
                        {labelText}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!uid.trim() || submitting}
                    className="ww-btn ww-btn--primary px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
                  >
                    {t('app.enterWorkshop')}
                  </button>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

export function App() {
  const { locale, t } = useT()
  const initApp = useSolisStore((s) => s.initApp)
  const initialized = useSolisStore((s) => s.initialized)
  const activeTab = useSolisStore((s) => s.activeTab)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const createProfile = useSolisStore((s) => s.createProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const toasts = useSolisStore((s) => s.toasts)
  const pushToast = useSolisStore((s) => s.pushToast)
  const dismissToast = useSolisStore((s) => s.dismissToast)
  const detectedClipboardUrl = useSolisStore((s) => s.detectedClipboardUrl)
  const clearDetectedClipboardUrl = useSolisStore((s) => s.clearDetectedClipboardUrl)
  const fetchGachaByUrl = useSolisStore((s) => s.fetchGachaByUrl)
  const importGachaFromText = useSolisStore((s) => s.importGachaFromText)
  const importModalOpen = useSolisStore((s) => s.importModalOpen)
  const appearanceDrawerOpen = useSolisStore((s) => s.appearanceDrawerOpen)
  const shareModalOpen = useSolisStore((s) => s.shareModalOpen)
  const gameLinkModalOpen = useSolisStore((s) => s.gameLinkModalOpen)
  const artGalleryModalOpen = useSolisStore((s) => s.artGalleryModalOpen)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setAppearanceDrawerOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const setShareModalOpen = useSolisStore((s) => s.setShareModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)

  const [dragActive, setDragActive] = useState(false)
  const anyModal = importModalOpen || appearanceDrawerOpen || shareModalOpen || gameLinkModalOpen || artGalleryModalOpen

  useEffect(() => {
    void initApp()
  }, [initApp])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImportModalOpen(false)
        setAppearanceDrawerOpen(false)
        setShareModalOpen(false)
        setGameLinkModalOpen(false)
        setArtGalleryModal(false)
        return
      }
      if (anyModal || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return
      if (document.querySelector('[data-ww-overlay="true"]')) return
      const idx = Number(e.key) - 1
      if (idx >= 0 && idx < SHORTCUT_TABS.length) setActiveTab(SHORTCUT_TABS[idx])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [anyModal, setActiveTab, setImportModalOpen, setAppearanceDrawerOpen, setShareModalOpen, setGameLinkModalOpen, setArtGalleryModal])

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (!file || !/\.(json|csv)$/i.test(file.name)) return
    try {
      await importGachaFromText(await file.text(), file.name)
    } catch (err) {
      pushToast('error', `拖放导入失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || e.relatedTarget === null) setDragActive(false)
      }}
      onDrop={onDrop}
      className="solis-ambient-mesh relative flex h-screen w-screen flex-row overflow-hidden bg-[var(--ww-ink-0)] text-[var(--ww-paper)]"
    >
      {/* Layer 0: Custom wallpaper (if set) + WebGL Ink-Wash & Frequency Shader */}
      {appearance.wallpaperDataUrl && (
        <div
          className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-45"
          style={{ backgroundImage: `url(${appearance.wallpaperDataUrl})` }}
        />
      )}
      <ResonanceShaderCanvas
        quality={appearance.motionQuality}
        enabled={appearance.useWebGLShader ?? true}
        themeId={appearance.themeId}
        customAccent={appearance.customAccent}
      />

      {/* Layer 1: Focus Resonator Official Splash Backdrop */}
      <SplashBackdrop />

      {/* Layer 2: Left Vertical Terminal Sidebar */}
      <SideNav />

      {/* Layer 2: Main Content Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        <TitleStrip />

        <AnimatePresence>
          {detectedClipboardUrl && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2, ease: WW_EASINGS.inkBrush }}
              className="relative z-20 flex items-center justify-between border-b border-[rgba(var(--ww-element-rgb),0.3)] bg-[rgba(var(--ww-element-rgb),0.12)] px-6 py-2 text-xs"
            >
              <span className="flex items-center gap-2 font-medium text-[var(--ww-paper)]">
                <ClipboardCheck className="h-4 w-4 text-[var(--ww-element)]" />
                {t('app.clipboardFound')} ·{' '}
                <span className="ww-num font-semibold text-[var(--ww-element)]">UID {detectedClipboardUrl.uid}</span> (
                {detectedClipboardUrl.region === 'global' ? t('nav.regionGlobal') : t('nav.regionCn')})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void fetchGachaByUrl(detectedClipboardUrl.rawUrl)
                    clearDetectedClipboardUrl()
                  }}
                  className="ww-btn ww-btn--primary px-3 py-1 text-xs font-bold"
                >
                  {t('app.syncNow')}
                </button>
                <button
                  type="button"
                  onClick={clearDetectedClipboardUrl}
                  aria-label={t('title.close')}
                  className="rounded p-1 text-[var(--ww-paper-dim)] transition hover:bg-white/10 hover:text-[var(--ww-paper)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-5">
          {!initialized ? (
            <div className="flex h-full items-center justify-center">
              <FrequencyLoader label={t('app.booting')} size="lg" />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                variants={getInkWipeVariants(appearance.motionQuality)}
                initial="initial"
                animate="animate"
                exit="exit"
                className="mx-auto h-full max-w-[1480px]"
              >
                {!activeProfile && (activeTab === 'convene' || activeTab === 'log' || activeTab === 'echo') ? (
                  <EmptyProfileCanvas
                    onOpenImport={() => setImportModalOpen(true)}
                    onOpenKuroLink={() => setGameLinkModalOpen(true)}
                    onCreateProfile={createProfile}
                  />
                ) : (
                  <Suspense
                    fallback={
                      <div className="flex h-64 items-center justify-center">
                        <FrequencyLoader label={t('app.loading')} size="md" />
                      </div>
                    }
                  >
                    {activeTab === 'convene' && <ConveneView />}
                    {activeTab === 'log' && <LogView />}
                    {activeTab === 'archive' && <ArchiveView />}
                    {activeTab === 'version' && <VersionView />}
                    {activeTab === 'echo' && <EchoView />}
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Drag & Drop File Overlay */}
      <AnimatePresence>
        {dragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[var(--ww-ink-0)]/80 backdrop-blur-sm"
          >
            <div className="ww-panel ww-panel--hero ww-ticks border-2 border-dashed border-[var(--ww-element)] px-12 py-9 text-center">
              <Upload className="mx-auto h-10 w-10 text-[var(--ww-element)]" />
              <div className="ww-title mt-3 text-lg font-bold text-[var(--ww-paper)]">{t('app.dropTitle')}</div>
              <div className="mt-1 text-xs text-[var(--ww-paper-dim)]">{t('app.dropSub')}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lazy Overlays */}
      <LazyOnOpen open={importModalOpen}>
        <ImportHubModal />
      </LazyOnOpen>
      <LazyOnOpen open={appearanceDrawerOpen}>
        <AppearanceDrawer />
      </LazyOnOpen>
      <LazyOnOpen open={shareModalOpen}>
        <SharePosterModal />
      </LazyOnOpen>
      <LazyOnOpen open={gameLinkModalOpen}>
        <GameLinkModal />
      </LazyOnOpen>
      <LazyOnOpen open={artGalleryModalOpen}>
        <ArtGalleryModal />
      </LazyOnOpen>

      {/* Toast Stack */}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[120] flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={WW_SPRINGS.snappy}
              className={`pointer-events-auto flex items-center gap-3 rounded-lg border bg-[var(--ww-panel-flat-bg)] px-4 py-2.5 text-xs font-medium text-[var(--ww-paper)] shadow-2xl backdrop-blur-md ${
                toast.type === 'success'
                  ? 'border-emerald-500/50'
                  : toast.type === 'error'
                    ? 'border-[var(--ww-cinnabar)]'
                    : toast.type === 'warning'
                      ? 'border-amber-500/55'
                      : 'border-[rgba(var(--ww-element-rgb),0.45)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  toast.type === 'success'
                    ? 'bg-emerald-500'
                    : toast.type === 'error'
                      ? 'bg-[var(--ww-cinnabar)]'
                      : toast.type === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-[var(--ww-element)]'
                }`}
              />
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="opacity-70 transition hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

export default App
