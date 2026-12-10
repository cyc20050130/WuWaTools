import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { toPng } from 'html-to-image'
import { Copy, Download, Eye, EyeOff, FileJson, ImageDown, X } from 'lucide-react'
import { maskUidDisplay } from '@renderer/components/layout/TopNavBar'
import { resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { getResonatorById } from '@shared/data/wuwaCatalog'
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
  const [rendering, setRendering] = useState(false)
  const posterRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) setMaskUid(appearance.maskUidByDefault)
  }, [open, appearance.maskUidByDefault])

  const analytics = useMemo(
    () => analyzeGachaRecords(activeProfile?.records ?? []),
    [activeProfile?.records]
  )

  const featuredBuildSummary = useMemo(() => {
    if (!activeProfile) return null
    const build =
      activeProfile.builds[selectedResonatorId] ?? Object.values(activeProfile.builds)[0]
    if (!build) return null
    const meta = getResonatorById(build.resonatorId)
    const report = evaluateResonatorBuild(build, activeProfile.echoInventory, meta)
    return { meta, build, report }
  }, [activeProfile, selectedResonatorId])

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
    if (window.solisApi) {
      const res = await window.solisApi.savePngDataUrl(
        dataUrl,
        `WuWaTools_Summary_${uidTag}_2x.png`
      )
      if (res.success) pushToast('success', res.message)
    } else {
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = `WuWaTools_Summary_${uidTag}_2x.png`
      a.click()
      pushToast('success', '已下载 2× 高清长图')
    }
  }

  const handleCopyImage = async () => {
    const dataUrl = await generate2xPng()
    if (!dataUrl) return
    if (window.solisApi) {
      await window.solisApi.copyPngToClipboard(dataUrl)
      pushToast('success', '已将 2× 高清长图复制到系统剪贴板')
    } else {
      pushToast('info', '请在桌面端使用一键复制到系统剪贴板功能')
    }
  }

  const isLight = posterTheme === 'light'
  const recentFiveStars = analytics.banners['1'].fiveStars.slice(-12).reverse()

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] shadow-2xl"
          >
            {/* 头部工具条 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--solis-border-subtle)] px-5 py-3.5">
              <div>
                <div className="font-mono-num text-[10px] tracking-[0.18em] text-[var(--solis-accent)]">
                  EXPORT CENTER // 2× HD POSTER & OPEN FORMATS
                </div>
                <h2 className="text-base font-bold">2× 高清分享长图与多格式数据导出</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  onClick={() => setPosterTheme(isLight ? 'dark' : 'light')}
                  className="rounded border border-[var(--solis-border-subtle)] px-2.5 py-1 hover:border-[var(--solis-accent)]"
                >
                  海报风格：{isLight ? '晨曦浅色' : '终端深色'}
                </button>
                <button
                  onClick={() => setMaskUid((v) => !v)}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1 ${
                    maskUid
                      ? 'border-[var(--solis-secondary)] bg-teal-500/15 text-teal-300'
                      : 'border-[var(--solis-border-subtle)] text-[var(--solis-text-muted)]'
                  }`}
                >
                  {maskUid ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {maskUid ? 'UID 已打码' : '显示原 UID'}
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 预览区 */}
            <div className="min-h-0 flex-1 overflow-y-auto bg-black/30 p-5">
              <div
                ref={posterRef}
                className="mx-auto w-full max-w-[680px] rounded-xl border p-6 shadow-2xl"
                style={{
                  background: isLight
                    ? 'linear-gradient(155deg, #ffffff 0%, #f1f5f9 100%)'
                    : 'linear-gradient(155deg, #0d111a 0%, #161b28 60%, #0b0d12 100%)',
                  borderColor: isLight ? 'rgba(217,119,6,0.3)' : 'rgba(234,179,8,0.35)',
                  color: isLight ? '#0f172a' : '#f1f5f9'
                }}
              >
                <div className="flex items-start justify-between border-b pb-4" style={{ borderColor: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.15)' }}>
                  <div>
                    <div className="font-mono-num text-[10px] tracking-[0.22em]" style={{ color: isLight ? '#d97706' : '#eab308' }}>
                      WUWATOOLS // SOLIS FREQUENCY REPORT
                    </div>
                    <h3 className="mt-1 text-xl font-black">鸣潮工坊 · 漂泊者频率总结</h3>
                    <div className="mt-1 font-mono-num text-xs opacity-75">
                      UID {activeProfile ? maskUidDisplay(activeProfile.uid, maskUid) : '---'} ·{' '}
                      {activeProfile?.region === 'global' ? '国际服' : '国服'} · 生成于{' '}
                      {new Date().toLocaleDateString()}
                    </div>
                  </div>
                  <div
                    className="rounded-lg px-3 py-1.5 text-center font-mono-num"
                    style={{
                      backgroundColor: isLight ? 'rgba(217,119,6,0.12)' : 'rgba(234,179,8,0.16)',
                      color: isLight ? '#b45309' : '#facc15'
                    }}
                  >
                    <div className="text-lg font-black">{analytics.luckRating}</div>
                    <div className="text-[9px] tracking-widest">LUCK TIER</div>
                  </div>
                </div>

                {/* 4 核心统计 */}
                <div className="mt-4 grid grid-cols-4 gap-2.5 text-center">
                  {[
                    { label: '总唤取抽数', val: analytics.totalPulls },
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
                      className="rounded-lg p-3"
                      style={{
                        backgroundColor: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)'
                      }}
                    >
                      <div className="text-[10px] opacity-65">{s.label}</div>
                      <div className="font-mono-num mt-1 text-lg font-extrabold">{s.val}</div>
                    </div>
                  ))}
                </div>

                {/* 近期角色活动出金胶囊 */}
                <div className="mt-4">
                  <div className="mb-2 font-mono-num text-[10px] tracking-widest opacity-65">
                    RECENT 5★ LIMITED RESONATORS
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentFiveStars.map((f, i) => (
                      <span
                        key={i}
                        className="rounded px-2 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: `${PITY_TIER_META[f.tier].color}22`,
                          color: isLight ? '#0f172a' : '#f8fafc',
                          border: `1px solid ${PITY_TIER_META[f.tier].color}66`
                        }}
                      >
                        {f.record.name}{' '}
                        <b style={{ color: PITY_TIER_META[f.tier].color }}>{f.pity}</b>
                      </span>
                    ))}
                  </div>
                </div>

                {/* 声骸毕业代表 */}
                {featuredBuildSummary && (
                  <div
                    className="mt-4 flex items-center justify-between rounded-lg p-3.5"
                    style={{
                      backgroundColor: isLight ? 'rgba(13,148,136,0.08)' : 'rgba(45,212,191,0.09)',
                      border: `1px solid ${isLight ? 'rgba(13,148,136,0.25)' : 'rgba(45,212,191,0.28)'}`
                    }}
                  >
                    <div className="flex items-center gap-3">
                      {(() => {
                        const vis = resolveResonatorVisual(
                          featuredBuildSummary.build.resonatorId,
                          resonatorArtMap,
                          skinEnabledMap
                        )
                        return vis.avatarSrc ? (
                          <img
                            src={vis.avatarSrc}
                            alt={featuredBuildSummary.meta?.name}
                            className="h-14 w-14 shrink-0 rounded-lg border border-teal-400/40 object-cover object-top"
                          />
                        ) : null
                      })()}
                      <div>
                        <div className="font-mono-num text-[10px] tracking-widest opacity-70">
                          FEATURED ECHO RATING // 5× LV.25
                        </div>
                        <div className="mt-0.5 text-sm font-bold">
                          {featuredBuildSummary.meta?.name} · {featuredBuildSummary.build.resonanceChain} 链 ·{' '}
                          {featuredBuildSummary.build.weaponName}
                        </div>
                        <div className="font-mono-num text-[11px] opacity-75">
                          双暴 {featuredBuildSummary.report.totalCritRate}% /{' '}
                          {featuredBuildSummary.report.totalCritDmg}% · 充能{' '}
                          {featuredBuildSummary.report.totalEnergyRegen}%
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-2xl font-black" style={{ color: isLight ? '#0f766e' : '#2dd4bf' }}>
                        {featuredBuildSummary.report.totalScore.toFixed(1)}
                      </div>
                      <div className="text-[11px] font-bold">
                        {featuredBuildSummary.report.gradeTitle} ({featuredBuildSummary.report.graduationPercent}%)
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between border-t pt-2.5 font-mono-num text-[10px] opacity-50" style={{ borderColor: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.15)' }}>
                  <span>LOCAL-FIRST DESKTOP TERMINAL · ZERO CLOUD UPLOAD</span>
                  <span>WuWaTools v0.6.0-beta</span>
                </div>
              </div>
            </div>

            {/* 底部导出按钮栏 */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--solis-border-subtle)] px-5 py-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 flex items-center gap-1 text-[var(--solis-text-muted)]">
                  <FileJson className="h-3.5 w-3.5" /> 导出数据：
                </span>
                {(
                  [
                    { id: 'wwgf', label: 'WWGF' },
                    { id: 'uigf_v4', label: 'UIGF v4' },
                    { id: 'json', label: '原生 JSON' },
                    { id: 'csv', label: 'CSV 表格' }
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    onClick={() => void exportGacha(fmt.id)}
                    className="flex items-center gap-1 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)] px-2.5 py-1 hover:border-[var(--solis-accent)]"
                  >
                    <Download className="h-3 w-3" /> {fmt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={rendering}
                  onClick={() => void handleCopyImage()}
                  className="flex items-center gap-1.5 rounded border border-[var(--solis-border)] px-3.5 py-1.5 font-semibold text-[var(--solis-accent)] hover:bg-[var(--solis-accent-soft)] disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" /> 复制到剪贴板
                </button>
                <button
                  disabled={rendering}
                  onClick={() => void handleSave2x()}
                  className="solis-btn flex items-center gap-1.5 bg-[var(--solis-accent)] px-4 py-1.5 font-bold text-black disabled:opacity-50"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  {rendering ? '正在渲染 2×...' : '导出 2× 高清长图'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
