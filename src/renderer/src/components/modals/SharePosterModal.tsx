import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { toPng } from 'html-to-image'
import { Check, Copy, Download, Eye, EyeOff, FileJson, ImageDown, Moon, Sun, X } from 'lucide-react'
import { maskUidDisplay } from '@renderer/components/layout/TopNavBar'
import { ElementSigil, TacetMarkIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import {
  ELEMENT_LABELS,
  RESONATOR_CATALOG,
  getResonatorById,
  getResonatorByName
} from '@shared/data/wuwaCatalog'
import { evaluateResonatorBuild } from '@shared/engines/echoScoring'
import { PITY_TIER_META, analyzeGachaRecords } from '@shared/engines/gachaAnalytics'

export function SharePosterModal() {
  const open = useSolisStore((s) => s.shareModalOpen)
  const setOpen = useSolisStore((s) => s.setShareModalOpen)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const appearance = useSolisStore((s) => s.appearance)
  const selectedResonatorId = useSolisStore((s) => s.selectedResonatorId)
  const resonatorArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const exportGacha = useSolisStore((s) => s.exportGacha)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [posterTheme, setPosterTheme] = useState<'dark' | 'light'>('dark')
  const [maskUid, setMaskUid] = useState<boolean>(appearance.maskUidByDefault)
  const [featuredIdOverride, setFeaturedIdOverride] = useState<string>('')
  const [rendering, setRendering] = useState(false)
  const [copiedOk, setCopiedOk] = useState(false)
  const posterRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) {
      setMaskUid(appearance.maskUidByDefault)
      setCopiedOk(false)
    }
  }, [open, appearance.maskUidByDefault])

  const analytics = useMemo(
    () => analyzeGachaRecords(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  const recentFiveStars = useMemo(
    () => analytics.banners['1'].fiveStars.slice(-12).reverse(),
    [analytics]
  )

  const resolvedFeaturedId = useMemo(() => {
    if (featuredIdOverride && getResonatorById(featuredIdOverride)) return featuredIdOverride
    if (activeProfile?.builds[selectedResonatorId]) return selectedResonatorId
    const firstBuilt = activeProfile ? Object.keys(activeProfile.builds)[0] : undefined
    if (firstBuilt && getResonatorById(firstBuilt)) return firstBuilt
    const latestFive = recentFiveStars[0]?.record.name
    const latestMeta = latestFive ? getResonatorByName(latestFive) : undefined
    if (latestMeta) return latestMeta.id
    return selectedResonatorId || RESONATOR_CATALOG[0].id
  }, [featuredIdOverride, activeProfile, selectedResonatorId, recentFiveStars])

  const featuredMeta = useMemo(
    () => getResonatorById(resolvedFeaturedId) ?? RESONATOR_CATALOG[0],
    [resolvedFeaturedId]
  )

  const featuredVisual = useMemo(
    () => resolveResonatorVisual(featuredMeta.id, resonatorArtMap, skinEnabledMap),
    [featuredMeta.id, resonatorArtMap, skinEnabledMap]
  )

  const featuredBuildSummary = useMemo(() => {
    if (!activeProfile) return null
    const build = activeProfile.builds[featuredMeta.id]
    if (!build) return null
    const report = evaluateResonatorBuild(build, activeProfile.echoInventory, featuredMeta)
    return { meta: featuredMeta, build, report }
  }, [activeProfile, featuredMeta])

  const elemMeta = ELEMENT_LABELS[featuredMeta.element]
  const accentHex = elemMeta?.color ?? featuredMeta.accentColor ?? '#e8c77b'

  const generate2xPng = async (): Promise<string | null> => {
    if (!posterRef.current) return null
    setRendering(true)
    try {
      const dataUrl = await toPng(posterRef.current, {
        pixelRatio: 2,
        cacheBust: true
      })
      return dataUrl
    } catch (err) {
      pushToast('error', `长图渲染失败：${err instanceof Error ? err.message : String(err)}`)
      return null
    } finally {
      setRendering(false)
    }
  }

  const handleSave2x = async () => {
    const dataUrl = await generate2xPng()
    if (!dataUrl) return
    const uidTag = maskUid ? 'MASKED' : activeProfile?.uid ?? 'UID'
    const fileName = `WuWaTools_${featuredMeta.id}_${uidTag}_2x.png`
    if (window.solisApi) {
      const res = await window.solisApi.savePngDataUrl(dataUrl, fileName)
      if (res.success) pushToast('success', res.message)
    } else {
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = fileName
      a.click()
      pushToast('success', '已下载 2× 高清典藏长图')
    }
  }

  const handleCopyImage = async () => {
    const dataUrl = await generate2xPng()
    if (!dataUrl) return
    if (window.solisApi) {
      await window.solisApi.copyPngToClipboard(dataUrl)
      setCopiedOk(true)
      pushToast('success', '已将 2× 高清长图复制到剪贴板')
      setTimeout(() => setCopiedOk(false), 2400)
    } else {
      pushToast('info', '请在桌面端使用复制到剪贴板功能')
    }
  }

  const isLight = posterTheme === 'light'
  const cardText = isLight ? '#0f172a' : '#f8fafc'
  const cardSubtleBorder = isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.10)'
  const cardTileBg = isLight ? 'rgba(255,255,255,0.72)' : 'rgba(15,23,42,0.52)'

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
            className="solis-card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] shadow-2xl"
          >
            {/* 顶部精简工具栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--solis-border-subtle)] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <TacetMarkIcon className="h-5 w-5 text-[var(--solis-accent)]" />
                <div>
                  <h2 className="text-sm font-bold tracking-wide">典藏分享卡与数据导出</h2>
                  <div className="font-mono-num text-[10px] text-[var(--solis-text-dim)]">
                    2× HiDPI PNG · 自动打码保护
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="封面共鸣者"
                  value={featuredMeta.id}
                  onChange={(e) => setFeaturedIdOverride(e.target.value)}
                  className="rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/80 px-2.5 py-1 text-xs outline-none focus:border-[var(--solis-accent)]"
                >
                  {RESONATOR_CATALOG.map((r) => (
                    <option key={r.id} value={r.id}>
                      封面：{r.name}
                    </option>
                  ))}
                </select>

                <button
                  onClick={() => setPosterTheme(isLight ? 'dark' : 'light')}
                  className="flex items-center gap-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-2.5 py-1 hover:border-[var(--solis-accent)]"
                >
                  {isLight ? <Sun className="h-3.5 w-3.5 text-amber-500" /> : <Moon className="h-3.5 w-3.5 text-[var(--solis-accent)]" />}
                  {isLight ? '浅色卡' : '深色卡'}
                </button>

                <button
                  onClick={() => setMaskUid((v) => !v)}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 transition ${
                    maskUid
                      ? 'border-[var(--solis-secondary)] bg-teal-500/15 text-teal-300'
                      : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 text-[var(--solis-text-muted)]'
                  }`}
                >
                  {maskUid ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {maskUid ? 'UID 已打码' : '显示 UID'}
                </button>

                <button
                  aria-label="关闭"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10 hover:text-[var(--solis-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 典藏海报预览画布 */}
            <div className="min-h-0 flex-1 overflow-y-auto bg-black/35 p-5">
              <div
                ref={posterRef}
                className="relative mx-auto w-full max-w-[680px] overflow-hidden rounded-2xl border shadow-2xl"
                style={{
                  background: isLight
                    ? `radial-gradient(ellipse 75% 65% at 88% 12%, ${accentHex}2a 0%, transparent 65%), linear-gradient(155deg, #ffffff 0%, #f1f5f9 58%, #e2e8f0 100%)`
                    : `radial-gradient(ellipse 75% 65% at 86% 14%, ${accentHex}34 0%, transparent 64%), radial-gradient(ellipse 60% 55% at 12% 92%, rgba(94,234,212,0.14) 0%, transparent 65%), linear-gradient(155deg, #0b0f19 0%, #121827 56%, #080b12 100%)`,
                  borderColor: isLight ? `${accentHex}55` : `${accentHex}4d`,
                  color: cardText
                }}
              >
                {/* 声痕 Tacet Mark 背景水印 */}
                <div
                  className="pointer-events-none absolute -right-10 -top-10 opacity-[0.07]"
                  style={{ color: accentHex }}
                >
                  <TacetMarkIcon className="h-64 w-64" />
                </div>

                {/* 顶部英雄区：左档案信息 + 右共鸣者官方立绘 */}
                <div
                  className="relative flex min-h-[212px] items-stretch justify-between overflow-hidden border-b px-6 pt-6"
                  style={{ borderColor: cardSubtleBorder }}
                >
                  <div className="relative z-10 flex max-w-[62%] flex-col justify-between pb-5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span style={{ color: accentHex }}>
                          <TacetMarkIcon className="h-4 w-4" />
                        </span>
                        <span
                          className="font-mono-num text-[10px] font-bold tracking-[0.22em]"
                          style={{ color: isLight ? '#b45309' : accentHex }}
                        >
                          WUWATOOLS · COLLECTOR CARD
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-2xl font-black tracking-tight">
                        鸣潮工坊 · 频率档案
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2 font-mono-num text-[11px] opacity-80">
                        <span
                          className="rounded px-2 py-0.5 font-semibold"
                          style={{
                            backgroundColor: isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.09)'
                          }}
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
                        className="rounded-xl border px-3.5 py-2 text-center font-mono-num"
                        style={{
                          backgroundColor: isLight ? `${accentHex}1c` : `${accentHex}20`,
                          borderColor: `${accentHex}55`
                        }}
                      >
                        <div
                          className="text-xl font-black leading-none"
                          style={{ color: isLight ? '#92400e' : accentHex }}
                        >
                          {analytics.luckRating}
                        </div>
                        <div className="mt-1 text-[9px] font-semibold tracking-[0.18em] opacity-75">
                          LUCK TIER
                        </div>
                      </div>

                      <div className="text-xs">
                        <div className="flex items-center gap-1.5 font-bold">
                          <span style={{ color: accentHex }}>
                            <ElementSigil element={featuredMeta.element} className="h-3.5 w-3.5" />
                          </span>
                          <span>{featuredMeta.name}</span>
                          {featuredVisual.altSkin?.active && !featuredVisual.isCustom && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[9px] font-bold"
                              style={{
                                backgroundColor: `${accentHex}24`,
                                color: isLight ? '#92400e' : accentHex
                              }}
                            >
                              {featuredVisual.altSkin.skinName}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] opacity-65">
                          角色池垫抽 {analytics.currentLimitedCharPity}/80
                          {analytics.nextLimitedCharGuaranteed ? ' · 大保底' : ' · 小保底'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 右侧官方全身立绘 */}
                  {(featuredVisual.splashSrc || featuredVisual.avatarSrc) && (
                    <div className="pointer-events-none relative -mr-2 flex w-[42%] items-end justify-end">
                      <img
                        src={featuredVisual.splashSrc || featuredVisual.avatarSrc}
                        alt={featuredMeta.name}
                        className="max-h-[228px] w-auto object-contain object-bottom drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
                      />
                    </div>
                  )}
                </div>

                {/* 主体数据区 */}
                <div className="relative z-10 p-6">
                  {/* 4 项核心统计（严格等宽数字） */}
                  <div className="grid grid-cols-4 gap-2.5 text-center">
                    {[
                      { label: '总唤取抽数', val: `${analytics.totalPulls}` },
                      { label: '五星总数', val: `${analytics.fiveStarTotal} 金` },
                      { label: '平均出金', val: `${analytics.avgFiveStarPity} 抽` },
                      {
                        label: '不歪率',
                        val:
                          analytics.win5050Rate !== null
                            ? `${(analytics.win5050Rate * 100).toFixed(0)}%`
                            : '--'
                      }
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-xl border px-2.5 py-3"
                        style={{
                          backgroundColor: cardTileBg,
                          borderColor: cardSubtleBorder
                        }}
                      >
                        <div className="text-[10px] opacity-65">{s.label}</div>
                        <div className="font-mono-num tabular-nums mt-1 text-lg font-extrabold">
                          {s.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* 近期角色活动出金胶囊 */}
                  <div className="mt-5">
                    <div className="mb-2 flex items-center justify-between font-mono-num text-[10px] tracking-[0.16em] opacity-65">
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
                            <b
                              className="font-mono-num tabular-nums"
                              style={{ color: PITY_TIER_META[f.tier].color }}
                            >
                              {f.pity}
                            </b>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div
                        className="rounded-lg border px-3 py-2.5 text-center text-xs opacity-60"
                        style={{ borderColor: cardSubtleBorder }}
                      >
                        暂无角色活动池 5★ 唤取记录
                      </div>
                    )}
                  </div>

                  {/* 封面共鸣者声骸毕业评分条 */}
                  {featuredBuildSummary && (
                    <div
                      className="mt-5 flex items-center justify-between rounded-xl border px-4 py-3.5"
                      style={{
                        backgroundColor: isLight ? `${accentHex}12` : `${accentHex}14`,
                        borderColor: `${accentHex}44`
                      }}
                    >
                      <div className="flex items-center gap-3">
                        {featuredVisual.avatarSrc && (
                          <img
                            src={featuredVisual.avatarSrc}
                            alt={featuredBuildSummary.meta.name}
                            className="h-12 w-12 shrink-0 rounded-lg border object-cover object-top"
                            style={{ borderColor: `${accentHex}66` }}
                          />
                        )}
                        <div>
                          <div className="font-mono-num text-[10px] tracking-widest opacity-65">
                            ECHO BUILD · 5× LV.25
                          </div>
                          <div className="mt-0.5 text-sm font-bold">
                            {featuredBuildSummary.meta.name} ·{' '}
                            {featuredBuildSummary.build.resonanceChain} 链 ·{' '}
                            {featuredBuildSummary.build.weaponName}
                          </div>
                          <div className="font-mono-num tabular-nums text-[11px] opacity-75">
                            暴击 {featuredBuildSummary.report.totalCritRate}% · 暴伤{' '}
                            {featuredBuildSummary.report.totalCritDmg}% · 充能{' '}
                            {featuredBuildSummary.report.totalEnergyRegen}%
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-num tabular-nums">
                        <div
                          className="text-2xl font-black leading-none"
                          style={{ color: isLight ? '#0f766e' : '#5eead4' }}
                        >
                          {featuredBuildSummary.report.totalScore.toFixed(1)}
                        </div>
                        <div className="mt-1 text-[11px] font-bold opacity-85">
                          {featuredBuildSummary.report.gradeTitle} ·{' '}
                          {featuredBuildSummary.report.graduationPercent}%
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 底部极简水印 */}
                  <div
                    className="mt-5 flex items-center justify-between border-t pt-3 font-mono-num text-[10px] opacity-55"
                    style={{ borderColor: cardSubtleBorder }}
                  >
                    <span>WUWATOOLS · 纯本地频率终端 · ZERO CLOUD UPLOAD</span>
                    <span>v0.7.1-beta</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 底部操作栏 */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--solis-border-subtle)] px-5 py-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 flex items-center gap-1 text-[var(--solis-text-muted)]">
                  <FileJson className="h-3.5 w-3.5" /> 数据备份：
                </span>
                {(
                  [
                    { id: 'wwgf', label: 'WWGF' },
                    { id: 'uigf_v4', label: 'UIGF v4' },
                    { id: 'json', label: 'JSON' },
                    { id: 'csv', label: 'CSV' }
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    onClick={() => void exportGacha(fmt.id)}
                    className="flex items-center gap-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 px-2.5 py-1 hover:border-[var(--solis-accent)]"
                  >
                    <Download className="h-3 w-3" /> {fmt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={rendering}
                  onClick={() => void handleCopyImage()}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--solis-border)] px-3.5 py-1.5 font-semibold text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)] disabled:opacity-50"
                >
                  {copiedOk ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedOk ? '已复制图片' : '复制图片'}
                </button>
                <button
                  disabled={rendering}
                  onClick={() => void handleSave2x()}
                  className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-1.5 font-bold text-black disabled:opacity-50"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  {rendering ? '正在生成 2×...' : '保存 2× PNG'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
