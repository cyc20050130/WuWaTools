import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ClipboardCheck, Download, Link2, RefreshCw, Upload, UserPlus, X } from 'lucide-react'
import { ResonanceShaderCanvas } from '@renderer/components/effects/ResonanceShaderCanvas'
import { TopNavBar } from '@renderer/components/layout/TopNavBar'
import { AppearanceDrawer } from '@renderer/components/modals/AppearanceDrawer'
import { ArtGalleryModal } from '@renderer/components/modals/ArtGalleryModal'
import { GameLinkModal } from '@renderer/components/modals/GameLinkModal'
import { ImportHubModal } from '@renderer/components/modals/ImportHubModal'
import { SharePosterModal } from '@renderer/components/modals/SharePosterModal'
import { TacetMarkIcon, WaveplateIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { SOLIS_EASINGS, SOLIS_SPRINGS, getViewTransition, getViewVariants } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ArchiveView } from '@renderer/views/ArchiveView'
import { ConveneView } from '@renderer/views/ConveneView'
import { EchoView } from '@renderer/views/EchoView'
import { LogView } from '@renderer/views/LogView'
import { VersionView } from '@renderer/views/VersionView'
import type { KuroBbsStatus, KuroWidgetSummary, ViewTab } from '@shared/types/domain'

const SHORTCUT_TABS: ViewTab[] = ['convene', 'echo', 'archive', 'version', 'log']

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

function EmptyProfileCanvas({
  onOpenImport,
  onOpenKuroLink,
  onCreateProfile,
  kuroStatus,
  kuroWidget,
  onSyncKuroNow
}: {
  onOpenImport: () => void
  onOpenKuroLink: () => void
  onCreateProfile: (params: { uid: string; label: string; region: 'cn' | 'global' }) => Promise<void>
  kuroStatus: KuroBbsStatus | null
  kuroWidget: KuroWidgetSummary | null
  onSyncKuroNow: () => Promise<void>
}) {
  const [creating, setCreating] = useState(false)
  const [uid, setUid] = useState('')
  const [label, setLabel] = useState('')
  const [region, setRegion] = useState<'cn' | 'global'>('cn')
  const [submitting, setSubmitting] = useState(false)
  const [syncingKuro, setSyncingKuro] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUid = uid.trim()
    if (!cleanUid || submitting) return
    setSubmitting(true)
    try {
      await onCreateProfile({ uid: cleanUid, label: label.trim(), region })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSyncKuro = async () => {
    if (syncingKuro) return
    setSyncingKuro(true)
    try {
      await onSyncKuroNow()
    } finally {
      setSyncingKuro(false)
    }
  }

  const hasKuroLinked = Boolean(kuroStatus?.hasToken || kuroWidget)

  return (
    <div className="flex h-full min-h-[520px] items-center justify-center pb-12">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.42, ease: SOLIS_EASINGS.silk }}
        className="solis-card w-full max-w-xl px-8 py-10 text-center"
      >
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] shadow-[0_0_28px_-6px_var(--solis-glow)]">
          <TacetMarkIcon className="tacet-pulse h-7 w-7 text-[var(--solis-accent)]" />
        </div>

        <h1 className="text-xl font-semibold tracking-[0.18em] text-[var(--solis-text)]">
          鸣潮工坊
        </h1>
        <p className="mt-2 text-xs tracking-wider text-[var(--solis-text-muted)]">
          选择一种方式建立你的漂泊者档案
        </p>

        <div className="mx-auto my-6 h-px w-24 bg-gradient-to-r from-transparent via-[var(--solis-border)] to-transparent" />

        {hasKuroLinked && (
          <div className="mb-5 rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)]/60 p-4 text-left backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--solis-text)]">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
                  <span>
                    {kuroWidget?.roleName
                      ? `库街区已联动 · ${kuroWidget.roleName}`
                      : '库街区账号已授权'}
                  </span>
                </div>
                {kuroWidget && (
                  <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px] tabular-nums text-[var(--solis-text-muted)]">
                    <span className="flex items-center gap-1 text-[var(--solis-secondary)]">
                      <WaveplateIcon className="h-3 w-3" />
                      {kuroWidget.waveplatesCurrent ?? 0}/{kuroWidget.waveplatesMax ?? 240}
                    </span>
                    {kuroWidget.unionLevel > 0 && <span>Lv.{kuroWidget.unionLevel}</span>}
                    {(kuroWidget.towerStarsMax ?? 0) > 0 && (
                      <span className="text-[var(--solis-accent)]">
                        深塔 {kuroWidget.towerStars ?? 0}★
                      </span>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={syncingKuro}
                onClick={() => void handleSyncKuro()}
                className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingKuro ? 'animate-spin' : ''}`} />
                {syncingKuro ? '同步中...' : '立即同步库街区角色与波片'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={onOpenImport}
            className="solis-card solis-card-interactive group flex flex-col items-center gap-2.5 p-4 text-center"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)] transition group-hover:scale-105">
              <Download className="h-4 w-4" />
            </span>
            <span className="text-xs font-semibold text-[var(--solis-text)]">导入本地日志</span>
          </button>

          <button
            type="button"
            onClick={onOpenKuroLink}
            className="solis-card solis-card-interactive group flex flex-col items-center gap-2.5 p-4 text-center"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-secondary)] transition group-hover:scale-105 group-hover:border-[var(--solis-border)]">
              <Link2 className="h-4 w-4" />
            </span>
            <span className="text-xs font-semibold text-[var(--solis-text)]">联动库街区</span>
          </button>

          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className={`solis-card solis-card-interactive group flex flex-col items-center gap-2.5 p-4 text-center ${
              creating ? 'border-[var(--solis-border)]' : ''
            }`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-text)] transition group-hover:scale-105 group-hover:border-[var(--solis-border)] group-hover:text-[var(--solis-accent)]">
              <UserPlus className="h-4 w-4" />
            </span>
            <span className="text-xs font-semibold text-[var(--solis-text)]">新建 UID</span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {creating && (
            <motion.form
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: 'auto', marginTop: 18 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              transition={SOLIS_SPRINGS.smooth}
              onSubmit={(e) => void handleSubmit(e)}
              className="overflow-hidden text-left"
            >
              <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-black/25 p-4 backdrop-blur-md">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    autoFocus
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    placeholder="输入你的游戏 UID"
                    className="font-mono-num w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/35 px-3 py-2 text-xs text-[var(--solis-text)] outline-none transition focus:border-[var(--solis-accent)]"
                  />
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="档案备注（可选）"
                    className="w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/35 px-3 py-2 text-xs text-[var(--solis-text)] outline-none transition focus:border-[var(--solis-accent)]"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRegion('cn')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        region === 'cn'
                          ? 'bg-[var(--solis-accent)] font-semibold text-black'
                          : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                      }`}
                    >
                      国服
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegion('global')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        region === 'global'
                          ? 'bg-[var(--solis-accent)] font-semibold text-black'
                          : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                      }`}
                    >
                      国际服
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={!uid.trim() || submitting}
                    className="solis-btn bg-[var(--solis-accent)] px-4 py-1.5 text-xs font-semibold text-black disabled:opacity-40"
                  >
                    进入工坊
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
  const initApp = useSolisStore((s) => s.initApp)
  const initialized = useSolisStore((s) => s.initialized)
  const activeTab = useSolisStore((s) => s.activeTab)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const createProfile = useSolisStore((s) => s.createProfile)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const fetchKuroWidget = useSolisStore((s) => s.fetchKuroWidget)
  const syncKuroResonators = useSolisStore((s) => s.syncKuroResonators)
  const appearance = useSolisStore((s) => s.appearance)
  const toasts = useSolisStore((s) => s.toasts)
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

  const [globalDragActive, setGlobalDragActive] = useState(false)
  const anyModalOpen =
    importModalOpen ||
    appearanceDrawerOpen ||
    shareModalOpen ||
    gameLinkModalOpen ||
    artGalleryModalOpen

  useEffect(() => {
    void initApp()
  }, [initApp])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImportModalOpen(false)
        setAppearanceDrawerOpen(false)
        setShareModalOpen(false)
        setGameLinkModalOpen(false)
        setArtGalleryModal(false)
        return
      }

      if (anyModalOpen || e.ctrlKey || e.metaKey || e.altKey || isEditableElement(e.target)) {
        return
      }

      const idx = Number(e.key) - 1
      if (idx >= 0 && idx < SHORTCUT_TABS.length) {
        setActiveTab(SHORTCUT_TABS[idx])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    anyModalOpen,
    setActiveTab,
    setImportModalOpen,
    setAppearanceDrawerOpen,
    setShareModalOpen,
    setGameLinkModalOpen,
    setArtGalleryModal
  ])

  const handleGlobalDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setGlobalDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    if (file.name.toLowerCase().endsWith('.json') || file.name.toLowerCase().endsWith('.csv')) {
      try {
        const text = await file.text()
        await importGachaFromText(text, file.name)
      } catch {
        // Store handles error toast; prevent unhandled rejection on unreadable file
      }
    }
  }

  const viewVariants = getViewVariants(appearance.motionQuality)
  const viewTransition = getViewTransition(appearance.motionQuality)

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setGlobalDragActive(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setGlobalDragActive(false)
      }}
      onDrop={handleGlobalDrop}
      className="solis-ambient-mesh relative flex h-screen w-screen flex-col overflow-hidden text-[var(--solis-text)]"
    >
      {/* 自定义壁纸层（配合高通透磨砂玻璃卡片产生真实折射质感） */}
      {appearance.wallpaperDataUrl && (
        <div
          className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-55"
          style={{ backgroundImage: `url(${appearance.wallpaperDataUrl})` }}
        />
      )}

      {/* WebGL GLSL 频率共振着色器背景（平衡/精简或不支持时自动降级为 Canvas 2D） */}
      <ResonanceShaderCanvas
        quality={appearance.motionQuality}
        enabled={appearance.useWebGLShader ?? true}
        themeId={appearance.themeId}
        customAccent={appearance.customAccent}
      />

      {/* 顶部单栏导航 */}
      <TopNavBar />

      {/* 剪贴板自动识别浮动同步条 */}
      <AnimatePresence>
        {detectedClipboardUrl && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="relative z-30 flex items-center justify-between border-b border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-5 py-2 text-xs backdrop-blur-md"
          >
            <div className="flex items-center gap-2 font-semibold">
              <ClipboardCheck className="h-4 w-4 text-[var(--solis-accent)]" />
              <span>
                检测到剪贴板中的《鸣潮》唤取链接 · UID {detectedClipboardUrl.uid} (
                {detectedClipboardUrl.region === 'global' ? '国际服' : '国服'})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  void fetchGachaByUrl(detectedClipboardUrl.rawUrl)
                  clearDetectedClipboardUrl()
                }}
                className="rounded bg-[var(--solis-accent)] px-3 py-1 font-bold text-black"
              >
                立即同步
              </button>
              <button
                onClick={clearDetectedClipboardUrl}
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 主视图滚动区域 */}
      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-6 pt-6">
        {!initialized ? (
          <div className="flex h-full items-center justify-center text-sm tracking-widest text-[var(--solis-accent)]">
            正在启动...
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              variants={viewVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={viewTransition}
              className="mx-auto h-full max-w-[1440px]"
            >
              {!activeProfile && (activeTab === 'convene' || activeTab === 'log' || activeTab === 'echo') ? (
                <EmptyProfileCanvas
                  onOpenImport={() => setImportModalOpen(true)}
                  onOpenKuroLink={() => setGameLinkModalOpen(true)}
                  onCreateProfile={createProfile}
                  kuroStatus={kuroStatus}
                  kuroWidget={kuroWidget}
                  onSyncKuroNow={async () => {
                    await fetchKuroWidget()
                    await syncKuroResonators()
                  }}
                />
              ) : (
                <>
                  {activeTab === 'convene' && <ConveneView />}
                  {activeTab === 'log' && <LogView />}
                  {activeTab === 'archive' && <ArchiveView />}
                  {activeTab === 'version' && <VersionView />}
                  {activeTab === 'echo' && <EchoView />}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* 全局文件拖放蒙层 */}
      <AnimatePresence>
        {globalDragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
          >
            <div className="solis-card border-2 border-dashed border-[var(--solis-accent)] bg-[var(--solis-bg-elevated)] px-10 py-8 text-center">
              <Upload className="mx-auto h-10 w-10 text-[var(--solis-accent)]" />
              <div className="mt-3 text-lg font-bold">释放文件以无感导入</div>
              <div className="mt-1 text-xs text-[var(--solis-text-muted)]">
                支持原生 JSON · WWGF · UIGF v4 · CSV 格式
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 弹窗与抽屉 */}
      <ImportHubModal />
      <AppearanceDrawer />
      <SharePosterModal />
      <GameLinkModal />
      <ArtGalleryModal />

      {/* 轻量 Toast 通知栈 */}
      <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              className={`pointer-events-auto flex items-center gap-3 rounded border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
                t.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
                  : t.type === 'error'
                    ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                    : t.type === 'warning'
                      ? 'border-orange-500/40 bg-orange-950/90 text-orange-200'
                      : 'border-[var(--solis-border)] bg-[var(--solis-bg-elevated)]/95 text-[var(--solis-text)]'
              }`}
            >
              <span>{t.text}</span>
              <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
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
