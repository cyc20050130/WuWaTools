import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Camera,
  CloudDownload,
  ExternalLink,
  FolderSearch,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles
} from 'lucide-react'
import { ModalShell } from './ModalShell'
import { AstriteIcon, TacetMarkIcon, WaveplateIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { useSolisStore } from '@renderer/store/useSolisStore'

function formatRefreshEta(iso?: string): string {
  if (!iso) return '已回满'
  const diff = new Date(iso).getTime() - Date.now()
  if (diff <= 0) return '已回满'
  const m = Math.ceil(diff / 60000)
  return `${Math.floor(m / 60)}h ${m % 60}m 后回满 (${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
}

const TABS = [['kuro', '库街区总览'], ['local-game', '本地环境'], ['screenshots', '游戏截图']] as const

export function GameLinkModal() {
  const open = useSolisStore((s) => s.gameLinkModalOpen)
  const setOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const kuroSyncing = useSolisStore((s) => s.kuroSyncing)
  const kuroLastError = useSolisStore((s) => s.kuroLastError)
  const gameInstalls = useSolisStore((s) => s.gameInstalls)
  const gameEnvironment = useSolisStore((s) => s.gameEnvironment)
  const discoverGameInstalls = useSolisStore((s) => s.discoverGameInstalls)
  const pickGameDirectory = useSolisStore((s) => s.pickGameDirectory)
  const readGameEnvironment = useSolisStore((s) => s.readGameEnvironment)
  const openFolder = useSolisStore((s) => s.openFolder)
  const openKuroLoginWindow = useSolisStore((s) => s.openKuroLoginWindow)
  const sendKuroSmsCode = useSolisStore((s) => s.sendKuroSmsCode)
  const loginKuroSmsCode = useSolisStore((s) => s.loginKuroSmsCode)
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
  const [busy, setBusy] = useState<string | null>(null)
  const [smsMobile, setSmsMobile] = useState('')
  const [smsCode, setSmsCode] = useState('')
  const [smsDevCode, setSmsDevCode] = useState<string | undefined>(undefined)
  const [smsCountdown, setSmsCountdown] = useState(0)

  useEffect(() => {
    if (smsCountdown <= 0) return
    const timer = setTimeout(() => setSmsCountdown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [smsCountdown])

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try { await fn() } finally { setBusy(null) }
  }
  const submitToken = async () => {
    if (!tokenInput.trim()) return
    await saveKuroToken({ token: tokenInput.trim(), uid: activeProfile?.uid })
    setTokenInput('')
  }
  const handleSendSms = async () => {
    if (smsMobile.trim().length < 11 || smsCountdown > 0 || busy !== null) return
    await runBusy('sms-send', async () => {
      const res = await sendKuroSmsCode(smsMobile.trim(), smsDevCode)
      if (res?.devCode) setSmsDevCode(res.devCode)
      if (res?.success) setSmsCountdown(60)
    })
  }
  const handleLoginSms = async () => {
    if (smsMobile.trim().length < 11 || smsCode.trim().length < 4 || busy !== null) return
    await runBusy('sms-login', async () => {
      const ok = await loginKuroSmsCode(smsMobile.trim(), smsCode.trim(), smsDevCode)
      if (ok) setSmsCode('')
    })
  }

  const waveplatePct = kuroWidget ? Math.min(100, Math.round((kuroWidget.waveplatesCurrent / Math.max(1, kuroWidget.waveplatesMax)) * 100)) : 0
  const kpiCards = [
    { label: '联觉等级', val: kuroWidget ? `Lv.${kuroWidget.unionLevel}` : '--', color: 'var(--solis-accent)' },
    { label: '数据坞', val: kuroWidget ? `Lv.${kuroWidget.dataBankLevel}` : '--', color: 'var(--solis-secondary)' },
    { label: '逆境深塔', val: kuroWidget ? `${kuroWidget.towerStars} / ${kuroWidget.towerStarsMax} ★` : '--', color: '#facc15' },
    { label: '每日活跃', val: kuroWidget ? `${kuroWidget.dailyActivity} / ${kuroWidget.dailyActivityMax}` : '--', color: '#4ade80' }
  ]

  return (
    <ModalShell
      open={open}
      onClose={() => setOpen(false)}
      hud
      title="盘古联动中心"
      icon={<TacetMarkIcon className="h-5 w-5 text-[var(--solis-accent)]" />}
      subtitle={
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className={`rounded-full px-2 py-0.5 ${kuroStatus?.hasToken ? (kuroStatus.tokenMode === 'app' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300') : 'bg-white/5 text-[var(--solis-text-muted)]'}`}>
            {!kuroStatus?.hasToken
              ? '库街区：未绑定'
              : kuroStatus.tokenMode === 'app'
                ? 'App 完整声骸模式'
                : '网页模式 · 换手机号登录解锁声骸'}
          </span>
          <span className={`rounded-full px-2 py-0.5 ${gameInstalls.length > 0 ? 'bg-sky-500/15 text-sky-300' : 'bg-white/5 text-[var(--solis-text-muted)]'}`}>
            客户端：{gameInstalls.length > 0 ? `已发现 ${gameInstalls.length}` : '未扫描'}
          </span>
        </div>
      }
      headerRight={
        <div className="flex rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/80 p-1 text-xs">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`rounded-md px-3 py-1 font-medium transition ${tab === id ? 'bg-[var(--solis-accent)] font-bold text-black' : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'}`}>{label}</button>
          ))}
        </div>
      }
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-6 text-xs"
    >
      {tab === 'kuro' && (
        <div className="space-y-5">
          {kuroSyncing && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-4 py-2.5 font-semibold text-[var(--solis-accent)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> 正在与库街区同步角色、波片与声骸数据，请稍候...
            </div>
          )}
          {!kuroSyncing && kuroLastError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" /> {kuroLastError}
            </div>
          )}

          {!kuroStatus?.hasToken && (
            <div className="rounded-xl border border-[var(--solis-border)] bg-[var(--solis-accent-soft)]/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold"><KeyRound className="h-4 w-4 text-[var(--solis-accent)]" />库街区账号登录 / 绑定</span>
                <span className="rounded-full border border-[var(--solis-border)] bg-[var(--solis-bg)]/70 px-2.5 py-0.5 text-[10px] text-[var(--solis-accent)]">Windows DPAPI 本地加密 · 永不上传</span>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 text-[11px] text-[var(--solis-text-muted)] sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-3 py-2">
                  <span className="font-bold text-[var(--solis-accent)]">① 网页一键登录（推荐）</span>
                  <div className="mt-0.5">在安全窗口登录库街区，自动提取并加密保存 Token。</div>
                </div>
                <div className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-3 py-2">
                  <span className="font-bold text-[var(--solis-secondary)]">② 手动粘贴 Token</span>
                  <div className="mt-0.5">已有库街区 Token 可直接在下方输入框粘贴保存。</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button disabled={busy !== null} onClick={() => void runBusy('login', openKuroLoginWindow)} className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-2 font-bold text-black disabled:opacity-50">
                  <ExternalLink className="h-3.5 w-3.5" /> 网页一键登录（推荐）
                </button>
                <div className="flex min-w-[220px] flex-1 gap-1.5">
                  <input type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitToken() }} placeholder="或手动粘贴库街区 Token..." className="min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]" />
                  <button disabled={!tokenInput.trim()} onClick={() => void submitToken()} className="rounded-lg border border-[var(--solis-border)] bg-[var(--solis-bg)]/70 px-3 py-1.5 font-semibold text-[var(--solis-accent)] disabled:opacity-40">保存</button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="rounded-xl border border-[var(--solis-border)] bg-[var(--solis-bg)]/70 p-4 md:col-span-6">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]"><WaveplateIcon className="h-4 w-4" />结晶波片</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono-num text-[10px] text-[var(--solis-text-muted)]">
                  {kuroWidget?.source === 'kuro-live' ? '实时同步' : kuroWidget?.source === 'kuro-json' ? 'JSON 导入' : '未同步'}
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <div className="font-mono-num text-3xl font-black">
                  {kuroWidget ? kuroWidget.waveplatesCurrent : '--'}
                  <span className="text-base font-normal text-[var(--solis-text-dim)]"> / {kuroWidget?.waveplatesMax ?? 240}</span>
                </div>
                <span className="font-mono-num text-[11px] text-[var(--solis-accent)]">{kuroWidget ? formatRefreshEta(kuroWidget.waveplatesRefreshAt) : '同步后显示回满时间'}</span>
              </div>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${waveplatePct}%`, background: 'linear-gradient(90deg, #5eead4, #e8c77b)' }} />
              </div>
              <div className="mt-3 flex items-center justify-between font-mono-num text-[11px] text-[var(--solis-text-muted)]">
                <span>结晶单质：{kuroWidget ? kuroWidget.crystalSolventCurrent : '--'} / {kuroWidget?.crystalSolventMax ?? 480}</span>
                <span>{kuroWidget ? `${kuroWidget.roleName} · ${kuroWidget.serverName}` : '等待同步'}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:col-span-6">
              {kpiCards.map((m) => (
                <div key={m.label} className="rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--solis-text-muted)]">{m.label}</div>
                  <div className="font-mono-num mt-1.5 text-xl font-black" style={{ color: m.color }}>{m.val}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-bold text-[var(--solis-accent)]"><Smartphone className="h-4 w-4" />手机号验证码登录（完整声骸面板）</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${kuroStatus?.tokenMode === 'app' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                  {kuroStatus?.tokenMode === 'app' ? 'App 完整声骸模式' : '网页模式 · 换手机号登录解锁声骸'}
                </span>
              </div>

              <div className="space-y-2 rounded-lg border border-[var(--solis-border)]/50 bg-black/25 p-2.5">
                <div className="flex gap-1.5">
                  <input value={smsMobile} onChange={(e) => setSmsMobile(e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="输入 11 位手机号" className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]" />
                  <button disabled={busy !== null || smsMobile.length < 11 || smsCountdown > 0} onClick={() => void handleSendSms()} className="shrink-0 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 font-semibold text-[var(--solis-accent)] disabled:opacity-45">
                    {busy === 'sms-send' ? '发送中...' : smsCountdown > 0 ? `${smsCountdown}s` : '获取验证码'}
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input value={smsCode} onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 8))} onKeyDown={(e) => { if (e.key === 'Enter') void handleLoginSms() }} placeholder="输入 6 位短信验证码" className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-secondary)]" />
                  <button disabled={busy !== null || smsMobile.length < 11 || smsCode.length < 4} onClick={() => void handleLoginSms()} className="solis-btn shrink-0 bg-[var(--solis-accent)] px-3.5 py-1.5 font-bold text-black disabled:opacity-45">
                    {busy === 'sms-login' ? '登录中...' : '登录并同步声骸'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button disabled={busy !== null} onClick={() => void runBusy('login', openKuroLoginWindow)} className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border-subtle)] bg-white/[0.04] px-3 py-1.5 font-semibold text-[var(--solis-text-muted)] hover:border-[var(--solis-border)] hover:text-[var(--solis-text)] disabled:opacity-50"><ExternalLink className="h-3.5 w-3.5" />网页登录（仅波片/角色）</button>
                <button disabled={busy !== null || !kuroStatus?.hasToken} onClick={() => void runBusy('widget', fetchKuroWidget)} className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 font-semibold text-[var(--solis-accent)] disabled:opacity-45"><RefreshCw className={`h-3.5 w-3.5 ${busy === 'widget' ? 'animate-spin' : ''}`} />同步波片</button>
                <button disabled={busy !== null || !kuroStatus?.hasToken} onClick={() => void runBusy('resonators', syncKuroResonators)} className="flex items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/15 px-3 py-1.5 font-semibold text-teal-300 disabled:opacity-45">
                  {busy === 'resonators' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5" />}同步声骸面板
                </button>
              </div>
              <div className="flex gap-1.5 pt-1">
                <input type="password" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitToken() }} placeholder="或手动粘贴库街区 Token..." className="min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]" />
                <button disabled={!tokenInput.trim()} onClick={() => void submitToken()} className="rounded-lg border border-[var(--solis-border)] px-3 py-1.5 font-semibold text-[var(--solis-accent)] disabled:opacity-40">保存</button>
                {kuroStatus?.hasToken && <button onClick={() => void clearKuroToken()} className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/10">清除</button>}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-4">
              <div className="flex items-center gap-1.5 font-bold text-[var(--solis-secondary)]"><AstriteIcon className="h-4 w-4" />离线总览 JSON 导入</div>
              <textarea rows={3} value={widgetJsonInput} onChange={(e) => setWidgetJsonInput(e.target.value)} placeholder='粘贴 getData 响应 JSON，例如 {"roleName":"漂泊者","level":80,"energyData":{"cur":180,"total":240}}' className="font-mono-num w-full rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] p-2 text-[11px] outline-none focus:border-[var(--solis-secondary)]" />
              <button disabled={!widgetJsonInput.trim()} onClick={async () => { await importKuroWidgetJson(widgetJsonInput); setWidgetJsonInput('') }} className="rounded-lg bg-[var(--solis-secondary)] px-3.5 py-1.5 font-bold text-black disabled:opacity-45">解析并更新</button>
            </div>
          </div>
        </div>
      )}

      {tab === 'local-game' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-200">
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0" />纯只读模式：仅读取日志、画质 INI 与截图目录，绝不修改游戏文件或内存。</span>
            <div className="flex gap-2">
              <button onClick={() => void discoverGameInstalls()} className="rounded-lg bg-emerald-400 px-3 py-1.5 font-bold text-black hover:brightness-110">扫描客户端</button>
              <button onClick={() => void pickGameDirectory()} className="rounded-lg border border-emerald-400/50 px-3 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/15">选择目录</button>
            </div>
          </div>
          {gameInstalls.map((inst) => (
            <div key={inst.logPath} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate font-mono-num font-bold">[{inst.region === 'global' ? '国际服' : '国服'}] {inst.installPath}</div>
                <div className="truncate font-mono-num text-[10px] text-[var(--solis-text-dim)]">{inst.logPath}</div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => void readGameEnvironment(inst.installPath, inst.region)} className="rounded-lg bg-[var(--solis-accent)] px-3 py-1 font-bold text-black">读取配置与截图</button>
                <button onClick={() => void openFolder(inst.installPath)} className="rounded-lg border border-[var(--solis-border-subtle)] px-2.5 py-1 text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]">打开目录</button>
              </div>
            </div>
          ))}
          {gameEnvironment ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4">
                <div className="mb-3 flex items-center gap-1.5 font-bold text-[var(--solis-accent)]"><Monitor className="h-4 w-4" />画质与帧率配置</div>
                {gameEnvironment.graphics ? (
                  <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px]">
                    {[
                      ['分辨率', `${gameEnvironment.graphics.resolutionX ?? '--'} × ${gameEnvironment.graphics.resolutionY ?? '--'}`],
                      ['帧率上限', gameEnvironment.graphics.frameRateLimit ? `${gameEnvironment.graphics.frameRateLimit} FPS` : '默认'],
                      ['显示模式', gameEnvironment.graphics.fullscreenMode ?? '未知'],
                      ['垂直同步 / 阴影', `${gameEnvironment.graphics.vsync ? '开启' : '关闭'} · ${gameEnvironment.graphics.shadowQuality ?? '--'}`]
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-white/5 p-2.5">
                        <div className="text-[10px] text-[var(--solis-text-dim)]">{k}</div>
                        <div className="mt-0.5 font-bold">{v}</div>
                      </div>
                    ))}
                  </div>
                ) : <div className="text-[var(--solis-text-dim)]">未检测到 GameUserSettings.ini，请启动一次游戏后再试。</div>}
              </div>
              <div className="space-y-2 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-4 font-mono-num text-[11px]">
                <div className="mb-3 flex items-center gap-1.5 font-sans text-xs font-bold text-[var(--solis-secondary)]"><HardDrive className="h-4 w-4" />日志与截图状态</div>
                <div>日志大小：<b>{(gameEnvironment.logSizeBytes / 1024).toFixed(1)} KB</b></div>
                <div>唤取链接：<b className={gameEnvironment.hasGachaUrl ? 'text-emerald-400' : 'text-amber-400'}>{gameEnvironment.hasGachaUrl ? '已捕获' : '未捕获（需游戏内打开唤取记录）'}</b></div>
                <div>截图数量：<b>{gameEnvironment.screenshotCount} 张</b></div>
                <div className="pt-2"><button onClick={() => void openFolder(gameEnvironment.screenshotDir)} className="rounded-lg border border-[var(--solis-border)] px-3 py-1 text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]">打开截图目录</button></div>
              </div>
            </div>
          ) : (
            <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]">
              <FolderSearch className="mb-2 h-7 w-7 opacity-60" />点击「扫描客户端」或「选择目录」查看本地画质配置与截图
            </div>
          )}
        </div>
      )}

      {tab === 'screenshots' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold"><Camera className="h-4 w-4 text-[var(--solis-accent)]" />游戏截图（共 {gameEnvironment?.screenshotCount ?? 0} 张，展示最新 12 张）</span>
            <button onClick={() => void pickGameDirectory()} className="rounded-lg border border-[var(--solis-border)] px-3 py-1 text-[11px] text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)]">选择游戏目录</button>
          </div>
          {gameEnvironment && gameEnvironment.recentScreenshots.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {gameEnvironment.recentScreenshots.map((shot) => (
                <div key={shot.filePath} className="group overflow-hidden rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/70 transition hover:border-[var(--solis-border)]">
                  <div className="h-32 w-full overflow-hidden bg-black/40">
                    {shot.thumbnailDataUrl ? <img src={shot.thumbnailDataUrl} alt={shot.fileName} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center text-[var(--solis-text-dim)]"><ImageIcon className="h-6 w-6" /></div>}
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2.5">
                    <div className="min-w-0">
                      <div className="truncate font-mono-num text-[10px] font-semibold">{shot.fileName}</div>
                      <div className="font-mono-num text-[9px] text-[var(--solis-text-dim)]">{(shot.sizeBytes / 1024).toFixed(0)} KB</div>
                    </div>
                    {shot.thumbnailDataUrl && (
                      <button onClick={() => { void updateAppearance({ wallpaperDataUrl: shot.thumbnailDataUrl! }); pushToast('success', `已将「${shot.fileName}」设为背景壁纸`) }} className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--solis-accent)] px-2 py-1 text-[10px] font-bold text-black">
                        <Sparkles className="h-3 w-3" /> 壁纸
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]">
              <Camera className="mb-2 h-7 w-7 opacity-50" />尚未加载游戏截图，请先在「本地环境」中定位鸣潮目录
            </div>
          )}
        </div>
      )}
    </ModalShell>
  )
}
