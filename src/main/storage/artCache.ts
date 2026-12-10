import fs from 'fs'
import path from 'path'
import type { ResonatorArtEntry, ResonatorArtMap } from '../../shared/types/domain'
import { CHROME_UA, fetchWithTimeout } from '../connectors/http'

interface StoredArtManifestEntry {
  resonatorId: string; avatarFile?: string; splashFile?: string; artist?: string; pixivId?: string; sourceUrl?: string; updatedAt: string
}

const MAX_IMAGE_BYTES = 12 * 1024 * 1024
const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', png: 'image/png' }
const guessExt = (m: string) => m.includes('jpeg') || m.includes('jpg') ? 'jpg' : m.includes('webp') ? 'webp' : m.includes('gif') ? 'gif' : 'png'

export function parsePixivInput(input: string): { pixivId?: string; directUrl?: string } {
  const s = input.trim()
  if (/^\d{6,12}$/.test(s)) return { pixivId: s }
  const id = s.match(/pixiv\.net\/(?:[a-z]{2}\/)?artworks\/(\d+)/i)?.[1] ?? s.match(/illust_id=(\d+)/i)?.[1]
  return id ? { pixivId: id } : /^https?:\/\//i.test(s) ? { directUrl: s } : {}
}

export class LocalArtCache {
  private readonly cacheDir: string
  private readonly manifestPath: string
  private artMapCache: ResonatorArtMap | null = null

  constructor(baseDir: string) {
    this.cacheDir = path.join(baseDir, 'art-cache')
    this.manifestPath = path.join(this.cacheDir, 'manifest.json')
    fs.mkdirSync(this.cacheDir, { recursive: true })
  }

  private readManifest(): Record<string, StoredArtManifestEntry> {
    try { return fs.existsSync(this.manifestPath) ? JSON.parse(fs.readFileSync(this.manifestPath, 'utf-8')) : {} }
    catch { return {} }
  }

  private writeManifest(m: Record<string, StoredArtManifestEntry>): void {
    fs.mkdirSync(this.cacheDir, { recursive: true })
    const tmp = `${this.manifestPath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(m), 'utf-8')
    fs.renameSync(tmp, this.manifestPath)
    this.artMapCache = null
  }

  private fileToDataUrl(fileName?: string): string | undefined {
    if (!fileName) return undefined
    const full = path.join(this.cacheDir, fileName)
    if (!fs.existsSync(full)) return undefined
    try { return `data:${MIME_BY_EXT[path.extname(fileName).slice(1).toLowerCase()] ?? 'image/png'};base64,${fs.readFileSync(full).toString('base64')}` }
    catch { return undefined }
  }

  private toArtEntry = (id: string, e: StoredArtManifestEntry): ResonatorArtEntry => ({
    resonatorId: id, avatarDataUrl: this.fileToDataUrl(e.avatarFile), splashDataUrl: this.fileToDataUrl(e.splashFile),
    artist: e.artist, pixivId: e.pixivId, sourceUrl: e.sourceUrl, updatedAt: e.updatedAt
  })

  getAllArt(): ResonatorArtMap {
    if (this.artMapCache) return this.artMapCache
    const result: ResonatorArtMap = {}
    for (const [id, entry] of Object.entries(this.readManifest())) result[id] = this.toArtEntry(id, entry)
    return (this.artMapCache = result)
  }

  saveLocalFile(params: { resonatorId: string; slot: 'avatar' | 'splash'; sourceFilePath: string; artist?: string }): ResonatorArtEntry {
    const buffer = fs.readFileSync(params.sourceFilePath)
    if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error('图片体积超过 12MB 上限，请压缩后再导入。')
    return this.storeBuffer({ ...params, buffer, ext: path.extname(params.sourceFilePath).slice(1).toLowerCase() || 'png', artist: params.artist ?? '本地图库', sourceUrl: params.sourceFilePath })
  }

  async importFromPixivOrUrl(params: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }): Promise<{ success: boolean; message: string; entry?: ResonatorArtEntry }> {
    const parsed = parsePixivInput(params.input)
    if (!parsed.pixivId && !parsed.directUrl) return { success: false, message: '请输入有效的 Pixiv 作品链接 / ID 或直链图片 URL。' }
    let imageUrl = parsed.directUrl ?? ''
    let artist: string | undefined
    const pixivId = parsed.pixivId
    let sourceUrl = params.input.trim()
    try {
      if (pixivId) {
        const metaResp = await fetchWithTimeout(`https://www.pixiv.net/ajax/illust/${pixivId}`, { headers: { Referer: 'https://www.pixiv.net/', 'User-Agent': CHROME_UA } }, 15000, true)
        if (!metaResp.ok) return { success: false, message: `Pixiv 请求失败 (HTTP ${metaResp.status})，可改用本地导入。` }
        const meta = (await metaResp.json()) as { error?: boolean; message?: string; body?: { userName?: string; urls?: { regular?: string; original?: string; small?: string } } }
        if (meta.error || !meta.body?.urls) return { success: false, message: meta.message || '未找到该 Pixiv 作品（可能需登录或已删除）。' }
        artist = meta.body.userName
        imageUrl = params.slot === 'splash' ? meta.body.urls.regular || meta.body.urls.original || '' : meta.body.urls.small || meta.body.urls.regular || ''
        sourceUrl = `https://www.pixiv.net/artworks/${pixivId}`
      }
      if (!imageUrl) return { success: false, message: '未能解析出可下载的图片地址。' }
      const isPixiv = imageUrl.includes('pximg.net') || imageUrl.includes('pixiv.net')
      const imgResp = await fetchWithTimeout(imageUrl, { headers: { ...(isPixiv ? { Referer: 'https://www.pixiv.net/' } : {}), 'User-Agent': CHROME_UA } }, 20000, true)
      if (!imgResp.ok) return { success: false, message: `图片下载失败 (HTTP ${imgResp.status})。` }
      const contentType = imgResp.headers.get('content-type') ?? 'image/png'
      if (!contentType.startsWith('image/')) return { success: false, message: '目标链接不是有效图片。' }
      const arrBuf = await imgResp.arrayBuffer()
      if (arrBuf.byteLength > MAX_IMAGE_BYTES) return { success: false, message: '远端图片超过 12MB 限制。' }
      const entry = this.storeBuffer({ resonatorId: params.resonatorId, slot: params.slot, buffer: Buffer.from(arrBuf), ext: guessExt(contentType), artist: artist || (isPixiv ? 'Pixiv 画师' : '网络美图'), pixivId, sourceUrl })
      return { success: true, message: `已缓存${params.slot === 'splash' ? '全身立绘' : '头像'}${artist ? `（${artist}）` : ''}！`, entry }
    } catch (err) {
      return { success: false, message: `拉取失败：${err instanceof Error ? err.message : String(err)}` }
    }
  }

  clearArt(resonatorId: string, slot?: 'avatar' | 'splash'): ResonatorArtMap {
    const m = this.readManifest()
    const e = m[resonatorId]
    if (!e) return this.getAllArt()
    const rm = (f?: string) => { if (f) try { fs.rmSync(path.join(this.cacheDir, f), { force: true }) } catch { /* ignore */ } }
    if (!slot || slot === 'avatar') { rm(e.avatarFile); delete e.avatarFile }
    if (!slot || slot === 'splash') { rm(e.splashFile); delete e.splashFile }
    if (!e.avatarFile && !e.splashFile) delete m[resonatorId]; else m[resonatorId] = e
    this.writeManifest(m)
    return this.getAllArt()
  }

  private storeBuffer(params: { resonatorId: string; slot: 'avatar' | 'splash'; buffer: Buffer; ext: string; artist?: string; pixivId?: string; sourceUrl?: string }): ResonatorArtEntry {
    const safeId = params.resonatorId.replace(/[^a-zA-Z0-9_-]/g, '')
    const fileName = `${safeId}_${params.slot}.${params.ext}`
    fs.writeFileSync(path.join(this.cacheDir, fileName), params.buffer)
    const m = this.readManifest()
    const prev = m[safeId] ?? { resonatorId: safeId, updatedAt: new Date().toISOString() }
    const next: StoredArtManifestEntry = { ...prev, ...(params.slot === 'avatar' ? { avatarFile: fileName } : { splashFile: fileName }), artist: params.artist ?? prev.artist, pixivId: params.pixivId ?? prev.pixivId, sourceUrl: params.sourceUrl ?? prev.sourceUrl, updatedAt: new Date().toISOString() }
    m[safeId] = next
    this.writeManifest(m)
    return this.toArtEntry(safeId, next)
  }
}
