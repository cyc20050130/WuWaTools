import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  ClipboardCheck,
  FolderSearch,
  HardDrive,
  History,
  Link2,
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
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const gameInstalls = useSolisStore((s) => s.gameInstalls)
  const discoverGameInstalls = useSolisStore((s) => s.discoverGameInstalls)
  const pickGameDirectory = useSolisStore((s) => s.pickGameDirectory)
  const fetchGachaByUrl = useSolisStore((s) => s.fetchGachaByUrl)
  const importProgress = useSolisStore((s) => s.importProgress)
  const clipboardWatching = useSolisStore((s) => s.clipboardWatching)
  const toggleClipboardWatch = useSolisStore((s) => s.toggleClipboardWatch)
  const openImportFileDialog = useSolisStore((s) => s.openImportFileDialog)
  const importGachaFromText = useSolisStore((s) => s.importGachaFromText)
  const snapshots = useSolisStore((s) => s.snapshots)
  const createManualSnapshot = useSolisStore((s) => s.createManualSnapshot)
  const restoreSnapshot = useSolisStore((s) => s.restoreSnapshot)

  const [manualUrl, setManualUrl] = useState('')
  const [dragging, setDragging] = useState(false)

  const handleDropFile = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const text = await file.text()
    await importGachaFromText(text, file.name)
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card max-h-[88vh] w-full max-w-4xl overflow-y-auto border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <div className="font-mono-num text-[10px] tracking-[0.18em] text-[var(--solis-accent)]">
                  IMPORT HUB // MULTI-CHANNEL LOCAL INGESTION
                </div>
                <h2 className="text-lg font-bold">全方式无感导入 · 纯本地存储与 12 份防误删快照</h2>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 实时拉取进度横幅 */}
            {importProgress && (
              <div className="mb-4 rounded border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>{importProgress.message}</span>
                  <span className="font-mono-num text-[var(--solis-accent)]">
                    {importProgress.fetchedCount} 条
                  </span>
                </div>
              </div>
            )}

            {/* 4 种核心导入通道 */}
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {/* 01 // LOG */}
              <div className="rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[10px] font-bold tracking-widest text-[var(--solis-accent)]">
                    01 // LOG · 本地游戏只读器
                  </span>
                  <FolderSearch className="h-4 w-4 text-[var(--solis-accent)]" />
                </div>
                <h3 className="mt-1 text-sm font-bold">一键读取本机游戏日志 (国服 / 国际服)</h3>
                <p className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                  只读探测本机《鸣潮》目录及 Client.log，自动提取最新唤取链接，绝不修改游戏文件。
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => void discoverGameInstalls()}
                    className="solis-btn bg-[var(--solis-accent)] px-3 py-1.5 text-xs font-bold text-black"
                  >
                    自动扫描本机目录
                  </button>
                  <button
                    onClick={() => void pickGameDirectory()}
                    className="rounded border border-[var(--solis-border-subtle)] px-3 py-1.5 text-xs text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                  >
                    手动定位目录
                  </button>
                </div>

                {gameInstalls.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {gameInstalls.map((inst) => (
                      <div
                        key={inst.logPath}
                        className="flex items-center justify-between rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-2 text-[11px]"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="truncate font-mono-num font-semibold">
                            [{inst.region === 'global' ? '国际服' : '国服'}] {inst.installPath}
                          </div>
                          <div className="text-[10px] text-[var(--solis-text-dim)]">
                            {inst.detectedGachaUrl ? '已提取有效唤取链接' : '已定位日志（请先在游戏中打开唤取记录）'}
                          </div>
                        </div>
                        {inst.detectedGachaUrl && (
                          <button
                            onClick={() => void fetchGachaByUrl(inst.detectedGachaUrl!)}
                            className="shrink-0 rounded bg-[var(--solis-secondary)] px-2.5 py-1 font-bold text-black"
                          >
                            一键拉取
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 02 // URL / CLOUD */}
              <div className="rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[10px] font-bold tracking-widest text-[var(--solis-secondary)]">
                    02 // URL & CLOUD · 唤取链接直连
                  </span>
                  <Link2 className="h-4 w-4 text-[var(--solis-secondary)]" />
                </div>
                <h3 className="mt-1 text-sm font-bold">粘贴唤取链接 / 云·鸣潮提取链接</h3>
                <p className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                  直接粘贴国服或国际服唤取记录链接，自动分页拉取全 7 卡池并与本地历史无损去重合并。
                </p>

                <div className="mt-3 flex gap-2">
                  <input
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    placeholder="https://aki-gm-resources.aki-game.com/aki/gacha/..."
                    className="font-mono-num flex-1 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--solis-secondary)]"
                  />
                  <button
                    onClick={() => {
                      if (manualUrl.trim()) void fetchGachaByUrl(manualUrl.trim())
                    }}
                    className="solis-btn bg-[var(--solis-secondary)] px-3 py-1.5 text-xs font-bold text-black"
                  >
                    拉取
                  </button>
                </div>
              </div>

              {/* 03 // CLIPBOARD */}
              <div className="rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[10px] font-bold tracking-widest text-purple-400">
                    03 // CLIPBOARD · 实时监听
                  </span>
                  <ClipboardCheck className="h-4 w-4 text-purple-400" />
                </div>
                <h3 className="mt-1 text-sm font-bold">剪贴板唤取链接实时监听</h3>
                <p className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                  开启后复制任意鸣潮唤取链接即自动识别 UID 与区服，顶部弹出快捷同步条。
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-[var(--solis-text-muted)]">
                    当前状态：{clipboardWatching ? '监听运行中' : '已关闭'}
                  </span>
                  <button
                    onClick={() => void toggleClipboardWatch(!clipboardWatching)}
                    className={`solis-btn px-3.5 py-1.5 text-xs font-bold ${
                      clipboardWatching
                        ? 'bg-purple-400 text-black'
                        : 'border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] text-[var(--solis-text)]'
                    }`}
                  >
                    {clipboardWatching ? '关闭监听' : '开启实时监听'}
                  </button>
                </div>
              </div>

              {/* 04 // UNIVERSAL DRAG & DROP */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDropFile}
                className={`rounded border-2 border-dashed p-4 transition ${
                  dragging
                    ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                    : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[10px] font-bold tracking-widest text-emerald-400">
                    04 // UNIVERSAL · 跨工具互通
                  </span>
                  <Upload className="h-4 w-4 text-emerald-400" />
                </div>
                <h3 className="mt-1 text-sm font-bold">拖放导入 JSON / WWGF / UIGF v4 / CSV</h3>
                <p className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                  将文件拖拽到此区域，或点击下方选择文件，自动识别标准协议并写入对应 UID 档案。
                </p>
                <button
                  onClick={() => void openImportFileDialog()}
                  className="solis-btn mt-3 border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  选择本地文件导入
                </button>
              </div>
            </div>

            {/* 本地隐私架构 + 12 份防误删快照回滚 */}
            <div className="mt-5 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--solis-border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--solis-secondary)]" />
                  <span className="text-xs font-bold">
                    LOCAL-FIRST 原子存储与 12 份防误删快照（UID {activeProfile?.uid}）
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[var(--solis-text-muted)]">
                  <span className="flex items-center gap-1">
                    <HardDrive className="h-3.5 w-3.5" /> ZERO UPLOAD · 突破 5MB 限制
                  </span>
                  <button
                    onClick={() => void createManualSnapshot('用户手动创建的保护快照')}
                    className="rounded border border-[var(--solis-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]"
                  >
                    + 立即备份快照
                  </button>
                </div>
              </div>

              <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
                {snapshots.length === 0 ? (
                  <div className="py-3 text-center text-xs text-[var(--solis-text-dim)]">
                    暂无历史快照。执行任意高危操作（导入/删除/同步）前系统都会自动保留最多 12 份快照。
                  </div>
                ) : (
                  snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <History className="h-3.5 w-3.5 text-[var(--solis-text-dim)]" />
                        <div>
                          <div className="font-semibold">{snap.reason}</div>
                          <div className="font-mono-num text-[10px] text-[var(--solis-text-muted)]">
                            {new Date(snap.createdAt).toLocaleString()} · {snap.recordCount} 抽 ·{' '}
                            {snap.echoCount} 声骸 · {(snap.sizeBytes / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => void restoreSnapshot(snap.id)}
                        className="flex items-center gap-1 rounded border border-[var(--solis-border)] px-2.5 py-1 text-[11px] text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]"
                      >
                        <RotateCcw className="h-3 w-3" /> 一键回滚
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
