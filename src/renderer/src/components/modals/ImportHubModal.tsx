import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardPaste,
  FolderSearch,
  History,
  KeyRound,
  Link2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Upload,
  X
} from 'lucide-react'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'

export function ImportHubModal() {
  const open = useSolisStore((s) => s.importModalOpen)
  const setOpen = useSolisStore((s) => s.setImportModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const gameInstalls = useSolisStore((s) => s.gameInstalls)
  const discoverGameInstalls = useSolisStore((s) => s.discoverGameInstalls)
  const pickGameDirectory = useSolisStore((s) => s.pickGameDirectory)
  const fetchGachaByUrl = useSolisStore((s) => s.fetchGachaByUrl)
  const importProgress = useSolisStore((s) => s.importProgress)
  const clipboardWatching = useSolisStore((s) => s.clipboardWatching)
  const detectedClipboardUrl = useSolisStore((s) => s.detectedClipboardUrl)
  const clearDetectedClipboardUrl = useSolisStore((s) => s.clearDetectedClipboardUrl)
  const toggleClipboardWatch = useSolisStore((s) => s.toggleClipboardWatch)
  const openImportFileDialog = useSolisStore((s) => s.openImportFileDialog)
  const importGachaFromText = useSolisStore((s) => s.importGachaFromText)
  const snapshots = useSolisStore((s) => s.snapshots)
  const createManualSnapshot = useSolisStore((s) => s.createManualSnapshot)
  const restoreSnapshot = useSolisStore((s) => s.restoreSnapshot)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [manualUrl, setManualUrl] = useState('')
  const [dragging, setDragging] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanHint, setScanHint] = useState<string | null>(null)

  const isFetching =
    importProgress?.stage === 'fetching' || importProgress?.stage === 'merging'

  const handleOneClickScanAndSync = async () => {
    setScanning(true)
    setScanHint(null)
    try {
      await discoverGameInstalls()
      const installs = useSolisStore.getState().gameInstalls
      const readyInstall = installs.find((i) => i.detectedGachaUrl)
      if (readyInstall?.detectedGachaUrl) {
        await fetchGachaByUrl(readyInstall.detectedGachaUrl)
      } else if (installs.length > 0) {
        setScanHint('已定位游戏日志，但未检测到链接。请先在游戏内打开「唤取 → 唤取记录」翻页后再试。')
      } else {
        setScanHint('未自动发现游戏目录，请点击「手动选择」定位鸣潮文件夹或 Client.log。')
      }
    } finally {
      setScanning(false)
    }
  }

  const handlePasteFromClipboard = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) {
        pushToast('info', '剪贴板为空，请先复制鸣潮唤取链接')
        return
      }
      setManualUrl(text)
    } catch {
      pushToast('warning', '无法读取剪贴板，请直接按 Ctrl+V 粘贴链接')
    }
  }

  const handleDropFile = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const text = await file.text()
    await importGachaFromText(text, file.name)
  }

  const readyCount = gameInstalls.filter((i) => i.detectedGachaUrl).length

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card max-h-[88vh] w-full max-w-3xl overflow-y-auto border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-6 shadow-2xl"
          >
            {/* 头部 + 连接器健康状态胶囊 */}
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-[var(--solis-border-subtle)] pb-4">
              <div>
                <h2 className="text-base font-bold tracking-wide">唤取记录导入与快照中心</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                    <ShieldCheck className="h-3 w-3" />
                    本地只读{readyCount > 0 ? ` · 已就绪 (${readyCount})` : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
                      clipboardWatching
                        ? 'border-purple-400/40 bg-purple-500/15 text-purple-200'
                        : 'border-[var(--solis-border-subtle)] bg-white/5 text-[var(--solis-text-muted)]'
                    }`}
                  >
                    <ClipboardCheck className="h-3 w-3" />
                    剪贴板监听：{clipboardWatching ? '运行中' : '关闭'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-white/5 px-2.5 py-0.5 font-mono-num text-[var(--solis-text-muted)]">
                    <History className="h-3 w-3" />
                    快照 {snapshots.length}/12
                  </span>
                </div>
              </div>
              <button
                aria-label="关闭"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10 hover:text-[var(--solis-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 剪贴板即时检测横幅 */}
            {detectedClipboardUrl && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-purple-100">
                  <ClipboardCheck className="h-4 w-4 shrink-0 text-purple-300" />
                  <span>
                    已捕获剪贴板唤取链接 · UID {detectedClipboardUrl.uid} (
                    {detectedClipboardUrl.region === 'global' ? '国际服' : '国服'})
                  </span>
                </div>
                <button
                  disabled={isFetching}
                  onClick={() => {
                    void fetchGachaByUrl(detectedClipboardUrl.rawUrl)
                    clearDetectedClipboardUrl()
                  }}
                  className="shrink-0 rounded-lg bg-purple-400 px-3 py-1 font-bold text-black hover:brightness-110 disabled:opacity-50"
                >
                  立即同步
                </button>
              </div>
            )}

            {/* 实时拉取进度横幅 */}
            {importProgress && (
              <div
                className={`mb-4 rounded-xl border px-4 py-3 text-xs ${
                  importProgress.stage === 'error'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    : importProgress.stage === 'done'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-text)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="flex items-center gap-2">
                    {importProgress.stage === 'error' ? (
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    ) : importProgress.stage === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--solis-accent)]" />
                    )}
                    <span>{importProgress.message}</span>
                  </span>
                  {importProgress.fetchedCount > 0 && (
                    <span className="font-mono-num tabular-nums shrink-0 text-[var(--solis-accent)]">
                      {importProgress.fetchedCount} 条
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* 主推通道：一键本地日志扫描并同步 */}
            <div className="rounded-xl border border-[var(--solis-border)] bg-[var(--solis-bg)]/65 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <FolderSearch className="h-4 w-4 text-[var(--solis-accent)]" />
                    <span>本机 Client.log 一键导入（国服 / B 服 / WeGame / 国际服）</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--solis-text-muted)]">
                    请先在游戏中打开「唤取记录」页面，再点击下方按钮自动提取并去重合并。
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    disabled={scanning || isFetching}
                    onClick={() => void handleOneClickScanAndSync()}
                    className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-2 text-xs font-bold text-black disabled:opacity-50"
                  >
                    {scanning || isFetching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FolderSearch className="h-3.5 w-3.5" />
                    )}
                    {scanning ? '正在扫描...' : isFetching ? '正在同步...' : '一键扫描并同步'}
                  </button>
                  <button
                    disabled={scanning || isFetching}
                    onClick={() => void pickGameDirectory()}
                    className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-3 py-2 text-xs text-[var(--solis-text-muted)] hover:border-[var(--solis-border)] hover:text-[var(--solis-text)] disabled:opacity-50"
                  >
                    手动选择
                  </button>
                </div>
              </div>

              {scanHint && (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {scanHint}
                </div>
              )}

              {gameInstalls.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {gameInstalls.map((inst) => (
                    <div
                      key={inst.logPath}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono-num font-semibold">
                          [{inst.region === 'global' ? '国际服' : '国服'}] {inst.installPath}
                        </div>
                        <div className="text-[11px] text-[var(--solis-text-muted)]">
                          {inst.detectedGachaUrl
                            ? '已提取有效唤取链接'
                            : '已定位日志 · 请在游戏内打开唤取记录后重新扫描'}
                        </div>
                      </div>
                      {inst.detectedGachaUrl && (
                        <button
                          disabled={isFetching}
                          onClick={() => void fetchGachaByUrl(inst.detectedGachaUrl!)}
                          className="shrink-0 rounded-lg bg-[var(--solis-secondary)] px-3 py-1 font-bold text-black hover:brightness-110 disabled:opacity-50"
                        >
                          同步
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 库街区账号登录与声骸面板同步直达入口 */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)]/50 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--solis-border)] bg-[var(--solis-bg)]/75">
                  <KeyRound className="h-4 w-4 text-[var(--solis-accent)]" />
                </div>
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span>库街区账号登录 / 同步角色声骸面板</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        kuroStatus?.hasToken
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/10 text-[var(--solis-text-muted)]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          kuroStatus?.hasToken ? 'bg-emerald-400' : 'bg-[var(--solis-accent)]'
                        }`}
                      />
                      {kuroStatus?.hasToken ? '已绑定' : '未绑定'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                    支持网页一键登录加密托管 Token，实时同步结晶波片、深塔进度与全角色声骸配置。
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setOpen(false)
                  setGameLinkModalOpen(true)
                }}
                className="solis-btn flex shrink-0 items-center gap-1.5 bg-[var(--solis-accent)] px-3.5 py-1.5 text-xs font-bold text-black"
              >
                {kuroStatus?.hasToken ? '管理与同步' : '去登录库街区'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 辅助导入通道：链接粘贴 + 剪贴板监听 + 文件拖放 */}
            <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {/* URL 直连 + 剪贴板监听 */}
              <div className="flex flex-col justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <Link2 className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
                      唤取链接直连 / 云·鸣潮
                    </span>
                    <button
                      onClick={() => void toggleClipboardWatch(!clipboardWatching)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        clipboardWatching
                          ? 'bg-purple-400/20 text-purple-200 ring-1 ring-purple-400/40'
                          : 'bg-white/5 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                      }`}
                    >
                      {clipboardWatching ? '监听中' : '开启剪贴板监听'}
                    </button>
                  </div>

                  <div className="mt-3 flex gap-1.5">
                    <input
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && manualUrl.trim() && !isFetching) {
                          void fetchGachaByUrl(manualUrl.trim())
                        }
                      }}
                      placeholder="粘贴 aki-gm-resources 唤取链接..."
                      className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--solis-secondary)]"
                    />
                    <button
                      title="从剪贴板粘贴"
                      onClick={() => void handlePasteFromClipboard()}
                      className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" />
                    </button>
                    <button
                      disabled={!manualUrl.trim() || isFetching}
                      onClick={() => void fetchGachaByUrl(manualUrl.trim())}
                      className="solis-btn bg-[var(--solis-secondary)] px-3 py-1.5 text-xs font-bold text-black disabled:opacity-45"
                    >
                      拉取
                    </button>
                  </div>
                </div>
              </div>

              {/* 跨工具文件拖放导入 */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDropFile}
                className={`flex items-center justify-between gap-3 rounded-xl border-2 border-dashed p-4 transition ${
                  dragging
                    ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                    : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Upload className="h-3.5 w-3.5 text-emerald-400" />
                    <span>文件导入（拖放或选择）</span>
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                    支持 WWGF · UIGF v4 · JSON · CSV
                  </div>
                </div>
                <button
                  onClick={() => void openImportFileDialog()}
                  className="shrink-0 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  选择文件
                </button>
              </div>
            </div>

            {/* 本地原子快照与回滚 */}
            <div className="mt-4 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <History className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                  <span>
                    本地保护快照{activeProfile ? ` · UID ${activeProfile.uid}` : ''}
                  </span>
                </div>
                <button
                  disabled={!activeProfile}
                  onClick={() => void createManualSnapshot('手动备份快照')}
                  className="rounded-lg border border-[var(--solis-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)] disabled:opacity-40"
                >
                  + 立即备份
                </button>
              </div>

              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {snapshots.length === 0 ? (
                  <div className="py-3 text-center text-xs text-[var(--solis-text-dim)]">
                    暂无历史快照，每次导入或同步前会自动创建保护快照。
                  </div>
                ) : (
                  snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-semibold">{snap.reason}</div>
                        <div className="font-mono-num tabular-nums text-[10px] text-[var(--solis-text-muted)]">
                          {new Date(snap.createdAt).toLocaleString()} · {snap.recordCount} 抽 ·{' '}
                          {snap.echoCount} 声骸
                        </div>
                      </div>
                      <button
                        onClick={() => void restoreSnapshot(snap.id)}
                        className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--solis-border)] px-2.5 py-1 text-[11px] text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]"
                      >
                        <RotateCcw className="h-3 w-3" /> 回滚
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
