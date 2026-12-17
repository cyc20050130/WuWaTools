import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, FolderOpen, ImagePlus, Link2, Loader2, Search, Sparkles, Trash2 } from 'lucide-react'
import { ModalShell } from './ModalShell'
import { CinnabarSeal, ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { OFFICIAL_ALT_SKINS, getPixivSearchUrl, resolveResonatorVisual } from '@renderer/components/wuwa/resonatorArt'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { ELEMENT_LABELS, RESONATOR_CATALOG, getResonatorById } from '@shared/data/wuwaCatalog'

const PIXIV_BTNS: { style: 'allure' | 'popular' | 'latest'; label: string; cls: string }[] = [
  { style: 'allure', label: '泳装 / 礼服', cls: 'ww-btn ww-btn--seal font-bold' },
  { style: 'popular', label: '高人气美图', cls: 'ww-btn ww-btn--primary font-bold' },
  { style: 'latest', label: '最新作品', cls: 'ww-btn ww-btn--ghost border-sky-500/45 text-sky-500 hover:bg-sky-500/15' }
]

export function ArtGalleryModal() {
  const open = useSolisStore((s) => s.artGalleryModalOpen)
  const resonatorId = useSolisStore((s) => s.artGalleryResonatorId)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const setArtGallery = useSolisStore((s) => s.setArtGalleryModal)
  const setFocusResonatorId = useSolisStore((s) => s.setFocusResonatorId)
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
  const [splashErr, setSplashErr] = useState(false)

  void catalogRevision
  const meta = getResonatorById(resonatorId) ?? RESONATOR_CATALOG[0]
  const elem = ELEMENT_LABELS[meta.element]
  const visual = resolveResonatorVisual(meta.id, customArtMap, skinEnabledMap)

  useEffect(() => {
    setSplashErr(false)
  }, [meta.id, visual.splashSrc])

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return q ? RESONATOR_CATALOG.filter((r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) : RESONATOR_CATALOG
  }, [searchQuery, catalogRevision])

  const openPixiv = (style: 'popular' | 'allure' | 'latest') => {
    const url = getPixivSearchUrl(meta.id, style)
    if (window.solisApi) void window.solisApi.openExternalUrl(url)
    else window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleImportPixiv = async () => {
    if (!pixivInput.trim() || loading) return
    setLoading(true)
    const ok = await importArtFromPixivOrUrl({ resonatorId: meta.id, slot, input: pixivInput.trim() })
    setLoading(false)
    if (ok) setPixivInput('')
  }

  return (
    <ModalShell
      open={open}
      onClose={() => setArtGallery(false)}
      hud
      seal="画廊"
      icon={<Sparkles className="h-4 w-4" />}
      title="角色立绘与皮肤画廊"
      subtitle="官方典藏皮肤切换 · Pixiv 作品直抓 · 本机离线缓存"
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-6"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="md:col-span-5">
          <div
            className="ww-panel ww-panel--flat relative aspect-[3/4] w-full overflow-hidden"
            style={{
              background: `radial-gradient(circle at 50% 36%, ${elem?.color ?? meta.accentColor}38 0%, rgba(11,13,18,0.95) 76%)`
            }}
          >
            <div className="absolute left-3 top-3 z-10">
              {visual.altSkin?.active && !visual.isCustom ? (
                <CinnabarSeal>{`${visual.altSkin.tag} · ${visual.altSkin.skinName}`}</CinnabarSeal>
              ) : (
                <span
                  className={`ww-chip text-[10px] font-bold backdrop-blur-md ${
                    visual.isCustom ? 'border-teal-400/50 text-teal-200' : 'text-white/85'
                  }`}
                >
                  {visual.isCustom ? '自定义缓存' : '官方原画'}
                </span>
              )}
            </div>
            {visual.splashSrc && !splashErr ? (
              <img
                src={visual.splashSrc}
                alt={meta.name}
                onError={() => setSplashErr(true)}
                className={`h-full w-full ${
                  visual.isTransparentCutout
                    ? 'object-contain object-bottom pt-3 drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]'
                    : 'object-cover object-top'
                }`}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-4 text-center text-[#ece6d8]">
                <ElementSigil element={meta.element} className="h-14 w-14 opacity-70" />
                <div className="ww-title mt-3 text-sm font-bold">{meta.name}</div>
                <div className="mt-1 text-[11px] text-[#a9a397]">可在右侧从 Pixiv 或本地导入立绘</div>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/90 via-black/45 to-transparent p-3.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-black"
                  style={{ backgroundColor: elem?.color }}
                >
                  <ElementSigil element={meta.element} className="h-3 w-3" />
                  {elem?.label}
                </span>
                <span className="ww-title text-sm font-black text-white">{meta.name}</span>
              </div>
              {visual.artist && (
                <span className="ww-num text-[10px] text-white/75">
                  {visual.pixivId ? `Pixiv #${visual.pixivId}` : visual.artist}
                </span>
              )}
            </div>
          </div>

          {visual.altSkin && !visual.isCustom && (
            <button
              type="button"
              onClick={() => toggleResonatorSkin(meta.id)}
              className="ww-btn ww-btn--seal mt-2.5 flex w-full items-center justify-center py-1.5 text-xs font-bold"
            >
              {visual.altSkin.active ? '切换回默认原画' : `切换官方皮肤：${visual.altSkin.skinName}`}
            </button>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setFocusResonatorId(meta.id)
                pushToast('success', `已将「${meta.name}」设为背景立绘与主题色`)
              }}
              className="ww-btn ww-btn--ghost flex items-center justify-center gap-1 border-[rgba(var(--ww-element-rgb),0.4)] py-1.5 text-xs font-semibold text-[var(--ww-element)]"
            >
              <Sparkles className="h-3.5 w-3.5" /> 设为背景立绘
            </button>
            {visual.splashSrc && (
              <button
                type="button"
                onClick={() => {
                  void updateAppearance({ wallpaperDataUrl: visual.splashSrc! })
                  pushToast('success', `已将「${meta.name}」设为背景壁纸`)
                }}
                className="ww-btn ww-btn--ghost flex items-center justify-center gap-1 py-1.5 text-xs font-semibold"
              >
                设为终端壁纸
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-3.5 text-xs md:col-span-7">
          <div className="space-y-3.5">
            <div className="ww-panel ww-panel--flat p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ww-paper-faint)]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="筛选共鸣者..."
                    className="w-full rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 py-1 pl-8 pr-2.5 text-xs text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                  />
                </div>
                <div className="grid shrink-0 grid-cols-2 gap-1 rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 p-0.5">
                  {(
                    [
                      ['splash', '全身立绘'],
                      ['avatar', '头像']
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setSlot(id)}
                      className={`rounded px-2.5 py-1 font-semibold transition ${
                        slot === id ? 'bg-[var(--ww-element)] text-[var(--ww-ink-0)]' : 'text-[var(--ww-paper-dim)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid max-h-32 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-4">
                {filtered.map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    onClick={() => setArtGallery(true, r.id)}
                    className={`flex items-center justify-between rounded-md border px-2 py-1.5 text-left transition ${
                      r.id === meta.id
                        ? 'border-[var(--ww-element)] bg-[rgba(var(--ww-element-rgb),0.14)] font-bold text-[var(--ww-paper)]'
                        : 'border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/65 text-[var(--ww-paper-dim)] hover:border-[rgba(var(--ww-element-rgb),0.4)] hover:text-[var(--ww-paper)]'
                    }`}
                  >
                    <span className="truncate">{r.name}</span>
                    <span className="ml-1 flex shrink-0 items-center gap-0.5">
                      {OFFICIAL_ALT_SKINS[r.id] && <span title="含官方典藏皮肤" className="h-1.5 w-1.5 rounded-full bg-[var(--ww-gold)]" />}
                      {customArtMap[r.id] && <span title="已自定义缓存" className="h-1.5 w-1.5 rounded-full bg-[var(--solis-secondary)]" />}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="ww-panel ww-panel--flat border-sky-500/30 p-3.5">
              <div className="font-bold text-[var(--ww-element)]">Pixiv 精准找图 · {meta.name}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {PIXIV_BTNS.map((b) => (
                  <button type="button" key={b.style} onClick={() => openPixiv(b.style)} className={`flex items-center gap-1 px-3 py-1.5 text-xs ${b.cls}`}>
                    <ExternalLink className="h-3.5 w-3.5" /> {b.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ww-panel ww-panel--flat space-y-2 p-3.5">
              <div className="flex items-center gap-1.5 font-bold text-[var(--ww-element)]">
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
                  className="ww-num min-w-0 flex-1 rounded-md border border-[var(--ww-panel-border)] bg-[var(--ww-ink-0)]/80 px-2.5 py-1.5 text-[var(--ww-paper)] outline-none focus:border-[var(--ww-element)]"
                />
                <button
                  type="button"
                  disabled={loading || !pixivInput.trim()}
                  onClick={() => void handleImportPixiv()}
                  className="ww-btn ww-btn--primary flex shrink-0 items-center gap-1 px-3.5 py-1.5 font-bold disabled:opacity-45"
                >
                  {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                  {loading ? '抓取中...' : '抓取缓存'}
                </button>
              </div>
            </div>

            <div className="ww-panel ww-panel--flat flex items-center justify-between p-3.5">
              <div>
                <div className="font-bold text-[var(--ww-paper)]">导入本机图片</div>
                <div className="mt-0.5 text-[11px] text-[var(--ww-paper-dim)]">PNG / JPG / WEBP（上限 12MB），离线缓存</div>
              </div>
              <button
                type="button"
                onClick={() => void pickLocalCharacterArt({ resonatorId: meta.id, slot })}
                className="ww-btn ww-btn--ghost flex shrink-0 items-center gap-1.5 border-[rgba(var(--ww-element-rgb),0.4)] px-3 py-1.5 font-semibold text-[var(--solis-secondary)]"
              >
                <FolderOpen className="h-3.5 w-3.5" /> 选择图片
              </button>
            </div>
          </div>

          {visual.isCustom && (
            <div className="pt-2">
              <div className="ww-brush-divider mb-3" />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void clearResonatorArt(meta.id, slot)}
                  className="ww-btn ww-btn--ghost flex items-center gap-1 border-rose-500/40 px-3 py-1.5 text-[var(--ww-seal-text)] hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" /> 恢复内置{slot === 'splash' ? '立绘' : '头像'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  )
}
