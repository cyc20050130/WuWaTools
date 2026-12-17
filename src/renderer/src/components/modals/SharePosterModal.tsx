import { useEffect, useMemo, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import { Check, Copy, Download, Eye, EyeOff, FileJson, ImageDown, Moon, Sun } from 'lucide-react'
import { ModalShell } from './ModalShell'
import { maskUidDisplay } from '@renderer/components/layout/SideNav'
import { CinnabarSeal, ElementSigil, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, getResonatorById, getResonatorByName } from '@shared/data/wuwaCatalog'
import { evaluateResonatorBuild } from '@shared/engines/echoScoring'
import { PITY_TIER_META, analyzeGachaRecords } from '@shared/engines/gachaAnalytics'

const EXPORT_FMTS = [['wwgf', 'WWGF'], ['uigf_v4', 'UIGF v4'], ['json', 'JSON'], ['csv', 'CSV']] as const

export function SharePosterModal() {
  const open = useSolisStore((s) => s.shareModalOpen)
  const setOpen = useSolisStore((s) => s.setShareModalOpen)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const selectedResonatorId = useSolisStore((s) => s.selectedResonatorId)
  const focusResonatorId = useSolisStore((s) => s.focusResonatorId)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const exportGacha = useSolisStore((s) => s.exportGacha)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [posterTheme, setPosterTheme] = useState<'dark' | 'light'>('dark')
  const [maskUid, setMaskUid] = useState(appearance.maskUidByDefault)
  const [featuredIdOverride, setFeaturedIdOverride] = useState('')
  const [rendering, setRendering] = useState(false)
  const [copiedOk, setCopiedOk] = useState(false)
  const [splashErr, setSplashErr] = useState(false)
  const [avatarErr, setAvatarErr] = useState(false)
  const posterRef = useRef<HTMLDivElement | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (open) {
      setMaskUid(appearance.maskUidByDefault)
      setCopiedOk(false)
    }
  }, [open, appearance.maskUidByDefault])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  void catalogRevision

  const analytics = useMemo(() => analyzeGachaRecords(activeProfile?.records ?? []), [activeProfile?.records])
  const recentFiveStars = useMemo(() => analytics.banners['1'].fiveStars.slice(-12).reverse(), [analytics])

  const featuredMeta = useMemo(() => {
    const id =
      (featuredIdOverride && getResonatorById(featuredIdOverride) ? featuredIdOverride : null) ||
      (focusResonatorId && getResonatorById(focusResonatorId) ? focusResonatorId : null) ||
      (activeProfile?.builds[selectedResonatorId] ? selectedResonatorId : null) ||
      (activeProfile ? Object.keys(activeProfile.builds).find((k) => getResonatorById(k)) : null) ||
      (recentFiveStars[0] ? getResonatorByName(recentFiveStars[0].record.name)?.id : null) ||
      selectedResonatorId ||
      RESONATOR_CATALOG[0].id
    return getResonatorById(id) ?? RESONATOR_CATALOG[0]
  }, [featuredIdOverride, focusResonatorId, activeProfile, selectedResonatorId, recentFiveStars])

  const featuredVisual = useMemo(
    () => resolveResonatorVisual(featuredMeta.id, resonatorArtMap, skinEnabledMap),
    [featuredMeta.id, resonatorArtMap, skinEnabledMap]
  )

  useEffect(() => {
    setSplashErr(false)
    setAvatarErr(false)
  }, [featuredMeta.id, featuredVisual.splashSrc, featuredVisual.avatarSrc])
  const featuredBuild = useMemo(() => {
    const build = activeProfile?.builds[featuredMeta.id]
    if (!activeProfile || !build) return null
    return { build, report: evaluateResonatorBuild(build, activeProfile.echoInventory, featuredMeta) }
  }, [activeProfile, featuredMeta])

  const accentHex = ELEMENT_LABELS[featuredMeta.element]?.color ?? featuredMeta.accentColor ?? '#e8c77b'
  const isLight = posterTheme === 'light'
  const cardText = isLight ? '#18181b' : '#ece6d8'
  const cardSubtleBorder = isLight ? 'rgba(24,24,27,0.12)' : 'rgba(255,248,230,0.11)'
  const cardTileBg = isLight ? 'rgba(255,255,255,0.74)' : 'rgba(12,16,22,0.62)'

  const generate2xPng = async () => {
    if (!posterRef.current) return null
    setRendering(true)
    try {
      return await toPng(posterRef.current, { pixelRatio: 2, cacheBust: true })
    } catch (err) {
      pushToast('error', `长图渲染失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    } finally {
      setRendering(false)
    }
  }

  const handleSave2x = async () => {
    const url = await generate2xPng()
    if (!url) return
    const fileName = `WuWaTools_${featuredMeta.id}_${maskUid ? 'MASKED' : activeProfile?.uid ?? 'UID'}_2x.png`
    if (window.solisApi) {
      const res = await window.solisApi.savePngDataUrl(url, fileName)
      if (res.success) pushToast('success', res.message)
    } else {
      Object.assign(document.createElement('a'), { href: url, download: fileName }).click()
      pushToast('success', '已下载 2× 高清典藏长图')
    }
  }

  const handleCopyImage = async () => {
    const url = await generate2xPng()
    if (!url) return
    if (!window.solisApi) return pushToast('info', '请在桌面端使用复制到剪贴板功能')
    await window.solisApi.copyPngToClipboard(url)
    setCopiedOk(true)
    pushToast('success', '已将 2× 高清长图复制到剪贴板')
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => setCopiedOk(false), 2400)
  }

  const kpis = [
    ['总唤取抽数', `${analytics.totalPulls}`],
    ['五星总数', `${analytics.fiveStarTotal} 金`],
    ['平均出金', `${analytics.avgFiveStarPity} 抽`],
    ['不歪率', analytics.win5050Rate !== null ? `${(analytics.win5050Rate * 100).toFixed(0)}%` : '--']
  ]

  return (
    <ModalShell
      open={open}
      onClose={() => setOpen(false)}
      hud
      seal="典藏"
      title="典藏分享卡与数据导出"
      subtitle={<span className="ww-num text-[10px] text-[var(--ww-paper-faint)]">2× HiDPI PNG · 自动打码保护</span>}
      icon={<TacetMarkIcon className="h-5 w-5" />}
      headerRight={
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="封面共鸣者"
            value={featuredMeta.id}
            onChange={(e) => setFeaturedIdOverride(e.target.value)}
            className="rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/85 px-2.5 py-1 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
          >
            {RESONATOR_CATALOG.map((r) => (
              <option key={r.id} value={r.id} className="bg-[var(--ww-ink-1)] text-[var(--ww-paper)]">
                封面：{r.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setPosterTheme(isLight ? 'dark' : 'light')}
            className="ww-btn ww-btn--ghost flex items-center gap-1 px-2.5 py-1 text-xs"
          >
            {isLight ? <Sun className="h-3.5 w-3.5 text-amber-500" /> : <Moon className="h-3.5 w-3.5 text-[var(--ww-element)]" />}
            {isLight ? '浅色宣纸' : '深色墨韵'}
          </button>
          <button
            type="button"
            onClick={() => setMaskUid((v) => !v)}
            className={`ww-btn ww-btn--ghost flex items-center gap-1 px-2.5 py-1 text-xs transition ${
              maskUid ? 'border-[var(--solis-secondary)]/50 bg-teal-500/15 text-[var(--solis-secondary)]' : ''
            }`}
          >
            {maskUid ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {maskUid ? 'UID 已打码' : '显示 UID'}
          </button>
        </div>
      }
      bodyClassName="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--ww-ink-0)]/55 p-5">
        <div
          ref={posterRef}
          className="relative mx-auto w-full max-w-[680px] overflow-hidden rounded-2xl border shadow-2xl"
          style={{
            background: isLight
              ? `radial-gradient(ellipse 75% 65% at 88% 12%, ${accentHex}2a 0%, transparent 65%), linear-gradient(155deg, #fbf9f4 0%, #f1ede4 58%, #e6dfd2 100%)`
              : `radial-gradient(ellipse 75% 65% at 86% 14%, ${accentHex}34 0%, transparent 64%), radial-gradient(ellipse 60% 55% at 12% 92%, rgba(94,234,212,0.12) 0%, transparent 65%), linear-gradient(155deg, #07090c 0%, #0e131b 56%, #07090c 100%)`,
            borderColor: isLight ? `${accentHex}55` : `${accentHex}4d`,
            color: cardText
          }}
        >
          <div className="pointer-events-none absolute -right-10 -top-10 opacity-[0.07]" style={{ color: accentHex }}>
            <TacetMarkIcon className="h-64 w-64" />
          </div>
          <div className="relative flex min-h-[212px] items-stretch justify-between overflow-hidden border-b px-6 pt-6" style={{ borderColor: cardSubtleBorder }}>
            <div className="relative z-10 flex max-w-[62%] flex-col justify-between pb-5">
              <div>
                <div className="flex items-center gap-2">
                  <span style={{ color: accentHex }}>
                    <TacetMarkIcon className="h-4 w-4" />
                  </span>
                  <span className="ww-num text-[10px] font-bold tracking-[0.22em]" style={{ color: isLight ? '#92400e' : accentHex }}>
                    WUWATOOLS · 今州频率档案
                  </span>
                  <CinnabarSeal>印</CinnabarSeal>
                </div>
                <h3 className="ww-title mt-1.5 text-2xl font-black tracking-wide">鸣潮工坊 · 频率档案</h3>
                <div className="ww-num mt-2 flex flex-wrap items-center gap-2 text-[11px] opacity-80">
                  <span
                    className="rounded px-2 py-0.5 font-semibold"
                    style={{ backgroundColor: isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.09)' }}
                  >
                    UID {activeProfile ? maskUidDisplay(activeProfile.uid, maskUid) : '---'}
                  </span>
                  <span>{activeProfile?.region === 'global' ? '国际服' : '国服'}</span>
                  <span>·</span>
                  <span>{new Date().toLocaleDateString()}</span>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <div
                  className="ww-num rounded-xl border px-3.5 py-2 text-center"
                  style={{ backgroundColor: `${accentHex}20`, borderColor: `${accentHex}55` }}
                >
                  <div className="text-xl font-black leading-none" style={{ color: isLight ? '#92400e' : accentHex }}>
                    {analytics.luckRating}
                  </div>
                  <div className="mt-1 text-[9px] font-semibold tracking-[0.18em] opacity-75">LUCK TIER</div>
                </div>
                <div className="text-xs">
                  <div className="flex items-center gap-1.5 font-bold">
                    <span style={{ color: accentHex }}>
                      <ElementSigil element={featuredMeta.element} className="h-3.5 w-3.5" />
                    </span>
                    <span className="ww-title">{featuredMeta.name}</span>
                    {featuredVisual.altSkin?.active && !featuredVisual.isCustom && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-bold"
                        style={{ backgroundColor: `${accentHex}24`, color: isLight ? '#92400e' : accentHex }}
                      >
                        {featuredVisual.altSkin.skinName}
                      </span>
                    )}
                  </div>
                  <div className="ww-num mt-0.5 text-[11px] opacity-65">
                    角色池垫抽 {analytics.currentLimitedCharPity}/80
                    {analytics.nextLimitedCharGuaranteed ? ' · 大保底' : ' · 小保底'}
                  </div>
                </div>
              </div>
            </div>
            {(featuredVisual.splashSrc || featuredVisual.avatarSrc) && !splashErr ? (
              <div className="pointer-events-none relative -mr-2 flex w-[42%] items-end justify-end">
                <img
                  src={featuredVisual.splashSrc || featuredVisual.avatarSrc}
                  alt={featuredMeta.name}
                  onError={() => setSplashErr(true)}
                  className="max-h-[228px] w-auto object-contain object-bottom drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
                />
              </div>
            ) : (
              <div className="pointer-events-none relative flex w-[36%] items-center justify-center opacity-25" style={{ color: accentHex }}>
                <ElementSigil element={featuredMeta.element} className="h-28 w-28" />
              </div>
            )}
          </div>

          <div className="relative z-10 p-6">
            <div className="grid grid-cols-4 gap-2.5 text-center">
              {kpis.map(([label, val]) => (
                <div key={label} className="rounded-xl border px-2.5 py-3" style={{ backgroundColor: cardTileBg, borderColor: cardSubtleBorder }}>
                  <div className="text-[10px] opacity-65">{label}</div>
                  <div className="ww-num mt-1 text-lg font-extrabold">{val}</div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <div className="ww-num mb-2 flex items-center justify-between text-[10px] tracking-[0.16em] opacity-65">
                <span>RECENT 5★ LIMITED RESONATORS</span>
                <span>近期 {recentFiveStars.length} 金</span>
              </div>
              {recentFiveStars.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {recentFiveStars.map((f, i) => (
                    <span
                      key={`${f.record.id}_${i}`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: `${PITY_TIER_META[f.tier].color}1d`,
                        color: cardText,
                        border: `1px solid ${PITY_TIER_META[f.tier].color}58`
                      }}
                    >
                      <span>{f.record.name}</span>
                      <b className="ww-num" style={{ color: PITY_TIER_META[f.tier].color }}>
                        {f.pity}
                      </b>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border px-3 py-2.5 text-center text-xs opacity-60" style={{ borderColor: cardSubtleBorder }}>
                  暂无角色活动池 5★ 唤取记录
                </div>
              )}
            </div>

            {featuredBuild && (
              <div
                className="mt-5 flex items-center justify-between rounded-xl border px-4 py-3.5"
                style={{ backgroundColor: `${accentHex}14`, borderColor: `${accentHex}44` }}
              >
                <div className="flex items-center gap-3">
                  {featuredVisual.avatarSrc && !avatarErr ? (
                    <img
                      src={featuredVisual.avatarSrc}
                      alt={featuredMeta.name}
                      onError={() => setAvatarErr(true)}
                      className="h-12 w-12 shrink-0 rounded-lg border object-cover object-top"
                      style={{ borderColor: `${accentHex}66` }}
                    />
                  ) : (
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border"
                      style={{ borderColor: `${accentHex}55`, backgroundColor: `${accentHex}1a`, color: accentHex }}
                    >
                      <ElementSigil element={featuredMeta.element} className="h-6 w-6" />
                    </div>
                  )}
                  <div>
                    <div className="ww-num text-[10px] tracking-widest opacity-65">ECHO BUILD · 5× LV.25</div>
                    <div className="mt-0.5 text-sm font-bold">
                      {featuredMeta.name} · {featuredBuild.build.resonanceChain} 链 · {featuredBuild.build.weaponName}
                    </div>
                    <div className="ww-num text-[11px] opacity-75">
                      暴击 {featuredBuild.report.totalCritRate}% · 暴伤 {featuredBuild.report.totalCritDmg}% · 充能{' '}
                      {featuredBuild.report.totalEnergyRegen}%
                    </div>
                  </div>
                </div>
                <div className="ww-num text-right">
                  <div className="text-2xl font-black leading-none" style={{ color: isLight ? '#0f766e' : '#5eead4' }}>
                    {featuredBuild.report.totalScore.toFixed(1)}
                  </div>
                  <div className="mt-1 text-[11px] font-bold opacity-85">
                    {featuredBuild.report.gradeTitle} · {featuredBuild.report.graduationPercent}%
                  </div>
                </div>
              </div>
            )}

            <div className="ww-num mt-5 flex items-center justify-between border-t pt-3 text-[10px] opacity-55" style={{ borderColor: cardSubtleBorder }}>
              <span>WUWATOOLS · 今州纯本地频率终端 · ZERO CLOUD UPLOAD</span>
              <span>v1.3.1</span>
            </div>
          </div>
        </div>
      </div>

      <div className="ww-brush-divider" />

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 flex items-center gap-1 text-[var(--ww-paper-dim)]">
            <FileJson className="h-3.5 w-3.5" /> 数据备份：
          </span>
          {EXPORT_FMTS.map(([id, label]) => (
            <button
              type="button"
              key={id}
              onClick={() => void exportGacha(id)}
              className="ww-btn ww-btn--ghost flex items-center gap-1 px-2.5 py-1 text-xs"
            >
              <Download className="h-3 w-3" /> {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={rendering}
            onClick={() => void handleCopyImage()}
            className="ww-btn ww-btn--ghost flex items-center gap-1.5 border-[rgba(var(--ww-element-rgb),0.4)] px-3.5 py-1.5 font-semibold text-[var(--ww-element)] disabled:opacity-50"
          >
            {copiedOk ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedOk ? '已复制图片' : '复制图片'}
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={() => void handleSave2x()}
            className="ww-btn ww-btn--primary flex items-center gap-1.5 px-4 py-1.5 font-bold disabled:opacity-50"
          >
            <ImageDown className="h-3.5 w-3.5" />
            {rendering ? '正在生成 2×...' : '保存 2× PNG'}
          </button>
        </div>
      </div>
    </ModalShell>
  )
}
