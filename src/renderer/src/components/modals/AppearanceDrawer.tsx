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
const MOTION_MODES: { id: MotionQuality; labelKey: string; subKey: string }[] = [
  { id: 'ultra', labelKey: 'settings.motionUltra', subKey: 'settings.motionUltraSub' },
  { id: 'balanced', labelKey: 'settings.motionBalanced', subKey: 'settings.motionBalancedSub' },
  { id: 'reduced', labelKey: 'settings.motionReduced', subKey: 'settings.motionReducedSub' }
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
    if (!open) return
    setWdUrl(webdavStatus?.url ?? '')
    setWdUser(webdavStatus?.username ?? '')
  }, [open, webdavStatus?.url, webdavStatus?.username])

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
      seal={t('settings.seal')}
      title={t('settings.title')}
      subtitle={<span className="ww-num text-[10px] text-[var(--ww-paper-faint)]">{t('settings.subtitle')}</span>}
      icon={<Palette className="h-4 w-4" />}
      bodyClassName="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-xs"
    >
      {/* Language Switcher */}
      <div className="ww-panel ww-panel--flat flex items-center justify-between gap-2 p-3">
        <span className="flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
          <Globe className="h-3.5 w-3.5 text-[var(--ww-element)]" />
          {t('settings.language')}
        </span>
        <div className="flex gap-1 rounded-full border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 p-0.5 text-[11px]">
          {(
            [
              ['zh-CN', '简体中文'],
              ['en-US', 'English']
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              onClick={() => void updateAppearance({ language: id })}
              className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                locale === id
                  ? 'bg-[var(--ww-element)] text-[var(--ww-ink-0)]'
                  : 'text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Theme Presets */}
      <div>
        <div className="mb-2 font-semibold text-[var(--ww-paper)]">{t('settings.themes')}</div>
        <div className="grid grid-cols-2 gap-2">
          {THEME_PRESETS.map((preset) => {
            const active = ap.themeId === preset.id
            return (
              <button
                type="button"
                key={preset.id}
                onClick={() => void updateAppearance({ themeId: preset.id, syncSystemTheme: false })}
                className={`ww-panel ww-panel--flat flex items-center gap-2.5 p-2.5 text-left transition ${
                  active ? 'border-[var(--ww-element)] bg-[rgba(var(--ww-element-rgb),0.12)]' : 'hover:border-[rgba(var(--ww-element-rgb),0.35)]'
                }`}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ww-panel-border)]"
                  style={{ backgroundColor: preset.previewBg }}
                >
                  <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: preset.previewAccent }} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-[var(--ww-paper)]">
                    {locale === 'en-US' ? preset.englishName : preset.name}
                  </div>
                  <div className="ww-num text-[9px] text-[var(--ww-paper-faint)]">
                    {locale === 'en-US' ? preset.name : preset.englishName}
                  </div>
                </div>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ww-element)]" />}
              </button>
            )
          })}
        </div>
        <label className="ww-panel ww-panel--flat mt-2.5 flex cursor-pointer items-center justify-between px-3 py-2">
          <span>{t('settings.syncSystem')}</span>
          <input
            type="checkbox"
            checked={ap.syncSystemTheme}
            onChange={(e) => void updateAppearance({ syncSystemTheme: e.target.checked })}
            className="accent-[var(--ww-element)]"
          />
        </label>
      </div>

      {/* Card Corner Style */}
      <div>
        <div className="mb-2 font-semibold text-[var(--ww-paper)]">{t('settings.corner')}</div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['rounded', t('settings.cornerRounded')],
              ['chamfer', t('settings.cornerChamfer')]
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              onClick={() => void updateAppearance({ cornerStyle: id })}
              className={`ww-panel ww-panel--flat py-2 font-semibold transition ${
                ap.cornerStyle === id
                  ? 'border-[var(--ww-element)] bg-[rgba(var(--ww-element-rgb),0.12)] text-[var(--ww-element)]'
                  : 'text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Motion & Performance */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--ww-element)]" />
          {t('settings.motion')}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MOTION_MODES.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => void updateAppearance({ motionQuality: m.id })}
              className={`ww-panel ww-panel--flat p-2 text-center transition ${
                ap.motionQuality === m.id
                  ? 'border-[var(--ww-element)] bg-[rgba(var(--ww-element-rgb),0.12)] text-[var(--ww-paper)]'
                  : 'text-[var(--ww-paper-dim)]'
              }`}
            >
              <div className="font-bold">{t(m.labelKey)}</div>
              <div className="text-[10px] opacity-75">{t(m.subKey)}</div>
            </button>
          ))}
        </div>
        <label className="ww-panel ww-panel--flat mt-2.5 flex cursor-pointer items-center justify-between px-3 py-2">
          <span>{t('settings.webgl')}</span>
          <input
            type="checkbox"
            checked={ap.useWebGLShader ?? true}
            onChange={(e) => void updateAppearance({ useWebGLShader: e.target.checked })}
            className="accent-[var(--ww-element)]"
          />
        </label>
      </div>

      {/* Accent Glow */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-[var(--ww-paper)]">{t('settings.accent')}</span>
          {ap.customAccent && (
            <button
              type="button"
              onClick={() => void updateAppearance({ customAccent: null })}
              className="flex items-center gap-1 text-[11px] text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]"
            >
              <RotateCcw className="h-3 w-3" /> {t('settings.resetDefault')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENTS.map((hex) => (
            <button
              type="button"
              key={hex}
              aria-label={`选择强调色 ${hex}`}
              onClick={() => void updateAppearance({ customAccent: hex })}
              className={`h-7 w-7 rounded-full border-2 transition ${
                ap.customAccent === hex
                  ? 'scale-110 border-[var(--ww-paper)] ring-2 ring-[var(--ww-element)]/50'
                  : 'border-transparent'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <input
            type="color"
            aria-label="自定义强调色"
            value={ap.customAccent ?? '#e8c77b'}
            onChange={(e) => void updateAppearance({ customAccent: e.target.value })}
            className="h-7 w-9 cursor-pointer rounded-md border border-[var(--ww-panel-border)] bg-transparent"
          />
        </div>
      </div>

      <div className="ww-brush-divider" />

      {/* Wallpaper & Frosted Glass */}
      <div className="ww-panel ww-panel--flat space-y-3 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
            <Image className="h-3.5 w-3.5 text-[var(--ww-element)]" />
            {t('settings.wallpaperGlass')}
          </span>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => void pickWallpaper()} className="ww-btn ww-btn--primary px-2.5 py-1 text-[11px] font-bold">
              {t('settings.pickWallpaper')}
            </button>
            {ap.wallpaperDataUrl && (
              <button
                type="button"
                onClick={() => void updateAppearance({ wallpaperDataUrl: null })}
                className="ww-btn ww-btn--ghost border-rose-500/40 px-2 py-1 text-[11px] text-[var(--ww-seal-text)] hover:bg-rose-500/10"
              >
                {t('settings.clear')}
              </button>
            )}
          </div>
        </div>
        {ap.wallpaperDataUrl && (
          <img src={ap.wallpaperDataUrl} alt="当前壁纸预览" className="h-20 w-full rounded-lg border border-[var(--ww-panel-border)] object-cover" />
        )}
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--ww-paper-dim)]">
            <span>{t('settings.glassBlur')}</span>
            <span className="ww-num">{ap.glassBlur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={32}
            step={1}
            value={ap.glassBlur}
            onChange={(e) => void updateAppearance({ glassBlur: Number(e.target.value) })}
            className="w-full accent-[var(--ww-element)]"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--ww-paper-dim)]">
            <span>{t('settings.glassOpacity')}</span>
            <span className="ww-num">{glassOpacityPct}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={90}
            step={2}
            value={glassOpacityPct}
            onChange={(e) => void updateAppearance({ glassOpacity: Number(e.target.value) / 100 })}
            className="w-full accent-[var(--ww-element)]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between border-t border-[var(--ww-panel-border)] pt-2.5">
          <span>{t('settings.maskUid')}</span>
          <input
            type="checkbox"
            checked={ap.maskUidByDefault}
            onChange={(e) => void updateAppearance({ maskUidByDefault: e.target.checked })}
            className="accent-[var(--ww-element)]"
          />
        </label>
      </div>

      {/* System Tray & Waveplate Alerts */}
      <div className="ww-panel ww-panel--flat space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
            <Bell className="h-3.5 w-3.5 text-[var(--ww-element)]" />
            {t('settings.trayTitle')}
          </span>
          <button
            type="button"
            onClick={() => void testWaveplateNotification()}
            className="ww-btn ww-btn--ghost border-[rgba(var(--ww-element-rgb),0.4)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ww-element)]"
          >
            {t('settings.testNotify')}
          </button>
        </div>
        <label className="flex cursor-pointer items-center justify-between">
          <span>{t('settings.minimizeToTray')}</span>
          <input
            type="checkbox"
            checked={ap.minimizeToTray ?? false}
            onChange={(e) => void updateAppearance({ minimizeToTray: e.target.checked })}
            className="accent-[var(--ww-element)]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between">
          <span>{t('settings.waveplateNotify')}</span>
          <input
            type="checkbox"
            checked={ap.waveplateNotify ?? false}
            onChange={(e) => void updateAppearance({ waveplateNotify: e.target.checked })}
            className="accent-[var(--ww-element)]"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--ww-paper-dim)]">
            <span>{t('settings.waveplateThreshold')}</span>
            <span className="ww-num">{threshold} / 240</span>
          </div>
          <input
            type="range"
            min={180}
            max={240}
            step={6}
            value={threshold}
            onChange={(e) => void updateAppearance({ waveplateThreshold: Number(e.target.value) })}
            className="w-full accent-[var(--ww-element)]"
          />
        </label>
      </div>

      {/* Encrypted Backup & WebDAV Sync */}
      <div className="ww-panel ww-panel--flat space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
            <Lock className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
            {t('settings.backupTitle')}
          </span>
          {webdavStatus?.configured && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-[var(--solis-secondary)]">WebDAV</span>}
        </div>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder={t('settings.passphrasePlaceholder')}
          className="w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={backupBusy || !passphrase.trim()}
            onClick={() => void exportEncryptedBackup(passphrase)}
            className="ww-btn ww-btn--ghost flex items-center justify-center gap-1 border-[rgba(var(--ww-element-rgb),0.4)] py-1.5 text-[11px] font-semibold text-[var(--ww-element)] disabled:opacity-45"
          >
            <Upload className="h-3 w-3" /> {t('settings.exportBak')}
          </button>
          <button
            type="button"
            disabled={backupBusy || !passphrase.trim()}
            onClick={() => void importEncryptedBackup(passphrase)}
            className="ww-btn ww-btn--ghost flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold disabled:opacity-45"
          >
            <Download className="h-3 w-3" /> {t('settings.importBak')}
          </button>
        </div>
        <div className="space-y-1.5 border-t border-[var(--ww-panel-border)] pt-2.5">
          <input
            value={wdUrl}
            onChange={(e) => setWdUrl(e.target.value)}
            placeholder={t('settings.webdavUrl')}
            className="ww-num w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-[11px] text-[var(--ww-paper)] outline-none focus:border-[var(--solis-secondary)]"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              value={wdUser}
              onChange={(e) => setWdUser(e.target.value)}
              placeholder={t('settings.webdavUser')}
              className="rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-[11px] text-[var(--ww-paper)] outline-none focus:border-[var(--solis-secondary)]"
            />
            <input
              type="password"
              value={wdPass}
              onChange={(e) => setWdPass(e.target.value)}
              placeholder={t('settings.webdavPass')}
              className="rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-[11px] text-[var(--ww-paper)] outline-none focus:border-[var(--solis-secondary)]"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void saveWebDavConfig({ url: wdUrl.trim(), username: wdUser.trim(), password: wdPass })}
              className="ww-btn ww-btn--ghost py-1.5 text-[11px] font-semibold"
            >
              {t('settings.saveWebdav')}
            </button>
            <button
              type="button"
              disabled={backupBusy || !webdavStatus?.configured || !passphrase.trim()}
              onClick={() => void syncWebDav({ direction: 'upload', passphrase })}
              className="ww-btn ww-btn--primary flex items-center justify-center gap-1 py-1.5 text-[11px] font-bold disabled:opacity-40"
            >
              <Cloud className="h-3 w-3" /> {t('settings.uploadWebdav')}
            </button>
            <button
              type="button"
              disabled={backupBusy || !webdavStatus?.configured || !passphrase.trim()}
              onClick={() => void syncWebDav({ direction: 'download', passphrase })}
              className="ww-btn ww-btn--ghost border-[rgba(var(--ww-element-rgb),0.4)] py-1.5 text-[11px] font-semibold text-[var(--ww-element)] disabled:opacity-40"
            >
              {t('settings.downloadWebdav')}
            </button>
          </div>
        </div>
      </div>

      {/* Catalog Hot-Reload */}
      <div className="ww-panel ww-panel--flat flex items-center justify-between gap-2 p-3.5" data-catalog-rev={catalogRevision}>
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-[var(--ww-paper)]">
            <Database className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
            {t('settings.catalogTitle')}
          </div>
          <div className="ww-num text-[10px] text-[var(--ww-paper-faint)]">
            v{catalogVersion} · {RESONATOR_CATALOG.length}
          </div>
        </div>
        <button
          type="button"
          disabled={catalogSyncing}
          onClick={() => void syncRemoteCatalog()}
          className="ww-btn ww-btn--ghost flex items-center gap-1.5 border-[rgba(var(--ww-element-rgb),0.4)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ww-element)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${catalogSyncing ? 'animate-spin' : ''}`} />
          {catalogSyncing ? t('settings.catalogPulling') : t('settings.catalogPull')}
        </button>
      </div>

      {/* Client Updater */}
      <div className="ww-panel ww-panel--flat space-y-2.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-[var(--ww-paper)]">{t('settings.updaterTitle')}</div>
            <div className="ww-num text-[10px] text-[var(--ww-paper-faint)]">
              {t('settings.currentVersion')} v{updateInfo?.currentVersion ?? '1.3.1'}
            </div>
          </div>
          <button
            type="button"
            disabled={checkingUpdate || busy}
            onClick={() => void checkForUpdates(false)}
            className="ww-btn ww-btn--ghost flex items-center gap-1.5 border-[rgba(var(--ww-element-rgb),0.4)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ww-element)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? t('settings.checking') : t('settings.checkUpdate')}
          </button>
        </div>

        {updateInfo && (
          <div className="space-y-2.5 rounded-lg border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/70 p-3 text-[11px]">
            {updateInfo.error ? (
              <div className="flex items-start gap-1.5 text-amber-500">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="flex-1">
                  <div>{updateInfo.error}</div>
                  {updateInfo.releaseUrl && (
                    <button
                      type="button"
                      onClick={() => openUrl(updateInfo.releaseUrl)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[var(--ww-element)] underline"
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
                    <div className="font-bold text-[var(--solis-secondary)]">发现新版本 v{updateInfo.latestVersion}</div>
                    {updateInfo.assetSize ? (
                      <div className="ww-num text-[10px] text-[var(--ww-paper-faint)]">安装包约 {fmtMb(updateInfo.assetSize)}</div>
                    ) : null}
                    {updateInfo.sha256 && (
                      <div className="ww-num mt-0.5 inline-flex items-center gap-1 text-[10px] text-[var(--solis-secondary)]" title={`SHA-256: ${updateInfo.sha256}`}>
                        <ShieldCheck className="h-3 w-3 shrink-0" />
                        <span>SHA-256 校验就绪 · {updateInfo.sha256.slice(0, 12)}…</span>
                      </div>
                    )}
                  </div>
                  {updateInfo.releaseUrl && (
                    <button
                      type="button"
                      onClick={() => openUrl(updateInfo.releaseUrl)}
                      className="inline-flex items-center gap-1 text-[10px] text-[var(--ww-paper-dim)] hover:text-[var(--ww-paper)]"
                    >
                      更新日志 <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
                {updateInfo.notes && (
                  <div className="max-h-20 overflow-y-auto whitespace-pre-wrap text-[10px] leading-relaxed text-[var(--ww-paper-dim)]">
                    {updateInfo.notes}
                  </div>
                )}
                {updateProgress && (
                  <div className="space-y-1.5">
                    <div className="ww-num flex items-center justify-between text-[10px]">
                      <span className={updateProgress.status === 'error' ? 'text-[var(--ww-seal-text)]' : 'text-[var(--ww-element)]'}>
                        {updateProgress.message}
                      </span>
                      {updateProgress.total > 0 && (
                        <span className="text-[var(--ww-paper-dim)]">
                          {fmtMb(updateProgress.transferred)} / {fmtMb(updateProgress.total)}
                        </span>
                      )}
                    </div>
                    {updateProgress.status !== 'error' && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ww-panel-border)]">
                        <div
                          className="h-full rounded-full bg-[var(--ww-element)] transition-all duration-200"
                          style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
                {updateInfo.downloadUrl && updateInfo.assetName ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void downloadAndInstallUpdate()}
                    className="ww-btn ww-btn--primary flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    {updateProgress?.status === 'launching'
                      ? '正在启动安装程序...'
                      : updateProgress?.status === 'downloading'
                        ? `正在下载更新 (${updateProgress.percent}%)`
                        : '一键下载并安装更新'}
                  </button>
                ) : updateInfo.releaseUrl ? (
                  <button
                    type="button"
                    onClick={() => openUrl(updateInfo.releaseUrl)}
                    className="ww-btn ww-btn--primary flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> 前往 Releases 下载新版
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[var(--solis-secondary)]">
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
