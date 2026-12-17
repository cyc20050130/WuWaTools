import { useState } from 'react'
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
  Upload
} from 'lucide-react'
import { ModalShell } from './ModalShell'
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

  const isFetching = importProgress?.stage === 'fetching' || importProgress?.stage === 'merging'
  const readyCount = gameInstalls.filter((i) => i.detectedGachaUrl).length

  const handleOneClickScan = async () => {
    setScanning(true)
    setScanHint(null)
    try {
      await discoverGameInstalls()
      const installs = useSolisStore.getState().gameInstalls
      const ready = installs.find((i) => i.detectedGachaUrl)
      if (ready?.detectedGachaUrl) await fetchGachaByUrl(ready.detectedGachaUrl)
      else if (installs.length > 0) setScanHint('已定位游戏日志，但未检测到链接。请先在游戏内打开「唤取 → 唤取记录」翻页后再试。')
      else setScanHint('未自动发现游戏目录，请点击「手动选择」定位鸣潮文件夹或 Client.log。')
    } finally {
      setScanning(false)
    }
  }

  const handlePaste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) return pushToast('info', '剪贴板为空，请先复制鸣潮唤取链接')
      setManualUrl(text)
    } catch {
      pushToast('warning', '无法读取剪贴板，请直接按 Ctrl+V 粘贴链接')
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={() => setOpen(false)}
      maxWidth="max-w-3xl"
      hud
      seal="导入"
      icon={<FolderSearch className="h-4 w-4" />}
      title="唤取记录导入与快照中心"
      subtitle={
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="ww-chip inline-flex items-center gap-1 border-emerald-500/35 text-[var(--solis-secondary)]">
            <ShieldCheck className="h-3 w-3" /> 本地只读{readyCount > 0 ? ` · 已就绪 (${readyCount})` : ''}
          </span>
          <span
            className={`ww-chip inline-flex items-center gap-1 ${
              clipboardWatching ? 'border-purple-500/45 text-[var(--ww-element)]' : 'text-[var(--ww-paper-dim)]'
            }`}
          >
            <ClipboardCheck className="h-3 w-3" /> 剪贴板监听：{clipboardWatching ? '运行中' : '关闭'}
          </span>
          <span className="ww-chip ww-num inline-flex items-center gap-1 text-[var(--ww-paper-dim)]">
            <History className="h-3 w-3" /> 快照 {snapshots.length}/12
          </span>
        </div>
      }
      bodyClassName="min-h-0 flex-1 space-y-4 overflow-y-auto p-6"
    >
      {detectedClipboardUrl && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-purple-500/40 bg-purple-500/12 px-4 py-2.5 text-xs">
          <span className="flex items-center gap-2 font-medium text-[var(--ww-paper)]">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-[var(--ww-element)]" />
            已捕获剪贴板唤取链接 · UID {detectedClipboardUrl.uid} ({detectedClipboardUrl.region === 'global' ? '国际服' : '国服'})
          </span>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => {
              void fetchGachaByUrl(detectedClipboardUrl.rawUrl)
              clearDetectedClipboardUrl()
            }}
            className="ww-btn ww-btn--primary shrink-0 px-3 py-1 text-xs font-bold disabled:opacity-50"
          >
            立即同步
          </button>
        </div>
      )}

      {importProgress && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-xs font-semibold ${
            importProgress.stage === 'error'
              ? 'border-[rgba(200,70,58,0.5)] bg-[var(--ww-cinnabar-soft)] text-[var(--ww-seal-text)]'
              : importProgress.stage === 'done'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-[var(--solis-secondary)]'
                : 'border-[rgba(var(--ww-element-rgb),0.4)] bg-[rgba(var(--ww-element-rgb),0.1)] text-[var(--ww-paper)]'
          }`}
        >
          <span className="flex items-center gap-2">
            {importProgress.stage === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : importProgress.stage === 'done' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--ww-element)]" />
            )}
            {importProgress.message}
          </span>
          {importProgress.fetchedCount > 0 && (
            <span className="ww-num shrink-0 text-[var(--ww-element)]">{importProgress.fetchedCount} 条</span>
          )}
        </div>
      )}

      <div className="ww-panel ww-panel--flat p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--ww-paper)]">
              <FolderSearch className="h-4 w-4 text-[var(--ww-element)]" />
              本机 Client.log 一键导入（国服 / B 服 / WeGame / 国际服）
            </div>
            <p className="mt-1 text-xs text-[var(--ww-paper-dim)]">
              请先在游戏中打开「唤取记录」页面，再点击下方按钮自动提取并去重合并。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scanning || isFetching}
              onClick={() => void handleOneClickScan()}
              className="ww-btn ww-btn--primary flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50"
            >
              {scanning || isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}
              {scanning ? '正在扫描...' : isFetching ? '正在同步...' : '一键扫描并同步'}
            </button>
            <button
              type="button"
              disabled={scanning || isFetching}
              onClick={() => void pickGameDirectory()}
              className="ww-btn ww-btn--ghost px-3 py-2 text-xs disabled:opacity-50"
            >
              手动选择
            </button>
          </div>
        </div>
        {scanHint && (
          <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-xs text-[var(--ww-paper)]">
            {scanHint}
          </div>
        )}
        {gameInstalls.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {gameInstalls.map((inst) => (
              <div
                key={inst.logPath}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/75 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="ww-num truncate font-semibold text-[var(--ww-paper)]">
                    [{inst.region === 'global' ? '国际服' : '国服'}] {inst.installPath}
                  </div>
                  <div className="text-[11px] text-[var(--ww-paper-dim)]">
                    {inst.detectedGachaUrl ? '已提取有效唤取链接' : '已定位日志 · 请在游戏内打开唤取记录后重新扫描'}
                  </div>
                </div>
                {inst.detectedGachaUrl && (
                  <button
                    type="button"
                    disabled={isFetching}
                    onClick={() => void fetchGachaByUrl(inst.detectedGachaUrl!)}
                    className="ww-btn ww-btn--primary shrink-0 px-3 py-1 text-xs font-bold disabled:opacity-50"
                  >
                    同步
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ww-panel ww-panel--flat flex flex-wrap items-center justify-between gap-3 border-[rgba(200,70,58,0.3)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(200,70,58,0.4)] bg-[var(--ww-cinnabar-soft)]">
            <KeyRound className="h-4 w-4 text-[var(--ww-seal-text)]" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--ww-paper)]">
              <span>库街区账号登录 / 同步角色声骸面板</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  kuroStatus?.hasToken ? 'bg-emerald-500/15 text-[var(--solis-secondary)]' : 'bg-[var(--ww-chip-bg)] text-[var(--ww-paper-dim)]'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${kuroStatus?.hasToken ? 'bg-emerald-500' : 'bg-[var(--ww-cinnabar)]'}`} />
                {kuroStatus?.hasToken ? '已绑定' : '未绑定'}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ww-paper-dim)]">
              App 验证码或网页登录加密托管 Token，实时同步结晶波片、深塔与全角色声骸。
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setGameLinkModalOpen(true)
          }}
          className="ww-btn ww-btn--seal flex shrink-0 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold"
        >
          {kuroStatus?.hasToken ? '管理与同步' : '去登录库街区'} <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div className="ww-panel ww-panel--flat p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ww-paper)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
              唤取链接直连 / 云·鸣潮
            </span>
            <button
              type="button"
              onClick={() => void toggleClipboardWatch(!clipboardWatching)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                clipboardWatching
                  ? 'bg-purple-500/15 text-[var(--ww-element)] ring-1 ring-purple-500/40'
                  : 'bg-[var(--ww-btn-bg)] text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]'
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
                if (e.key === 'Enter' && manualUrl.trim() && !isFetching) void fetchGachaByUrl(manualUrl.trim())
              }}
              placeholder="粘贴 aki-gm-resources 唤取链接..."
              className="ww-num min-w-0 flex-1 rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
            />
            <button
              type="button"
              title="从剪贴板粘贴"
              onClick={() => void handlePaste()}
              className="ww-btn ww-btn--ghost px-2"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!manualUrl.trim() || isFetching}
              onClick={() => void fetchGachaByUrl(manualUrl.trim())}
              className="ww-btn ww-btn--primary px-3 py-1.5 text-xs font-bold disabled:opacity-45"
            >
              拉取
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={async (e) => {
            e.preventDefault()
            setDragging(false)
            const f = e.dataTransfer.files?.[0]
            if (!f) return
            try {
              await importGachaFromText(await f.text(), f.name)
            } catch (err) {
              pushToast('error', `文件读取失败：${err instanceof Error ? err.message : String(err)}`)
            }
          }}
          className={`flex items-center justify-between gap-3 rounded-xl border-2 border-dashed p-4 transition ${
            dragging
              ? 'border-[var(--ww-element)] bg-[rgba(var(--ww-element-rgb),0.12)]'
              : 'border-[var(--ww-panel-border)] bg-[var(--ww-panel-flat-bg)]'
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ww-paper)]">
              <Upload className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
              文件导入（拖放或选择）
            </div>
            <div className="mt-1 text-[11px] text-[var(--ww-paper-dim)]">支持 WWGF · UIGF v4 · JSON · CSV</div>
          </div>
          <button
            type="button"
            onClick={() => void openImportFileDialog()}
            className="ww-btn ww-btn--ghost shrink-0 border-emerald-500/45 px-3 py-1.5 text-xs font-semibold text-[var(--solis-secondary)] hover:bg-emerald-500/15"
          >
            选择文件
          </button>
        </div>
      </div>

      <div className="ww-brush-divider" />

      <div className="ww-panel ww-panel--flat p-4">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <span className="flex items-center gap-2 text-xs font-bold text-[var(--ww-paper)]">
            <History className="h-3.5 w-3.5 text-[var(--ww-element)]" />
            本地保护快照{activeProfile ? ` · UID ${activeProfile.uid}` : ''}
          </span>
          <button
            type="button"
            disabled={!activeProfile}
            onClick={() => void createManualSnapshot('手动备份快照')}
            className="ww-btn ww-btn--ghost border-[rgba(var(--ww-element-rgb),0.4)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ww-element)] disabled:opacity-40"
          >
            + 立即备份
          </button>
        </div>
        <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
          {snapshots.length === 0 ? (
            <div className="py-3 text-center text-xs text-[var(--ww-paper-faint)]">
              暂无历史快照，每次导入或同步前会自动创建保护快照。
            </div>
          ) : (
            snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-semibold text-[var(--ww-paper)]">{snap.reason}</div>
                  <div className="ww-num text-[10px] text-[var(--ww-paper-dim)]">
                    {new Date(snap.createdAt).toLocaleString()} · {snap.recordCount} 抽 · {snap.echoCount} 声骸
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void restoreSnapshot(snap.id)}
                  className="ww-btn ww-btn--ghost flex shrink-0 items-center gap-1 border-[rgba(var(--ww-element-rgb),0.35)] px-2.5 py-1 text-[11px] text-[var(--ww-element)]"
                >
                  <RotateCcw className="h-3 w-3" /> 回滚
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  )
}
