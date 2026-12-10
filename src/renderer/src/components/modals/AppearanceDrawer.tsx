import { motion, AnimatePresence } from 'motion/react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Image,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { THEME_PRESETS } from '@shared/data/wuwaCatalog'
import type { MotionQuality } from '@shared/types/domain'

const ACCENT_SWATCHES = ['#e8c77b', '#38bdf8', '#34d399', '#c084fc', '#fb7185', '#60a5fa', '#fb923c']

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function AppearanceDrawer() {
  const open = useSolisStore((s) => s.appearanceDrawerOpen)
  const setOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const appearance = useSolisStore((s) => s.appearance)
  const updateAppearance = useSolisStore((s) => s.updateAppearance)
  const pickWallpaper = useSolisStore((s) => s.pickWallpaper)
  const updateInfo = useSolisStore((s) => s.updateInfo)
  const updateProgress = useSolisStore((s) => s.updateProgress)
  const checkingUpdate = useSolisStore((s) => s.checkingUpdate)
  const checkForUpdates = useSolisStore((s) => s.checkForUpdates)
  const downloadAndInstallUpdate = useSolisStore((s) => s.downloadAndInstallUpdate)

  const isDownloadingUpdate =
    updateProgress?.status === 'downloading' || updateProgress?.status === 'launching'

  const glassOpacityPct = Math.round((appearance.glassOpacity ?? 0.44) * 100)

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-5 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--solis-border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <Palette className="h-4 w-4 text-[var(--solis-accent)]" />
                <div>
                  <h2 className="text-base font-bold tracking-wide">外观与更新设置</h2>
                  <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                    主题皮肤 · 磨砂玻璃 · 版本检查
                  </div>
                </div>
              </div>
              <button
                aria-label="关闭"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10 hover:text-[var(--solis-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 text-xs">
              {/* 7 套精选皮肤 */}
              <div>
                <div className="mb-2 font-semibold">主题皮肤</div>
                <div className="grid grid-cols-2 gap-2">
                  {THEME_PRESETS.map((theme) => {
                    const active = appearance.themeId === theme.id
                    return (
                      <button
                        key={theme.id}
                        onClick={() =>
                          void updateAppearance({
                            themeId: theme.id,
                            syncSystemTheme: false
                          })
                        }
                        className={`relative flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                          active
                            ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                            : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 hover:border-[var(--solis-border)]'
                        }`}
                      >
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15"
                          style={{ backgroundColor: theme.previewBg }}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full"
                            style={{ backgroundColor: theme.previewAccent }}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold">{theme.name}</div>
                          <div className="font-mono-num text-[9px] text-[var(--solis-text-dim)]">
                            {theme.englishName}
                          </div>
                        </div>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--solis-accent)]" />
                        )}
                      </button>
                    )
                  })}
                </div>

                <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/45 px-3 py-2">
                  <span>跟随 Windows 系统浅色 / 深色</span>
                  <input
                    type="checkbox"
                    checked={appearance.syncSystemTheme}
                    onChange={(e) => void updateAppearance({ syncSystemTheme: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* 容器几何风格 */}
              <div>
                <div className="mb-2 font-semibold">卡片边角风格</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => void updateAppearance({ cornerStyle: 'rounded' })}
                    className={`rounded-xl border py-2 font-semibold transition ${
                      appearance.cornerStyle === 'rounded'
                        ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]'
                        : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                    }`}
                  >
                    经典圆角
                  </button>
                  <button
                    onClick={() => void updateAppearance({ cornerStyle: 'chamfer' })}
                    className={`rounded-xl border py-2 font-semibold transition ${
                      appearance.cornerStyle === 'chamfer'
                        ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]'
                        : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                    }`}
                  >
                    终端切角
                  </button>
                </div>
              </div>

              {/* 动效与性能档位 */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                  <span>动效与性能档位</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'ultra', label: '极致动效', sub: '全频谱' },
                      { id: 'balanced', label: '平衡模式', sub: '高帧低耗' },
                      { id: 'reduced', label: '精简护眼', sub: '静帧' }
                    ] as { id: MotionQuality; label: string; sub: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => void updateAppearance({ motionQuality: m.id })}
                      className={`rounded-xl border p-2 text-center transition ${
                        appearance.motionQuality === m.id
                          ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                          : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                      }`}
                    >
                      <div className="font-bold">{m.label}</div>
                      <div className="text-[10px] opacity-75">{m.sub}</div>
                    </button>
                  ))}
                </div>

                <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/45 px-3 py-2">
                  <span>WebGL 声波共振背景</span>
                  <input
                    type="checkbox"
                    checked={appearance.useWebGLShader ?? true}
                    onChange={(e) => void updateAppearance({ useWebGLShader: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* 自定义强调色 */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold">强调光色</span>
                  {appearance.customAccent && (
                    <button
                      onClick={() => void updateAppearance({ customAccent: null })}
                      className="flex items-center gap-1 text-[11px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                    >
                      <RotateCcw className="h-3 w-3" /> 恢复默认
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      aria-label={`选择强调色 ${hex}`}
                      onClick={() => void updateAppearance({ customAccent: hex })}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        appearance.customAccent === hex ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="自定义强调色"
                    value={appearance.customAccent ?? '#e8c77b'}
                    onChange={(e) => void updateAppearance({ customAccent: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded-lg border border-[var(--solis-border-subtle)] bg-transparent"
                  />
                </div>
              </div>

              {/* 壁纸与毛玻璃质感控制 */}
              <div className="space-y-3 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Image className="h-3.5 w-3.5 text-[var(--solis-accent)]" /> 壁纸与磨砂玻璃
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => void pickWallpaper()}
                      className="rounded-lg bg-[var(--solis-accent)] px-2.5 py-1 text-[11px] font-bold text-black"
                    >
                      选择壁纸
                    </button>
                    {appearance.wallpaperDataUrl && (
                      <button
                        onClick={() => void updateAppearance({ wallpaperDataUrl: null })}
                        className="rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/10"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </div>

                {appearance.wallpaperDataUrl && (
                  <div className="relative h-20 w-full overflow-hidden rounded-lg border border-[var(--solis-border-subtle)]">
                    <img
                      src={appearance.wallpaperDataUrl}
                      alt="当前壁纸预览"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]">
                    <span>毛玻璃模糊度</span>
                    <span className="font-mono-num tabular-nums">{appearance.glassBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={appearance.glassBlur}
                    onChange={(e) => void updateAppearance({ glassBlur: Number(e.target.value) })}
                    className="w-full accent-[var(--solis-accent)]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]">
                    <span>玻璃表面不透明度</span>
                    <span className="font-mono-num tabular-nums">{glassOpacityPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={90}
                    step={2}
                    value={glassOpacityPct}
                    onChange={(e) =>
                      void updateAppearance({ glassOpacity: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-[var(--solis-accent)]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between border-t border-[var(--solis-border-subtle)] pt-2.5">
                  <span>全局默认打码 UID</span>
                  <input
                    type="checkbox"
                    checked={appearance.maskUidByDefault}
                    onChange={(e) => void updateAppearance({ maskUidByDefault: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* GitHub Releases 应用内自动更新 */}
              <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">客户端更新</div>
                    <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                      当前 v{updateInfo?.currentVersion ?? '0.8.1-beta'}
                    </div>
                  </div>
                  <button
                    disabled={checkingUpdate || isDownloadingUpdate}
                    onClick={() => void checkForUpdates(false)}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
                    {checkingUpdate ? '检查中...' : '检查更新'}
                  </button>
                </div>

                {updateInfo && (
                  <div className="space-y-2.5 rounded-lg border border-[var(--solis-border-subtle)] bg-black/25 p-3 text-[11px]">
                    {updateInfo.error ? (
                      <div className="flex items-start gap-1.5 text-amber-300">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <div className="flex-1">
                          <div>{updateInfo.error}</div>
                          {updateInfo.releaseUrl && (
                            <button
                              onClick={() =>
                                void window.solisApi?.openExternalUrl(updateInfo.releaseUrl!)
                              }
                              className="mt-1.5 inline-flex items-center gap-1 text-[var(--solis-accent)] underline"
                            >
                              前往 GitHub Releases <ExternalLink className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : updateInfo.hasUpdate ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-emerald-300">
                              发现新版本 v{updateInfo.latestVersion}
                            </div>
                            {updateInfo.assetSize ? (
                              <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                                安装包约 {formatMb(updateInfo.assetSize)}
                              </div>
                            ) : null}
                          </div>
                          {updateInfo.releaseUrl && (
                            <button
                              onClick={() =>
                                void window.solisApi?.openExternalUrl(updateInfo.releaseUrl!)
                              }
                              className="inline-flex items-center gap-1 text-[10px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                            >
                              更新日志 <ExternalLink className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        {updateInfo.notes && (
                          <div className="max-h-20 overflow-y-auto whitespace-pre-wrap text-[10px] leading-relaxed text-[var(--solis-text-muted)]">
                            {updateInfo.notes}
                          </div>
                        )}

                        {updateProgress && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between font-mono-num tabular-nums text-[10px]">
                              <span
                                className={
                                  updateProgress.status === 'error'
                                    ? 'text-rose-300'
                                    : 'text-[var(--solis-accent)]'
                                }
                              >
                                {updateProgress.message}
                              </span>
                              {updateProgress.total > 0 && (
                                <span className="text-[var(--solis-text-muted)]">
                                  {formatMb(updateProgress.transferred)} / {formatMb(updateProgress.total)}
                                </span>
                              )}
                            </div>
                            {updateProgress.status !== 'error' && (
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[var(--solis-accent)] transition-all duration-200"
                                  style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {updateInfo.downloadUrl && updateInfo.assetName ? (
                          <button
                            disabled={isDownloadingUpdate}
                            onClick={() => void downloadAndInstallUpdate()}
                            className="solis-btn flex w-full items-center justify-center gap-1.5 bg-[var(--solis-accent)] py-2 text-xs font-bold text-black disabled:opacity-60"
                          >
                            {isDownloadingUpdate ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            {updateProgress?.status === 'launching'
                              ? '正在启动安装程序...'
                              : updateProgress?.status === 'downloading'
                                ? `正在下载更新 (${updateProgress.percent}%)`
                                : '一键下载并安装更新'}
                          </button>
                        ) : (
                          updateInfo.releaseUrl && (
                            <button
                              onClick={() =>
                                void window.solisApi?.openExternalUrl(updateInfo.releaseUrl!)
                              }
                              className="solis-btn flex w-full items-center justify-center gap-1.5 bg-[var(--solis-accent)] py-2 text-xs font-bold text-black"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> 前往 Releases 下载新版
                            </button>
                          )
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {updateInfo.notes || `已是最新版本 (v${updateInfo.currentVersion})`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
