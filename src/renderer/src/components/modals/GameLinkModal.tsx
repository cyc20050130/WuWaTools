import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  Camera,
  CloudDownload,
  ExternalLink,
  FolderSearch,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react'
import {
  AstriteIcon,
  HudCornerBrackets,
  TacetMarkIcon,
  WaveplateIcon
} from '@renderer/components/wuwa/WuWaEmblems'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'

function formatRefreshEta(iso?: string): string {
  if (!iso) return '已回满'
  const diffMs = new Date(iso).getTime() - Date.now()
  if (diffMs <= 0) return '已回满'
  const totalMin = Math.ceil(diffMs / 60000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  const clock = new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `${h}h ${m}m 后回满 (${clock})`
}

export function GameLinkModal() {
  const open = useSolisStore((s) => s.gameLinkModalOpen)
  const setOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const gameInstalls = useSolisStore((s) => s.gameInstalls)
  const gameEnvironment = useSolisStore((s) => s.gameEnvironment)
  const discoverGameInstalls = useSolisStore((s) => s.discoverGameInstalls)
  const pickGameDirectory = useSolisStore((s) => s.pickGameDirectory)
  const readGameEnvironment = useSolisStore((s) => s.readGameEnvironment)
  const openFolder = useSolisStore((s) => s.openFolder)
  const openKuroLoginWindow = useSolisStore((s) => s.openKuroLoginWindow)
  const fetchKuroWidget = useSolisStore((s) => s.fetchKuroWidget)
  const syncKuroResonators = useSolisStore((s) => s.syncKuroResonators)
  const saveKuroToken = useSolisStore((s) => s.saveKuroToken)
  const clearKuroToken = useSolisStore((s) => s.clearKuroToken)
  const importKuroWidgetJson = useSolisStore((s) => s.importKuroWidgetJson)
  const updateAppearance = useSolisStore((s) => s.updateAppearance)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [tab, setTab] = useState<'kuro' | 'local-game' | 'screenshots'>('kuro')
  const [tokenInput, setTokenInput] = useState('')
  const [widgetJsonInput, setWidgetJsonInput] = useState('')
  const [busy, setBusy] = useState(false)

  const waveplatePct = kuroWidget
    ? Math.min(
        100,
        Math.round((kuroWidget.waveplatesCurrent / Math.max(1, kuroWidget.waveplatesMax)) * 100)
      )
    : 0

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card relative flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] shadow-2xl"
          >
            <HudCornerBrackets />

            {/* 顶部标题与标签切换 */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--solis-border-subtle)] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <TacetMarkIcon className="h-6 w-6 text-[var(--solis-accent)]" />
                <div>
                  <div className="font-mono-num text-[10px] tracking-[0.2em] text-[var(--solis-accent)]">
                    PANGU TERMINAL // LOCAL GAME & KUROBBS LINK
                  </div>
                  <h2 className="text-base font-bold">盘古终端 · 本地游戏数据与库街区深度联动中心</h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)] p-1 text-xs">
                  {[
                    { id: 'kuro' as const, label: '库街区 & 波片总览' },
                    { id: 'local-game' as const, label: '本地游戏环境雷达' },
                    { id: 'screenshots' as const, label: '游戏截图画廊' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setTab(t.id)}
                      className={`rounded px-2.5 py-1 font-medium transition ${
                        tab === t.id
                          ? 'bg-[var(--solis-accent)] text-black font-bold'
                          : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* 内容区 */}
            <div className="min-h-0 flex-1 overflow-y-auto p-6 text-xs">
              {/* TAB 1: 库街区 & 结晶波片监控 */}
              {tab === 'kuro' && (
                <div className="space-y-5">
                  {/* 鸣潮终端风格波片与账号状态仪表盘 */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="rounded-lg border border-[var(--solis-border)] bg-[var(--solis-bg)]/70 p-4 md:col-span-6">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]">
                          <WaveplateIcon className="h-4 w-4" /> 结晶波片实时监控
                        </span>
                        <span className="rounded bg-white/10 px-2 py-0.5 font-mono-num text-[10px] text-[var(--solis-text-muted)]">
                          {kuroWidget?.source === 'kuro-live'
                            ? '库街区实时同步'
                            : kuroWidget?.source === 'kuro-json'
                              ? 'JSON 导入'
                              : '未同步'}
                        </span>
                      </div>

                      <div className="mt-3 flex items-baseline justify-between">
                        <div className="font-mono-num text-3xl font-black text-[var(--solis-text)]">
                          {kuroWidget ? kuroWidget.waveplatesCurrent : '--'}
                          <span className="text-base font-normal text-[var(--solis-text-dim)]">
                            {' '}
                            / {kuroWidget?.waveplatesMax ?? 240}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] text-[var(--solis-accent)]">
                          {kuroWidget ? formatRefreshEta(kuroWidget.waveplatesRefreshAt) : '同步后显示回满倒计时'}
                        </span>
                      </div>

                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${waveplatePct}%`,
                            background: 'linear-gradient(90deg, #2dd4bf, #eab308)'
                          }}
                        />
                      </div>

                      <div className="mt-3 flex items-center justify-between font-mono-num text-[11px] text-[var(--solis-text-muted)]">
                        <span>
                          结晶单质：{kuroWidget ? kuroWidget.crystalSolventCurrent : '--'} /{' '}
                          {kuroWidget?.crystalSolventMax ?? 480}
                        </span>
                        <span>
                          {kuroWidget ? `${kuroWidget.roleName} · ${kuroWidget.serverName}` : '等待绑定同步'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 md:col-span-6">
                      {[
                        {
                          label: '联觉等级',
                          en: 'UNION LEVEL',
                          val: kuroWidget ? `Lv.${kuroWidget.unionLevel}` : '--',
                          color: 'var(--solis-accent)'
                        },
                        {
                          label: '数据坞等级',
                          en: 'DATA BANK',
                          val: kuroWidget ? `Lv.${kuroWidget.dataBankLevel}` : '--',
                          color: 'var(--solis-secondary)'
                        },
                        {
                          label: '逆境深塔进度',
                          en: 'TOWER OF ADVERSITY',
                          val: kuroWidget ? `${kuroWidget.towerStars} / ${kuroWidget.towerStarsMax} ★` : '--',
                          color: '#facc15'
                        },
                        {
                          label: '每日活跃度',
                          en: 'DAILY ACTIVITY',
                          val: kuroWidget ? `${kuroWidget.dailyActivity} / ${kuroWidget.dailyActivityMax}` : '--',
                          color: '#4ade80'
                        }
                      ].map((m) => (
                        <div
                          key={m.en}
                          className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-3"
                        >
                          <div className="font-mono-num text-[9px] tracking-widest text-[var(--solis-text-dim)]">
                            {m.en}
                          </div>
                          <div
                            className="font-mono-num mt-1.5 text-xl font-black"
                            style={{ color: m.color }}
                          >
                            {m.val}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                            {m.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 库街区安全鉴权与一键同步台 */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-3 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 p-4">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold text-[var(--solis-accent)]">
                          <KeyRound className="h-4 w-4" /> 库街区安全登录与加密托管
                        </span>
                        <span className="rounded bg-white/10 px-2 py-0.5 text-[10px]">
                          {kuroStatus?.hasToken ? 'DPAPI 已加密保存' : '未绑定'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--solis-text-muted)]">
                        支持直接弹出库街区官方网页窗口，登录后自动提取会话 Token 并由 Windows DPAPI 加密保存于本地；也可手动粘贴 Token。
                      </p>

                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => void openKuroLoginWindow()}
                          className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-3.5 py-1.5 font-bold text-black"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          内嵌网页一键登录提取 Token
                        </button>
                        <button
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true)
                            await fetchKuroWidget()
                            setBusy(false)
                          }}
                          className="flex items-center gap-1.5 rounded border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 font-semibold text-[var(--solis-accent)]"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                          同步波片与总览
                        </button>
                        <button
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true)
                            await syncKuroResonators()
                            setBusy(false)
                          }}
                          className="flex items-center gap-1.5 rounded border border-teal-500/40 bg-teal-500/15 px-3 py-1.5 font-semibold text-teal-300"
                        >
                          <CloudDownload className="h-3.5 w-3.5" />
                          同步角色声骸面板
                        </button>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <input
                          type="password"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          placeholder="或手动粘贴库街区 Token..."
                          className="flex-1 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]"
                        />
                        <button
                          onClick={async () => {
                            if (!tokenInput.trim()) return
                            await saveKuroToken({ token: tokenInput.trim(), uid: activeProfile?.uid })
                            setTokenInput('')
                          }}
                          className="rounded border border-[var(--solis-border)] px-3 py-1.5 font-semibold text-[var(--solis-accent)]"
                        >
                          保存
                        </button>
                        {kuroStatus?.hasToken && (
                          <button
                            onClick={() => void clearKuroToken()}
                            className="rounded border border-rose-500/40 px-2.5 py-1.5 text-rose-300"
                          >
                            清除
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 p-4">
                      <div className="flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]">
                        <AstriteIcon className="h-4 w-4" /> 离线降级 · 导入库街区总览 JSON
                      </div>
                      <p className="text-[11px] text-[var(--solis-text-muted)]">
                        无 Token 或接口风控时，可粘贴库街区 `gamer/widget/game3/getData` 响应 JSON 更新波片、深塔与联觉等级仪表盘。
                      </p>
                      <textarea
                        rows={4}
                        value={widgetJsonInput}
                        onChange={(e) => setWidgetJsonInput(e.target.value)}
                        placeholder='{"roleName":"漂泊者","level":80,"energyData":{"cur":180,"total":240},"towerData":{"cur":30,"total":30}}'
                        className="font-mono-num w-full rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] p-2 text-[11px] outline-none focus:border-[var(--solis-secondary)]"
                      />
                      <button
                        onClick={async () => {
                          if (!widgetJsonInput.trim()) return
                          await importKuroWidgetJson(widgetJsonInput)
                          setWidgetJsonInput('')
                        }}
                        className="rounded bg-[var(--solis-secondary)] px-3.5 py-1.5 font-bold text-black"
                      >
                        解析并更新总览仪表
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: 本地游戏环境只读雷达 */}
              {tab === 'local-game' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-200">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>
                        纯只读合规模式：仅读取游戏目录、`Client.log`、`GameUserSettings.ini` 与 `ScreenShot`，绝不修改任何游戏文件或注入内存。
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => void discoverGameInstalls()}
                        className="rounded bg-emerald-400 px-3 py-1 font-bold text-black"
                      >
                        扫描本机客户端
                      </button>
                      <button
                        onClick={() => void pickGameDirectory()}
                        className="rounded border border-emerald-400/50 px-3 py-1 font-semibold text-emerald-200"
                      >
                        手动选择目录
                      </button>
                    </div>
                  </div>

                  {gameInstalls.length > 0 && (
                    <div className="space-y-2">
                      {gameInstalls.map((inst) => (
                        <div
                          key={inst.logPath}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-3.5 py-2.5"
                        >
                          <div>
                            <div className="font-mono-num font-bold">
                              [{inst.region === 'global' ? '国际服' : '国服'}] {inst.installPath}
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                              日志：{inst.logPath}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => void readGameEnvironment(inst.installPath, inst.region)}
                              className="rounded bg-[var(--solis-accent)] px-3 py-1 font-bold text-black"
                            >
                              深度解析配置与截图
                            </button>
                            <button
                              onClick={() => void openFolder(inst.installPath)}
                              className="rounded border border-[var(--solis-border-subtle)] px-2.5 py-1 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]"
                            >
                              打开目录
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {gameEnvironment ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                        <div className="mb-2.5 flex items-center gap-1.5 font-bold text-[var(--solis-accent)]">
                          <Monitor className="h-4 w-4" /> GameUserSettings.ini 画质与帧率解析
                        </div>
                        {gameEnvironment.graphics ? (
                          <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px]">
                            <div className="rounded bg-white/5 p-2">
                              <div className="text-[10px] text-[var(--solis-text-dim)]">渲染分辨率</div>
                              <div className="mt-0.5 font-bold">
                                {gameEnvironment.graphics.resolutionX ?? '--'} ×{' '}
                                {gameEnvironment.graphics.resolutionY ?? '--'}
                              </div>
                            </div>
                            <div className="rounded bg-white/5 p-2">
                              <div className="text-[10px] text-[var(--solis-text-dim)]">帧率上限</div>
                              <div className="mt-0.5 font-bold text-[var(--solis-secondary)]">
                                {gameEnvironment.graphics.frameRateLimit
                                  ? `${gameEnvironment.graphics.frameRateLimit} FPS`
                                  : '默认'}
                              </div>
                            </div>
                            <div className="rounded bg-white/5 p-2">
                              <div className="text-[10px] text-[var(--solis-text-dim)]">显示模式</div>
                              <div className="mt-0.5 font-bold">
                                {gameEnvironment.graphics.fullscreenMode ?? '未知'}
                              </div>
                            </div>
                            <div className="rounded bg-white/5 p-2">
                              <div className="text-[10px] text-[var(--solis-text-dim)]">垂直同步 / 阴影</div>
                              <div className="mt-0.5 font-bold">
                                {gameEnvironment.graphics.vsync ? '开启' : '关闭'} ·{' '}
                                {gameEnvironment.graphics.shadowQuality ?? '--'}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[var(--solis-text-dim)]">
                            未在该目录检测到 GameUserSettings.ini（请启动一次游戏生成画质配置）。
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                        <div className="mb-2.5 flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]">
                          <HardDrive className="h-4 w-4" /> 客户端日志与数据目录状态
                        </div>
                        <div className="space-y-2 font-mono-num text-[11px]">
                          <div>
                            日志大小：<b>{(gameEnvironment.logSizeBytes / 1024).toFixed(1)} KB</b>
                          </div>
                          <div>
                            唤取链接检测：
                            <b
                              className={
                                gameEnvironment.hasGachaUrl ? 'text-emerald-400' : 'text-orange-400'
                              }
                            >
                              {gameEnvironment.hasGachaUrl ? '已捕获有效链接' : '未捕获（需游戏内翻页）'}
                            </b>
                          </div>
                          <div>
                            游戏截图总数：<b>{gameEnvironment.screenshotCount} 张</b>
                          </div>
                          <div className="flex gap-2 pt-2">
                            <button
                              onClick={() => void openFolder(gameEnvironment.screenshotDir)}
                              className="rounded border border-[var(--solis-border)] px-3 py-1 text-[var(--solis-accent)]"
                            >
                              打开游戏截图文件夹
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--solis-border-subtle)] text-center text-[var(--solis-text-muted)]">
                      <FolderSearch className="mb-2 h-8 w-8 opacity-60" />
                      <div>点击上方「扫描本机客户端」或「手动选择目录」即可只读读取画质配置与截图库</div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: 游戏本地截图画廊（一键设为壁纸） */}
              {tab === 'screenshots' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold">
                      <Camera className="h-4 w-4 text-[var(--solis-accent)]" />
                      <span>
                        本地《鸣潮》游戏截图库（共发现 {gameEnvironment?.screenshotCount ?? 0} 张，展示最新 12 张）
                      </span>
                    </div>
                    <button
                      onClick={() => void pickGameDirectory()}
                      className="rounded border border-[var(--solis-border)] px-3 py-1 text-[11px] text-[var(--solis-accent)]"
                    >
                      定位游戏目录并扫描截图
                    </button>
                  </div>

                  {gameEnvironment && gameEnvironment.recentScreenshots.length > 0 ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {gameEnvironment.recentScreenshots.map((shot) => (
                        <div
                          key={shot.filePath}
                          className="overflow-hidden rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/70"
                        >
                          <div className="relative h-32 w-full bg-black/40">
                            {shot.thumbnailDataUrl ? (
                              <img
                                src={shot.thumbnailDataUrl}
                                alt={shot.fileName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[var(--solis-text-dim)]">
                                <ImageIcon className="h-6 w-6" />
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 p-2.5">
                            <div className="min-w-0">
                              <div className="truncate font-mono-num text-[10px] font-semibold">
                                {shot.fileName}
                              </div>
                              <div className="font-mono-num text-[9px] text-[var(--solis-text-dim)]">
                                {(shot.sizeBytes / 1024).toFixed(0)} KB
                              </div>
                            </div>
                            {shot.thumbnailDataUrl && (
                              <button
                                onClick={() => {
                                  void updateAppearance({ wallpaperDataUrl: shot.thumbnailDataUrl! })
                                  pushToast('success', `已将游戏截图「${shot.fileName}」设为终端壁纸`)
                                }}
                                className="flex shrink-0 items-center gap-1 rounded bg-[var(--solis-accent)] px-2 py-1 text-[10px] font-bold text-black"
                              >
                                <Sparkles className="h-3 w-3" /> 设为壁纸
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-48 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]">
                      <Camera className="mb-2 h-8 w-8 opacity-50" />
                      <div>尚未加载游戏本地截图，请先在「本地游戏环境雷达」中定位你的鸣潮游戏目录。</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
