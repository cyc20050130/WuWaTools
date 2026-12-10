import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ExternalLink, Image, Palette, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { THEME_PRESETS } from '@shared/data/wuwaCatalog'
import type { MotionQuality } from '@shared/types/domain'
import type { GitHubReleaseInfo } from '../../../../main/connectors/updateConnector'

const ACCENT_SWATCHES = ['#eab308', '#22d3ee', '#34d399', '#a78bfa', '#f43f5e', '#3b82f6', '#fb923c']

export function AppearanceDrawer() {
  const open = useSolisStore((s) => s.appearanceDrawerOpen)
  const setOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const appearance = useSolisStore((s) => s.appearance)
  const updateAppearance = useSolisStore((s) => s.updateAppearance)
  const pickWallpaper = useSolisStore((s) => s.pickWallpaper)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<GitHubReleaseInfo | null>(null)

  const handleCheckUpdate = async () => {
    if (!window.solisApi) {
      pushToast('info', 'GitHub 检查更新仅在桌面端可用')
      return
    }
    setCheckingUpdate(true)
    const info = await window.solisApi.checkForUpdates()
    setUpdateInfo(info)
    setCheckingUpdate(false)
    if (info.error) {
      pushToast('warning', info.error)
    } else if (info.hasUpdate) {
      pushToast('success', `发现新版本 v${info.latestVersion}！`)
    } else {
      pushToast('info', `当前 v${info.currentVersion} 已是最新版本`)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--solis-border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[var(--solis-accent)]" />
                <div>
                  <div className="font-mono-num text-[10px] tracking-[0.16em] text-[var(--solis-accent)]">
                    APPEARANCE // SOLIS SKINS
                  </div>
                  <h2 className="text-base font-bold">七套精选皮肤与个性定制</h2>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 text-xs">
              {/* 7 套精选皮肤 */}
              <div>
                <div className="mb-2 font-semibold">主题皮肤（6 套深色终端 + 晨曦浅色）</div>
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
                        className={`flex items-center gap-2.5 rounded border p-2.5 text-left transition ${
                          active
                            ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]'
                            : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 hover:border-[var(--solis-border)]'
                        }`}
                      >
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-white/15"
                          style={{ backgroundColor: theme.previewBg }}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full"
                            style={{ backgroundColor: theme.previewAccent }}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-bold">{theme.name}</div>
                          <div className="font-mono-num text-[9px] text-[var(--solis-text-dim)]">
                            {theme.englishName}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>

                <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/40 px-3 py-2">
                  <span>跟随 Windows 系统明暗自动切换浅色/深色</span>
                  <input
                    type="checkbox"
                    checked={appearance.syncSystemTheme}
                    onChange={(e) => void updateAppearance({ syncSystemTheme: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* 终端切角 vs 经典圆角 */}
              <div>
                <div className="mb-2 font-semibold">容器几何风格</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => void updateAppearance({ cornerStyle: 'chamfer' })}
                    className={`rounded border py-2 font-semibold ${
                      appearance.cornerStyle === 'chamfer'
                        ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]'
                        : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                    }`}
                  >
                    终端切角 (SOLIS)
                  </button>
                  <button
                    onClick={() => void updateAppearance({ cornerStyle: 'rounded' })}
                    className={`rounded border py-2 font-semibold ${
                      appearance.cornerStyle === 'rounded'
                        ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]'
                        : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                    }`}
                  >
                    经典圆角 (CLASSIC)
                  </button>
                </div>
              </div>

              {/* 动效与性能档位 */}
              <div>
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--solis-accent)]" />
                  <span>动效与 GPU 性能档位</span>
                </div>
                <p className="mb-2 text-[11px] text-[var(--solis-text-muted)]">
                  采用分层 Canvas + GPU 合成层架构，可随时按设备性能调节动效丰度。
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'ultra', label: '极致动效', sub: '全频谱+弹性' },
                      { id: 'balanced', label: '平衡模式', sub: '高帧低耗' },
                      { id: 'reduced', label: '精简护眼', sub: '静帧零模糊' }
                    ] as { id: MotionQuality; label: string; sub: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => void updateAppearance({ motionQuality: m.id })}
                      className={`rounded border p-2 text-center ${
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

                <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/40 px-3 py-2">
                  <span>启用 WebGL GLSL 频率共振着色器（鼠标交互声波）</span>
                  <input
                    type="checkbox"
                    checked={appearance.useWebGLShader ?? true}
                    onChange={(e) => void updateAppearance({ useWebGLShader: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* 自定义强调光色 */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold">自定义强调光色</span>
                  {appearance.customAccent && (
                    <button
                      onClick={() => void updateAppearance({ customAccent: null })}
                      className="flex items-center gap-1 text-[11px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                    >
                      <RotateCcw className="h-3 w-3" /> 恢复主题色
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => void updateAppearance({ customAccent: hex })}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        appearance.customAccent === hex ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={appearance.customAccent ?? '#eab308'}
                    onChange={(e) => void updateAppearance({ customAccent: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-[var(--solis-border-subtle)] bg-transparent"
                  />
                </div>
              </div>

              {/* 自定义壁纸 + 毛玻璃 */}
              <div className="space-y-2.5 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Image className="h-3.5 w-3.5" /> 自定义壁纸与毛玻璃层
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => void pickWallpaper()}
                      className="rounded bg-[var(--solis-accent)] px-2.5 py-1 text-[11px] font-bold text-black"
                    >
                      选择图片
                    </button>
                    {appearance.wallpaperDataUrl && (
                      <button
                        onClick={() => void updateAppearance({ wallpaperDataUrl: null })}
                        className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]">
                    <span>毛玻璃模糊度</span>
                    <span className="font-mono-num">{appearance.glassBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={appearance.glassBlur}
                    onChange={(e) => void updateAppearance({ glassBlur: Number(e.target.value) })}
                    className="w-full accent-[var(--solis-accent)]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between pt-1">
                  <span>全局默认隐藏 / 打码 UID 特征码</span>
                  <input
                    type="checkbox"
                    checked={appearance.maskUidByDefault}
                    onChange={(e) => void updateAppearance({ maskUidByDefault: e.target.checked })}
                    className="accent-[var(--solis-accent)]"
                  />
                </label>
              </div>

              {/* GitHub Releases 自动检查更新 */}
              <div className="space-y-2.5 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">GitHub 自动更新</div>
                    <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                      当前版本 v0.6.0-beta
                    </div>
                  </div>
                  <button
                    disabled={checkingUpdate}
                    onClick={() => void handleCheckUpdate()}
                    className="flex items-center gap-1 rounded border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
                    {checkingUpdate ? '检查中...' : '检查更新'}
                  </button>
                </div>

                {updateInfo && (
                  <div className="rounded bg-black/25 p-2.5 text-[11px]">
                    {updateInfo.error ? (
                      <div className="text-orange-300">{updateInfo.error}</div>
                    ) : updateInfo.hasUpdate ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-300">
                          发现新版本 v{updateInfo.latestVersion}
                        </span>
                        {updateInfo.downloadUrl && (
                          <button
                            onClick={() => void window.solisApi?.openExternalUrl(updateInfo.downloadUrl!)}
                            className="flex items-center gap-1 rounded bg-[var(--solis-accent)] px-2.5 py-1 font-bold text-black"
                          >
                            <ExternalLink className="h-3 w-3" /> 下载新版
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-[var(--solis-text-muted)]">
                        {updateInfo.notes || `已是最新版本 (v${updateInfo.currentVersion})`}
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
