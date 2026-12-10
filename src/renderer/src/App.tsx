import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ClipboardCheck, Upload, X } from 'lucide-react'
import { ResonanceShaderCanvas } from '@renderer/components/effects/ResonanceShaderCanvas'
import { TopNavBar } from '@renderer/components/layout/TopNavBar'
import { AppearanceDrawer } from '@renderer/components/modals/AppearanceDrawer'
import { ArtGalleryModal } from '@renderer/components/modals/ArtGalleryModal'
import { GameLinkModal } from '@renderer/components/modals/GameLinkModal'
import { ImportHubModal } from '@renderer/components/modals/ImportHubModal'
import { SharePosterModal } from '@renderer/components/modals/SharePosterModal'
import { getViewTransition, getViewVariants } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ArchiveView } from '@renderer/views/ArchiveView'
import { ConveneView } from '@renderer/views/ConveneView'
import { EchoView } from '@renderer/views/EchoView'
import { LogView } from '@renderer/views/LogView'
import { VersionView } from '@renderer/views/VersionView'

export function App() {
  const initApp = useSolisStore((s) => s.initApp)
  const initialized = useSolisStore((s) => s.initialized)
  const activeTab = useSolisStore((s) => s.activeTab)
  const appearance = useSolisStore((s) => s.appearance)
  const toasts = useSolisStore((s) => s.toasts)
  const dismissToast = useSolisStore((s) => s.dismissToast)
  const detectedClipboardUrl = useSolisStore((s) => s.detectedClipboardUrl)
  const clearDetectedClipboardUrl = useSolisStore((s) => s.clearDetectedClipboardUrl)
  const fetchGachaByUrl = useSolisStore((s) => s.fetchGachaByUrl)
  const importGachaFromText = useSolisStore((s) => s.importGachaFromText)

  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setAppearanceDrawerOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const setShareModalOpen = useSolisStore((s) => s.setShareModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)

  const [globalDragActive, setGlobalDragActive] = useState(false)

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
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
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
      const text = await file.text()
      await importGachaFromText(text, file.name)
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
              {activeTab === 'convene' && <ConveneView />}
              {activeTab === 'log' && <LogView />}
              {activeTab === 'archive' && <ArchiveView />}
              {activeTab === 'version' && <VersionView />}
              {activeTab === 'echo' && <EchoView />}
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
