import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Link2,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { ElementSigil, HudCornerBrackets } from '@renderer/components/wuwa/WuWaEmblems'
import {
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
  const [loading, setLoading] = useState(false)

  const meta = getResonatorById(resonatorId) ?? RESONATOR_CATALOG[0]
  const elem = ELEMENT_LABELS[meta.element]
  const visual = resolveResonatorVisual(meta.id, customArtMap, skinEnabledMap)

  const openPixivTagSearch = (style: 'popular' | 'allure' | 'latest') => {
    const url = getPixivSearchUrl(meta.id, style)
    if (window.solisApi) {
      void window.solisApi.openExternalUrl(url)
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const handleImportPixiv = async () => {
    if (!pixivInput.trim()) return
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SOLIS_SPRINGS.snappy}
            onClick={(e) => e.stopPropagation()}
            className="solis-card relative w-full max-w-3xl border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-6 shadow-2xl"
          >
            <HudCornerBrackets />

            <div className="mb-4 flex items-center justify-between border-b border-[var(--solis-border-subtle)] pb-3">
              <div>
                <div className="font-mono-num text-[10px] tracking-[0.18em] text-[var(--solis-accent)]">
                  ART GALLERY // PIXIV & LOCAL CHARACTER ARCHIVE
                </div>
                <h2 className="text-base font-bold">
                  角色全身美图与头像管理 · 支持 Pixiv 作品直抓与本机离线缓存
                </h2>
              </div>
              <button
                onClick={() => setArtGallery(false)}
                className="rounded p-1.5 text-[var(--solis-text-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* 左侧：当前全身立绘大预览 */}
              <div className="md:col-span-5">
                <div
                  className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-[var(--solis-border)] bg-[var(--solis-bg)]"
                  style={{
                    background: `radial-gradient(circle at 50% 38%, ${elem?.color ?? meta.accentColor}38 0%, rgba(11,13,18,0.95) 75%)`
                  }}
                >
                  {visual.splashSrc ? (
                    <img
                      src={visual.splashSrc}
                      alt={meta.name}
                      className={`h-full w-full ${
                        visual.isTransparentCutout
                          ? 'object-contain object-bottom pt-2 drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)]'
                          : 'object-cover object-top'
                      }`}
                    />
                  ) : (
                    <div
                      className="flex h-full flex-col items-center justify-center p-4 text-center"
                      style={{
                        background: `radial-gradient(circle at 50% 35%, ${meta.accentColor}30, transparent 72%)`
                      }}
                    >
                      <ElementSigil element={meta.element} className="h-14 w-14 opacity-70" />
                      <div className="mt-3 text-sm font-bold">{meta.name}</div>
                      <div className="mt-1 text-[11px] text-[var(--solis-text-muted)]">
                        暂未配置全身立绘，可在右侧一键从 Pixiv 或本地导入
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
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded border border-amber-400/50 bg-amber-400/15 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400 hover:text-black"
                  >
                    {visual.altSkin.active
                      ? `当前：${visual.altSkin.skinName} (${visual.altSkin.tag}) · 切换回原皮`
                      : `切换官方皮肤：${visual.altSkin.skinName} (${visual.altSkin.tag})`}
                  </button>
                )}

                {visual.splashSrc && (
                  <button
                    onClick={() => {
                      void updateAppearance({ wallpaperDataUrl: visual.splashSrc! })
                      pushToast('success', `已将「${meta.name}」全身美图设为终端毛玻璃壁纸`)
                    }}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] py-1.5 text-xs font-semibold text-[var(--solis-accent)] hover:brightness-110"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> 设为终端毛玻璃背景壁纸
                  </button>
                )}
              </div>

              {/* 右侧：切换角色 + Pixiv 找图/抓取 + 本地导入 */}
              <div className="flex flex-col justify-between space-y-4 text-xs md:col-span-7">
                <div className="space-y-4">
                  {/* 选择共鸣者与槽位 */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--solis-text-muted)]">目标共鸣者</span>
                      <select
                        value={meta.id}
                        onChange={(e) => setArtGallery(true, e.target.value)}
                        className="w-full rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)] px-2.5 py-1.5 font-semibold"
                      >
                        {RESONATOR_CATALOG.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.rarity}★)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--solis-text-muted)]">应用槽位</span>
                      <div className="grid grid-cols-2 gap-1 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)] p-0.5">
                        <button
                          onClick={() => setSlot('splash')}
                          className={`rounded py-1 font-semibold ${
                            slot === 'splash'
                              ? 'bg-[var(--solis-accent)] text-black'
                              : 'text-[var(--solis-text-muted)]'
                          }`}
                        >
                          全身美图
                        </button>
                        <button
                          onClick={() => setSlot('avatar')}
                          className={`rounded py-1 font-semibold ${
                            slot === 'avatar'
                              ? 'bg-[var(--solis-accent)] text-black'
                              : 'text-[var(--solis-text-muted)]'
                          }`}
                        >
                          头像切图
                        </button>
                      </div>
                    </label>
                  </div>

                  {/* Step 1: 一键跳转 Pixiv 精准角色标签找图（支持高人气 / 泳装礼服魅惑风） */}
                  <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 p-3.5">
                    <div className="font-bold text-sky-300">
                      ① 在 Pixiv 检索【{meta.name}】原汁原味同人美图
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => openPixivTagSearch('allure')}
                        className="flex items-center gap-1 rounded bg-gradient-to-r from-rose-400 to-amber-400 px-3 py-1.5 font-bold text-black hover:brightness-110"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 泳装 / 礼服 / 魅惑风
                      </button>
                      <button
                        onClick={() => openPixivTagSearch('popular')}
                        className="flex items-center gap-1 rounded bg-sky-400 px-3 py-1.5 font-bold text-black hover:brightness-110"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 殿堂高人气美图
                      </button>
                      <button
                        onClick={() => openPixivTagSearch('latest')}
                        className="flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 最新作品
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] text-sky-100/80">
                      已自动匹配精准日/中文 Pixiv Tag。看中后复制作品链接或 ID 粘贴到下方，客户端会自动附带 Pixiv Referer 下载并永久缓存于本机！
                    </p>
                  </div>

                  {/* Step 2: 粘贴 Pixiv 作品链接 / ID / 直链抓取 */}
                  <div className="space-y-2 rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-3.5">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--solis-accent)]">
                      <Link2 className="h-3.5 w-3.5" /> ② 粘贴 Pixiv 作品链接 / ID 或任意图片 URL
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={pixivInput}
                        onChange={(e) => setPixivInput(e.target.value)}
                        placeholder="https://www.pixiv.net/artworks/123456789 或 123456789"
                        className="font-mono-num flex-1 rounded border border-[var(--solis-border-subtle)] bg-[var(--solis-bg-elevated)] px-2.5 py-1.5 outline-none focus:border-[var(--solis-accent)]"
                      />
                      <button
                        disabled={loading}
                        onClick={() => void handleImportPixiv()}
                        className="solis-btn flex items-center gap-1 bg-[var(--solis-accent)] px-3.5 py-1.5 font-bold text-black disabled:opacity-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {loading ? '抓取中...' : '抓取缓存'}
                      </button>
                    </div>
                  </div>

                  {/* Step 3: 本地高清图导入 */}
                  <div className="flex items-center justify-between rounded-lg border border-[var(--solis-border-subtle)] bg-[var(--solis-bg)]/60 p-3.5">
                    <div>
                      <div className="font-bold">③ 从本机直接导入已保存的 Pixiv / 官方立绘</div>
                      <div className="mt-0.5 text-[11px] text-[var(--solis-text-muted)]">
                        支持 PNG / JPG / WEBP（单张上限 12MB），永久留存本机离线读取
                      </div>
                    </div>
                    <button
                      onClick={() => void pickLocalCharacterArt({ resonatorId: meta.id, slot })}
                      className="flex shrink-0 items-center gap-1.5 rounded border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] px-3 py-1.5 font-semibold text-[var(--solis-secondary)] hover:bg-white/5"
                    >
                      <FolderOpen className="h-3.5 w-3.5" /> 选择本地图片
                    </button>
                  </div>
                </div>

                {visual.isCustom && (
                  <div className="flex justify-end border-t border-[var(--solis-border-subtle)] pt-3">
                    <button
                      onClick={() => void clearResonatorArt(meta.id, slot)}
                      className="flex items-center gap-1 rounded border border-rose-500/40 px-3 py-1.5 text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> 清除当前自定义{slot === 'splash' ? '全身立绘' : '头像'}（恢复内置图）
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
