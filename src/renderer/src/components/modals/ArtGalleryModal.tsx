import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { ElementSigil, HudCornerBrackets } from '@renderer/components/wuwa/WuWaEmblems'
import {
  OFFICIAL_ALT_SKINS,
  getPixivSearchUrl,
  resolveResonatorVisual
} from '@renderer/components/wuwa/resonatorArt'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, getResonatorById } from '@shared/data/wuwaCatalog'

export function ArtGalleryModal() {
  const open = useSolisStore((s) => s.artGalleryModalOpen)
  const resonatorId = useSolisStore((s) => s.artGalleryResonatorId)
  const setArtGallery = useSolisStore((s) => s.setArtGalleryModal)
  const customArtMap = useSolisStore((s) => s.resonatorArtMap)
  const skinEnabledMap = useSolisStore((s) => s.skinEnabledMap)
  const toggleResonatorSkin = useSolisStore((s) => s.toggleResonatorSkin)
  const importArtFromPixivOrUrl = useSolisStore((s) => s.importArtFromPixivOrUrl)
  const pickLocalCharacterArt = useSolisStore((s) => s.pickLocalCharacterArt)
  const clearResonatorArt = useSolisStore((s) => s.clearResonatorArt)
  const updateAppearance = useSolisStore((s) => s.updateAppearance)
  const pushToast = useSolisStore((s) => s.pushToast)

  const [slot, setSlot] = useState<'splash' | 'avatar'>('splash')
  const [pixivInput, setPixivInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const meta = getResonatorById(resonatorId) ?? RESONATOR_CATALOG[0]
  const elem = ELEMENT_LABELS[meta.element]
  const visual = resolveResonatorVisual(meta.id, customArtMap, skinEnabledMap)

  const filteredResonators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return RESONATOR_CATALOG
    return RESONATOR_CATALOG.filter(
      (r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)
    )
  }, [searchQuery])

  const openPixivTagSearch = (style: 'popular' | 'allure' | 'latest') => {
    const url = getPixivSearchUrl(meta.id, style)
    if (window.solisApi) {
      void window.solisApi.openExternalUrl(url)
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const handleImportPixiv = async () => {
    if (!pixivInput.trim() || loading) return
    setLoading(true)
    const ok = await importArtFromPixivOrUrl({
      resonatorId: meta.id,
      slot,
      input: pixivInput.trim()
    })
    setLoading(false)
    if (ok) setPixivInput('')
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setArtGallery(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card relative max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-6 shadow-2xl"
          >
            <HudCornerBrackets />

            <div className="mb-4 flex items-center justify-between border-b border-[var(--solis-border-subtle)] pb-3">
              <div>
                <h2 className="text-base font-bold tracking-wide">角色立绘与皮肤画廊</h2>
                <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                  官方典藏皮肤切换 · Pixiv 作品直抓 · 本机离线缓存
                </div>
              </div>
              <button
                aria-label="关闭"
                onClick={() => setArtGallery(false)}
                className="rounded-lg p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10 hover:text-[var(--solis-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* 左侧：当前全身立绘大预览 */}
              <div className="md:col-span-5">
                <div
                  className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-[var(--solis-border)] bg-[var(--solis-bg)]"
                  style={{
                    background: `radial-gradient(circle at 50% 36%, ${elem?.color ?? meta.accentColor}38 0%, rgba(11,13,18,0.95) 76%)`
                  }}
                >
                  {/* 顶部官方皮肤 / 自定义徽标 */}
                  <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5">
                    {visual.isCustom ? (
                      <span className="rounded-full border border-teal-400/50 bg-teal-500/20 px-2.5 py-0.5 text-[10px] font-bold text-teal-200 backdrop-blur-md">
                        自定义缓存
                      </span>
                    ) : visual.altSkin?.active ? (
                      <span className="rounded-full border border-amber-400/50 bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 backdrop-blur-md">
                        {visual.altSkin.tag} · {visual.altSkin.skinName}
                      </span>
                    ) : (
                      <span className="rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur-md">
                        官方原画
                      </span>
                    )}
                  </div>

                  {visual.splashSrc ? (
                    <img
                      src={visual.splashSrc}
                      alt={meta.name}
                      className={`h-full w-full ${
                        visual.isTransparentCutout
                          ? 'object-contain object-bottom pt-3 drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]'
                          : 'object-cover object-top'
                      }`}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                      <ElementSigil element={meta.element} className="h-14 w-14 opacity-70" />
                      <div className="mt-3 text-sm font-bold">{meta.name}</div>
                      <div className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                        可在右侧从 Pixiv 或本地导入立绘
                      </div>
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-black"
                          style={{ backgroundColor: elem?.color }}
                        >
                          <ElementSigil element={meta.element} className="h-3 w-3" />
                          {elem?.label}
                        </span>
                        <span className="text-sm font-black text-white">{meta.name}</span>
                      </div>
                      {visual.artist && (
                        <span className="font-mono-num text-[10px] text-white/75">
                          {visual.pixivId ? `Pixiv #${visual.pixivId}` : visual.artist}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {visual.altSkin && !visual.isCustom && (
                  <button
                    onClick={() => toggleResonatorSkin(meta.id)}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400 hover:text-black"
                  >
                    {visual.altSkin.active
                      ? `切换回默认原画`
                      : `切换官方皮肤：${visual.altSkin.skinName}`}
                  </button>
                )}

                {visual.splashSrc && (
                  <button
                    onClick={() => {
                      void updateAppearance({ wallpaperDataUrl: visual.splashSrc! })
                      pushToast('success', `已将「${meta.name}」设为背景壁纸`)
                    }}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] py-1.5 text-xs font-semibold text-[var(--solis-accent)] hover:brightness-110"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> 设为终端壁纸
                  </button>
                )}
              </div>

              {/* 右侧：共鸣者卡片网格 + Pixiv 抓取 + 本地导入 */}
              <div className="flex flex-col justify-between space-y-3.5 text-xs md:col-span-7">
                <div className="space-y-3.5">
                  {/* 共鸣者快速选择网格 + 槽位切换 */}
                  <div className="rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--solis-text-dim)]" />
                        <input
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="筛选共鸣者..."
                          className="w-full rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] py-1 pl-8 pr-2.5 text-xs outline-none focus:border-[var(--solis-accent)]"
                        />
                      </div>
                      <div className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] p-0.5">
                        <button
                          onClick={() => setSlot('splash')}
                          className={`rounded-md px-2.5 py-1 font-semibold ${
                            slot === 'splash'
                              ? 'bg-[var(--solis-accent)] text-black'
                              : 'text-[var(--solis-text-muted)]'
                          }`}
                        >
                          全身立绘
                        </button>
                        <button
                          onClick={() => setSlot('avatar')}
                          className={`rounded-md px-2.5 py-1 font-semibold ${
                            slot === 'avatar'
                              ? 'bg-[var(--solis-accent)] text-black'
                              : 'text-[var(--solis-text-muted)]'
                          }`}
                        >
                          头像
                        </button>
                      </div>
                    </div>

                    <div className="grid max-h-32 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-4">
                      {filteredResonators.map((r) => {
                        const active = r.id === meta.id
                        const hasSkin = Boolean(OFFICIAL_ALT_SKINS[r.id])
                        const hasCustom = Boolean(customArtMap[r.id])
                        return (
                          <button
                            key={r.id}
                            onClick={() => setArtGallery(true, r.id)}
                            className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-left transition ${
                              active
                                ? 'border-[var(--solis-accent)] bg-[var(--solis-accent-soft)] font-bold text-[var(--solis-text)]'
                                : 'border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)]/70 text-[var(--solis-text-muted)] hover:border-[var(--solis-border)] hover:text-[var(--solis-text)]'
                            }`}
                          >
                            <span className="truncate">{r.name}</span>
                            <span className="ml-1 flex shrink-0 items-center gap-0.5">
                              {hasSkin && (
                                <span
                                  title="含官方典藏皮肤"
                                  className="h-1.5 w-1.5 rounded-full bg-amber-400"
                                />
                              )}
                              {hasCustom && (
                                <span
                                  title="已自定义缓存"
                                  className="h-1.5 w-1.5 rounded-full bg-teal-400"
                                />
                              )}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Pixiv 精准检索 */}
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5">
                    <div className="font-bold text-sky-300">
                      Pixiv 精准找图 · {meta.name}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => openPixivTagSearch('allure')}
                        className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-rose-400 to-amber-400 px-3 py-1.5 font-bold text-black hover:brightness-110"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 泳装 / 礼服
                      </button>
                      <button
                        onClick={() => openPixivTagSearch('popular')}
                        className="flex items-center gap-1 rounded-lg bg-sky-400 px-3 py-1.5 font-bold text-black hover:brightness-110"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 高人气美图
                      </button>
                      <button
                        onClick={() => openPixivTagSearch('latest')}
                        className="flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 最新作品
                      </button>
                    </div>
                  </div>

                  {/* Pixiv ID / URL 抓取 */}
                  <div className="space-y-2 rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--solis-accent)]">
                      <Link2 className="h-3.5 w-3.5" /> 粘贴 Pixiv 作品链接 / ID 或图片 URL
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={pixivInput}
                        onChange={(e) => setPixivInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleImportPixiv()
                        }}
                        placeholder="https://www.pixiv.net/artworks/123456789 或 123456789"
                        className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]"
                      />
                      <button
                        disabled={loading || !pixivInput.trim()}
                        onClick={() => void handleImportPixiv()}
                        className="solis-btn flex shrink-0 items-center gap-1 bg-[var(--solis-accent)] px-3.5 py-1.5 font-bold text-black disabled:opacity-45"
                      >
                        {loading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5" />
                        )}
                        {loading ? '抓取中...' : '抓取缓存'}
                      </button>
                    </div>
                  </div>

                  {/* 本地图片导入 */}
                  <div className="flex items-center justify-between rounded-xl border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/55 p-3.5">
                    <div>
                      <div className="font-bold">导入本机图片</div>
                      <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                        PNG / JPG / WEBP（上限 12MB），离线缓存
                      </div>
                    </div>
                    <button
                      onClick={() => void pickLocalCharacterArt({ resonatorId: meta.id, slot })}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] px-3 py-1.5 font-semibold text-[var(--solis-secondary)] hover:bg-white/5"
                    >
                      <FolderOpen className="h-3.5 w-3.5" /> 选择图片
                    </button>
                  </div>
                </div>

                {visual.isCustom && (
                  <div className="flex justify-end border-t border-[var(--solis-border-subtle)] pt-3">
                    <button
                      onClick={() => void clearResonatorArt(meta.id, slot)}
                      className="flex items-center gap-1 rounded-lg border border-rose-500/40 px-3 py-1.5 text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> 恢复内置{slot === 'splash' ? '立绘' : '头像'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
