import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { AlertCircle, ClipboardCheck, Download, Link2, Loader2, RefreshCw, Upload, UserPlus, X } from 'lucide-react'
import { ResonanceShaderCanvas } from '@renderer/components/effects/ResonanceShaderCanvas'
import { TopNavBar } from '@renderer/components/layout/TopNavBar'
import { TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { useT } from '@renderer/i18n'
import { SOLIS_EASINGS, SOLIS_SPRINGS, getViewTransition, getViewVariants } from '@renderer/motion/tokens'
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
  useEffect(() => { if (open && !everOpened) setEverOpened(true) }, [open, everOpened])
  return everOpened ? <Suspense fallback={null}>{children}</Suspense> : null
}

function isEditable(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

function EmptyProfileCanvas({
  onOpenImport, onOpenKuroLink, onCreateProfile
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
    try { await onCreateProfile({ uid: uid.trim(), label: label.trim(), region }) }
    finally { setSubmitting(false) }
  }

  const syncKuroNow = async () => {
    await fetchKuroWidget()
    await syncKuroResonators()
  }

  return (
    <div className="flex h-full min-h-[520px] items-center justify-center pb-12">
      <motion.div initial={{ opacity: 0, y: 14, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.42, ease: SOLIS_EASINGS.silk }} className="solis-card w-full max-w-xl px-8 py-10 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] shadow-[0_0_28px_-6px_var(--solis-glow)]">
          <TacetMarkIcon className="tacet-pulse h-7 w-7 text-[var(--solis-accent)]" />
        </div>
        <h1 className="text-xl font-semibold tracking-[0.18em]">{t('brand.title')}</h1>
        <p className="mt-2 text-xs tracking-wider text-[var(--solis-text-muted)]">{t('app.emptySubtitle')}</p>

        {(kuroStatus?.hasToken || kuroWidget) && (
          <div className="mt-5 rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)]/50 px-4 py-3 text-left text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--solis-text)]">
                  {kuroWidget ? `${kuroWidget.roleName || '漂泊者'} · ${kuroWidget.waveplatesCurrent}/${kuroWidget.waveplatesMax}` : t('nav.kuroLinked')}
                </div>
                {kuroLastError && (
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-rose-300">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {kuroLastError}
                  </div>
                )}
              </div>
              <button type="button" disabled={kuroSyncing} onClick={() => void syncKuroNow()} className="solis-btn flex shrink-0 items-center gap-1.5 bg-[var(--solis-accent)] px-3 py-1.5 text-[11px] font-bold text-black disabled:opacity-50">
                {kuroSyncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {kuroSyncing ? t('app.syncing') : t('app.syncKuroNow')}
              </button>
            </div>
          </div>
        )}

        <div className="mx-auto my-6 h-px w-24 bg-gradient-to-r from-transparent via-[var(--solis-border)] to-transparent" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { id: 'import', label: t('app.importLocalLog'), icon: <Download className="h-4 w-4" />, cls: 'border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]', onClick: onOpenImport },
            { id: 'kuro', label: t('app.linkKuro'), icon: <Link2 className="h-4 w-4" />, cls: 'border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-secondary)] group-hover:border-[var(--solis-border)]', onClick: onOpenKuroLink },
            { id: 'uid', label: t('app.createUid'), icon: <UserPlus className="h-4 w-4" />, cls: 'border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-text)] group-hover:border-[var(--solis-border)] group-hover:text-[var(--solis-accent)]', onClick: () => setCreating((v) => !v) }
          ].map((a) => (
            <button key={a.id} type="button" onClick={a.onClick} className={`solis-card solis-card-interactive group flex flex-col items-center gap-2.5 p-4 text-center ${a.id === 'uid' && creating ? 'border-[var(--solis-border)]' : ''}`}>
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl border transition group-hover:scale-105 ${a.cls}`}>{a.icon}</span>
              <span className="text-xs font-semibold">{a.label}</span>
            </button>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {creating && (
            <motion.form initial={{ opacity: 0, height: 0, marginTop: 0 }} animate={{ opacity: 1, height: 'auto', marginTop: 18 }} exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={SOLIS_SPRINGS.smooth} onSubmit={(e) => void submit(e)} className="overflow-hidden text-left">
              <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 p-4 backdrop-blur-md">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input autoFocus value={uid} onChange={(e) => setUid(e.target.value)} placeholder="输入你的游戏 UID" className="font-mono-num w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/35 px-3 py-2 text-xs outline-none focus:border-[var(--solis-accent)]" />
                  <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="档案备注（可选）" className="w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/35 px-3 py-2 text-xs outline-none focus:border-[var(--solis-accent)]" />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-1.5 text-[11px]">
                    {([['cn', '国服'], ['global', '国际服']] as const).map(([r, t]) => (
                      <button key={r} type="button" onClick={() => setRegion(r)} className={`rounded-md px-2.5 py-1 transition ${region === r ? 'bg-[var(--solis-accent)] font-semibold text-black' : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'}`}>{t}</button>
                    ))}
                  </div>
                  <button type="submit" disabled={!uid.trim() || submitting} className="solis-btn bg-[var(--solis-accent)] px-4 py-1.5 text-xs font-semibold text-black disabled:opacity-40">进入工坊</button>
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

  useEffect(() => { void initApp() }, [initApp])
  useEffect(() => { document.documentElement.lang = locale }, [locale])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImportModalOpen(false); setAppearanceDrawerOpen(false); setShareModalOpen(false); setGameLinkModalOpen(false); setArtGalleryModal(false)
        return
      }
      if (anyModal || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return
      const idx = Number(e.key) - 1
      if (idx >= 0 && idx < SHORTCUT_TABS.length) setActiveTab(SHORTCUT_TABS[idx])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [anyModal, setActiveTab, setImportModalOpen, setAppearanceDrawerOpen, setShareModalOpen, setGameLinkModalOpen, setArtGalleryModal])

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (!file || !/\.(json|csv)$/i.test(file.name)) return
    try {
      await importGachaFromText(await file.text(), file.name)
    } catch (err) {
      pushToast('error', `拖放导入失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDragActive(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDragActive(false) }} onDrop={onDrop} className="solis-ambient-mesh relative flex h-screen w-screen flex-col overflow-hidden text-[var(--solis-text)]">
      {appearance.wallpaperDataUrl && <div className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-55" style={{ backgroundImage: `url(${appearance.wallpaperDataUrl})` }} />}
      <ResonanceShaderCanvas quality={appearance.motionQuality} enabled={appearance.useWebGLShader ?? true} themeId={appearance.themeId} customAccent={appearance.customAccent} />
      <TopNavBar />

      <AnimatePresence>
        {detectedClipboardUrl && (
          <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="relative z-30 flex items-center justify-between border-b border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-5 py-2 text-xs backdrop-blur-md">
            <span className="flex items-center gap-2 font-semibold">
              <ClipboardCheck className="h-4 w-4 text-[var(--solis-accent)]" />
              检测到剪贴板中的《鸣潮》唤取链接 · UID {detectedClipboardUrl.uid} ({detectedClipboardUrl.region === 'global' ? '国际服' : '国服'})
            </span>
            <div className="flex items-center gap-2">
              <button onClick={() => { void fetchGachaByUrl(detectedClipboardUrl.rawUrl); clearDetectedClipboardUrl() }} className="rounded bg-[var(--solis-accent)] px-3 py-1 font-bold text-black">立即同步</button>
              <button onClick={clearDetectedClipboardUrl} className="rounded p-1 hover:bg-white/10"><X className="h-3.5 w-3.5" /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-6 pt-6">
        {!initialized ? (
          <div className="flex h-full items-center justify-center text-sm tracking-widest text-[var(--solis-accent)]">{t('app.booting')}</div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={activeTab} variants={getViewVariants(appearance.motionQuality)} initial="initial" animate="animate" exit="exit" transition={getViewTransition(appearance.motionQuality)} className="mx-auto h-full max-w-[1440px]">
              {!activeProfile && (activeTab === 'convene' || activeTab === 'log' || activeTab === 'echo') ? (
                <EmptyProfileCanvas onOpenImport={() => setImportModalOpen(true)} onOpenKuroLink={() => setGameLinkModalOpen(true)} onCreateProfile={createProfile} />
              ) : (
                <Suspense fallback={<div className="flex h-64 items-center justify-center text-xs tracking-widest text-[var(--solis-text-dim)]">{t('app.loading')}</div>}>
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

      <AnimatePresence>
        {dragActive && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="solis-card border-2 border-dashed border-[var(--solis-accent)] bg-[var(--solis-bg-elevated)] px-10 py-8 text-center">
              <Upload className="mx-auto h-10 w-10 text-[var(--solis-accent)]" />
              <div className="mt-3 text-lg font-bold">释放文件以无感导入</div>
              <div className="mt-1 text-xs text-[var(--solis-text-muted)]">支持原生 JSON · WWGF · UIGF v4 · CSV 格式</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <LazyOnOpen open={importModalOpen}><ImportHubModal /></LazyOnOpen>
      <LazyOnOpen open={appearanceDrawerOpen}><AppearanceDrawer /></LazyOnOpen>
      <LazyOnOpen open={shareModalOpen}><SharePosterModal /></LazyOnOpen>
      <LazyOnOpen open={gameLinkModalOpen}><GameLinkModal /></LazyOnOpen>
      <LazyOnOpen open={artGalleryModalOpen}><ArtGalleryModal /></LazyOnOpen>

      <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, x: 24, scale: 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 24, scale: 0.96 }} className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${t.type === 'success' ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200' : t.type === 'error' ? 'border-rose-500/40 bg-rose-950/90 text-rose-200' : t.type === 'warning' ? 'border-orange-500/40 bg-orange-950/90 text-orange-200' : 'border-[var(--solis-border)] bg-[var(--solis-bg-elevated)]/95 text-[var(--solis-text)]'}`}>
              <span>{t.text}</span>
              <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

export default App
