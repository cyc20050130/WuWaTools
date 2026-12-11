import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Globe,
  Image,
  Loader2,
  Lock,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react'
import { ModalShell } from './ModalShell'
import { useT } from '@renderer/i18n'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { RESONATOR_CATALOG, THEME_PRESETS } from '@shared/data/wuwaCatalog'
import type { MotionQuality } from '@shared/types/domain'

const ACCENTS = ['#e8c77b', '#38bdf8', '#34d399', '#c084fc', '#fb7185', '#60a5fa', '#fb923c']
const MOTION_MODES: { id: MotionQuality; label: string; sub: string }[] = [
  { id: 'ultra', label: '极致动效', sub: '全频谱' },
  { id: 'balanced', label: '平衡模式', sub: '高帧低耗' },
  { id: 'reduced', label: '精简护眼', sub: '静帧' }
]
const fmtMb = (b: number) => `${(b / 1048576).toFixed(1)} MB`

export function AppearanceDrawer() {
  const { locale, t } = useT()
  const open = useSolisStore((s) => s.appearanceDrawerOpen)
  const setOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const ap = useSolisStore((s) => s.appearance)
  const updateAppearance = useSolisStore((s) => s.updateAppearance)
  const pickWallpaper = useSolisStore((s) => s.pickWallpaper)
  const updateInfo = useSolisStore((s) => s.updateInfo)
  const updateProgress = useSolisStore((s) => s.updateProgress)
  const checkingUpdate = useSolisStore((s) => s.checkingUpdate)
  const checkForUpdates = useSolisStore((s) => s.checkForUpdates)
  const downloadAndInstallUpdate = useSolisStore((s) => s.downloadAndInstallUpdate)
  const catalogVersion = useSolisStore((s) => s.catalogVersion)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const catalogSyncing = useSolisStore((s) => s.catalogSyncing)
  const syncRemoteCatalog = useSolisStore((s) => s.syncRemoteCatalog)
  const webdavStatus = useSolisStore((s) => s.webdavStatus)
  const backupBusy = useSolisStore((s) => s.backupBusy)
  const saveWebDavConfig = useSolisStore((s) => s.saveWebDavConfig)
  const exportEncryptedBackup = useSolisStore((s) => s.exportEncryptedBackup)
  const importEncryptedBackup = useSolisStore((s) => s.importEncryptedBackup)
  const syncWebDav = useSolisStore((s) => s.syncWebDav)
  const testWaveplateNotification = useSolisStore((s) => s.testWaveplateNotification)

  const [passphrase, setPassphrase] = useState('')
  const [wdUrl, setWdUrl] = useState(webdavStatus?.url ?? '')
  const [wdUser, setWdUser] = useState(webdavStatus?.username ?? '')
  const [wdPass, setWdPass] = useState('')

  useEffect(() => {
    if (webdavStatus?.url && !wdUrl) setWdUrl(webdavStatus.url)
    if (webdavStatus?.username && !wdUser) setWdUser(webdavStatus.username)
  }, [webdavStatus, wdUrl, wdUser])

  const busy = updateProgress?.status === 'downloading' || updateProgress?.status === 'launching'
  const glassOpacityPct = Math.round((ap.glassOpacity ?? 0.44) * 100)
  const threshold = ap.waveplateThreshold ?? 220
  const openUrl = (u?: string) => u && void window.solisApi?.openExternalUrl(u)

  return (
    <ModalShell
      open={open}
      onClose={() => setOpen(false)}
      variant="drawer"
      maxWidth="max-w-md"
      title={t('settings.title')}
      subtitle={<span className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">{t('settings.subtitle')}</span>}
      icon={<Palette className="h-4 w-4 text-[var(--solis-accent)]" />}
      bodyClassName="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 text-xs"
    >
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3">
        <span className="flex items-center gap-1.5 font-semibold"><Globe className="h-3.5 w-3.5 text-[var(--solis-accent)]" />{t('settings.language')}</span>
        <div className="flex gap-1 rounded-full border border-[var(--solis-border-subtle)] bg-black/25 p-0.5 text-[11px]">
          {([['zh-CN', '简体中文'], ['en-US', 'English']] as const).map(([id, label]) => (
            <button key={id} onClick={() => void updateAppearance({ language: id })} className={`rounded-full px-2.5 py-0.5 font-semibold transition ${locale === id ? 'bg-[var(--solis-accent)] text-black' : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 font-semibold">主题皮肤</div>
        <div className="grid grid-cols-2 gap-2">
          {THEME_PRESETS.map((t) => {
            const active = ap.themeId === t.id
            return (
              <button
                key={t.id}
                onClick={() => void updateAppearance({ themeId: t.id, syncSystemTheme: false })}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${active ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]' : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/50 hover:border-[var(--solis-border)]'}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15" style={{ backgroundColor: t.previewBg }}>
                  <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.previewAccent }} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{t.name}</div>
                  <div className="font-mono-num text-[9px] text-[var(--solis-text-dim)]">{t.englishName}</div>
                </div>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--solis-accent)]" />}
              </button>
            )
          })}
        </div>
        <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/45 px-3 py-2">
          <span>跟随 Windows 系统浅色 / 深色</span>
          <input type="checkbox" checked={ap.syncSystemTheme} onChange={(e) => void updateAppearance({ syncSystemTheme: e.target.checked })} className="accent-[var(--solis-accent)]" />
        </label>
      </div>

      <div>
        <div className="mb-2 font-semibold">卡片边角风格</div>
        <div className="grid grid-cols-2 gap-2">
          {([['rounded', '经典圆角'], ['chamfer', '终端切角']] as const).map(([id, label]) => (
            <button key={id} onClick={() => void updateAppearance({ cornerStyle: id })} className={`rounded-xl border py-2 font-semibold transition ${ap.cornerStyle === id ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)]' : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-1.5 font-semibold"><Sparkles className="h-3.5 w-3.5 text-[var(--solis-accent)]" />动效与性能档位</div>
        <div className="grid grid-cols-3 gap-2">
          {MOTION_MODES.map((m) => (
            <button key={m.id} onClick={() => void updateAppearance({ motionQuality: m.id })} className={`rounded-xl border p-2 text-center transition ${ap.motionQuality === m.id ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)]' : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'}`}>
              <div className="font-bold">{m.label}</div>
              <div className="text-[10px] opacity-75">{m.sub}</div>
            </button>
          ))}
        </div>
        <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/45 px-3 py-2">
          <span>WebGL 声波共振背景</span>
          <input type="checkbox" checked={ap.useWebGLShader ?? true} onChange={(e) => void updateAppearance({ useWebGLShader: e.target.checked })} className="accent-[var(--solis-accent)]" />
        </label>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">强调光色</span>
          {ap.customAccent && (
            <button onClick={() => void updateAppearance({ customAccent: null })} className="flex items-center gap-1 text-[11px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]">
              <RotateCcw className="h-3 w-3" /> 恢复默认
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENTS.map((hex) => (
            <button key={hex} aria-label={`选择强调色 ${hex}`} onClick={() => void updateAppearance({ customAccent: hex })} className={`h-7 w-7 rounded-full border-2 transition ${ap.customAccent === hex ? 'scale-110 border-white' : 'border-transparent'}`} style={{ backgroundColor: hex }} />
          ))}
          <input type="color" aria-label="自定义强调色" value={ap.customAccent ?? '#e8c77b'} onChange={(e) => void updateAppearance({ customAccent: e.target.value })} className="h-7 w-9 cursor-pointer rounded-lg border border-[var(--solis-border-subtle)] bg-transparent" />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold"><Image className="h-3.5 w-3.5 text-[var(--solis-accent)]" />壁纸与磨砂玻璃</span>
          <div className="flex gap-1.5">
            <button onClick={() => void pickWallpaper()} className="rounded-lg bg-[var(--solis-accent)] px-2.5 py-1 text-[11px] font-bold text-black">选择壁纸</button>
            {ap.wallpaperDataUrl && (
              <button onClick={() => void updateAppearance({ wallpaperDataUrl: null })} className="rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/10">清除</button>
            )}
          </div>
        </div>
        {ap.wallpaperDataUrl && <img src={ap.wallpaperDataUrl} alt="当前壁纸预览" className="h-20 w-full rounded-lg border border-[var(--solis-border-subtle)] object-cover" />}
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]"><span>毛玻璃模糊度</span><span className="font-mono-num">{ap.glassBlur}px</span></div>
          <input type="range" min={0} max={32} step={1} value={ap.glassBlur} onChange={(e) => void updateAppearance({ glassBlur: Number(e.target.value) })} className="w-full accent-[var(--solis-accent)]" />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]"><span>玻璃表面不透明度</span><span className="font-mono-num">{glassOpacityPct}%</span></div>
          <input type="range" min={20} max={90} step={2} value={glassOpacityPct} onChange={(e) => void updateAppearance({ glassOpacity: Number(e.target.value) / 100 })} className="w-full accent-[var(--solis-accent)]" />
        </label>
        <label className="flex cursor-pointer items-center justify-between border-t border-[var(--solis-border-subtle)] pt-2.5">
          <span>全局默认打码 UID</span>
          <input type="checkbox" checked={ap.maskUidByDefault} onChange={(e) => void updateAppearance({ maskUidByDefault: e.target.checked })} className="accent-[var(--solis-accent)]" />
        </label>
      </div>

      <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold"><Bell className="h-3.5 w-3.5 text-[var(--solis-accent)]" />{t('settings.trayTitle')}</span>
          <button onClick={() => void testWaveplateNotification()} className="rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--solis-accent)]">
            {t('settings.testNotify')}
          </button>
        </div>
        <label className="flex cursor-pointer items-center justify-between">
          <span>{t('settings.minimizeToTray')}</span>
          <input type="checkbox" checked={ap.minimizeToTray ?? false} onChange={(e) => void updateAppearance({ minimizeToTray: e.target.checked })} className="accent-[var(--solis-accent)]" />
        </label>
        <label className="flex cursor-pointer items-center justify-between">
          <span>{t('settings.waveplateNotify')}</span>
          <input type="checkbox" checked={ap.waveplateNotify ?? false} onChange={(e) => void updateAppearance({ waveplateNotify: e.target.checked })} className="accent-[var(--solis-accent)]" />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--solis-text-muted)]">
            <span>{t('settings.waveplateThreshold')}</span>
            <span className="font-mono-num tabular-nums">{threshold} / 240</span>
          </div>
          <input type="range" min={180} max={240} step={6} value={threshold} onChange={(e) => void updateAppearance({ waveplateThreshold: Number(e.target.value) })} className="w-full accent-[var(--solis-accent)]" />
        </label>
      </div>

      <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold"><Lock className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />{t('settings.backupTitle')}</span>
          {webdavStatus?.configured && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">WebDAV</span>}
        </div>
        <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder={t('settings.passphrasePlaceholder')} className="w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2.5 py-1.5 text-xs outline-none focus:border-[var(--solis-accent)]" />
        <div className="grid grid-cols-2 gap-2">
          <button disabled={backupBusy || !passphrase.trim()} onClick={() => void exportEncryptedBackup(passphrase)} className="flex items-center justify-center gap-1 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] py-1.5 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-45">
            <Upload className="h-3 w-3" /> {t('settings.exportBak')}
          </button>
          <button disabled={backupBusy || !passphrase.trim()} onClick={() => void importEncryptedBackup(passphrase)} className="flex items-center justify-center gap-1 rounded-lg border border-[var(--solis-border-subtle)] bg-white/[0.04] py-1.5 text-[11px] font-semibold text-[var(--solis-text)] hover:border-[var(--solis-border)] disabled:opacity-45">
            <Download className="h-3 w-3" /> {t('settings.importBak')}
          </button>
        </div>
        <div className="space-y-1.5 border-t border-[var(--solis-border-subtle)] pt-2.5">
          <input value={wdUrl} onChange={(e) => setWdUrl(e.target.value)} placeholder={t('settings.webdavUrl')} className="font-mono-num w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2.5 py-1.5 text-[11px] outline-none focus:border-[var(--solis-secondary)]" />
          <div className="grid grid-cols-2 gap-1.5">
            <input value={wdUser} onChange={(e) => setWdUser(e.target.value)} placeholder={t('settings.webdavUser')} className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2.5 py-1.5 text-[11px] outline-none focus:border-[var(--solis-secondary)]" />
            <input type="password" value={wdPass} onChange={(e) => setWdPass(e.target.value)} placeholder={t('settings.webdavPass')} className="rounded-lg border border-[var(--solis-border-subtle)] bg-black/30 px-2.5 py-1.5 text-[11px] outline-none focus:border-[var(--solis-secondary)]" />
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <button onClick={() => void saveWebDavConfig({ url: wdUrl.trim(), username: wdUser.trim(), password: wdPass })} className="rounded-lg border border-[var(--solis-border-subtle)] bg-white/[0.05] py-1.5 text-[11px] font-semibold hover:border-[var(--solis-border)]">
              {t('settings.saveWebdav')}
            </button>
            <button disabled={backupBusy || !webdavStatus?.configured || !passphrase.trim()} onClick={() => void syncWebDav({ direction: 'upload', passphrase })} className="flex items-center justify-center gap-1 rounded-lg bg-[var(--solis-secondary)] py-1.5 text-[11px] font-bold text-black disabled:opacity-40">
              <Cloud className="h-3 w-3" /> {t('settings.uploadWebdav')}
            </button>
            <button disabled={backupBusy || !webdavStatus?.configured || !passphrase.trim()} onClick={() => void syncWebDav({ direction: 'download', passphrase })} className="rounded-lg border border-[var(--solis-border)] py-1.5 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-40">
              {t('settings.downloadWebdav')}
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5" data-catalog-rev={catalogRevision}>
        <div>
          <div className="flex items-center gap-1.5 font-semibold"><Database className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />{t('settings.catalogTitle')}</div>
          <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">v{catalogVersion} · {RESONATOR_CATALOG.length}</div>
        </div>
        <button disabled={catalogSyncing} onClick={() => void syncRemoteCatalog()} className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-50">
          <RefreshCw className={`h-3 w-3 ${catalogSyncing ? 'animate-spin' : ''}`} />{catalogSyncing ? t('settings.catalogPulling') : t('settings.catalogPull')}
        </button>
      </div>

      <div className="space-y-2.5 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold">客户端更新</div>
            <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">当前 v{updateInfo?.currentVersion ?? '1.2.1'}</div>
          </div>
          <button disabled={checkingUpdate || busy} onClick={() => void checkForUpdates(false)} className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--solis-accent)] disabled:opacity-50">
            <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />{checkingUpdate ? '检查中...' : '检查更新'}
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
                    <button onClick={() => openUrl(updateInfo.releaseUrl)} className="mt-1.5 inline-flex items-center gap-1 text-[var(--solis-accent)] underline">
                      前往 GitHub Releases <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ) : updateInfo.hasUpdate ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-300">发现新版本 v{updateInfo.latestVersion}</div>
                    {updateInfo.assetSize ? <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">安装包约 {fmtMb(updateInfo.assetSize)}</div> : null}
                    {updateInfo.sha256 && (
                      <div className="mt-0.5 inline-flex items-center gap-1 font-mono-num text-[10px] text-emerald-300/85" title={`SHA-256: ${updateInfo.sha256}`}>
                        <ShieldCheck className="h-3 w-3 shrink-0" />
                        <span>SHA-256 校验就绪 · {updateInfo.sha256.slice(0, 12)}…</span>
                      </div>
                    )}
                  </div>
                  {updateInfo.releaseUrl && (
                    <button onClick={() => openUrl(updateInfo.releaseUrl)} className="inline-flex items-center gap-1 text-[10px] text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]">
                      更新日志 <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
                {updateInfo.notes && <div className="max-h-20 overflow-y-auto whitespace-pre-wrap text-[10px] leading-relaxed text-[var(--solis-text-muted)]">{updateInfo.notes}</div>}
                {updateProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono-num text-[10px]">
                      <span className={updateProgress.status === 'error' ? 'text-rose-300' : 'text-[var(--solis-accent)]'}>{updateProgress.message}</span>
                      {updateProgress.total > 0 && <span className="text-[var(--solis-text-muted)]">{fmtMb(updateProgress.transferred)} / {fmtMb(updateProgress.total)}</span>}
                    </div>
                    {updateProgress.status !== 'error' && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-[var(--solis-accent)] transition-all duration-200" style={{ width: `${Math.max(4, updateProgress.percent)}%` }} />
                      </div>
                    )}
                  </div>
                )}
                {updateInfo.downloadUrl && updateInfo.assetName ? (
                  <button disabled={busy} onClick={() => void downloadAndInstallUpdate()} className="solis-btn flex w-full items-center justify-center gap-1.5 bg-[var(--solis-accent)] py-2 text-xs font-bold text-black disabled:opacity-60">
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    {updateProgress?.status === 'launching' ? '正在启动安装程序...' : updateProgress?.status === 'downloading' ? `正在下载更新 (${updateProgress.percent}%)` : '一键下载并安装更新'}
                  </button>
                ) : updateInfo.releaseUrl ? (
                  <button onClick={() => openUrl(updateInfo.releaseUrl)} className="solis-btn flex w-full items-center justify-center gap-1.5 bg-[var(--solis-accent)] py-2 text-xs font-bold text-black">
                    <ExternalLink className="h-3.5 w-3.5" /> 前往 Releases 下载新版
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{updateInfo.notes || `已是最新版本 (v${updateInfo.currentVersion})`}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  )
}
