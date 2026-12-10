import fs from 'fs'
import path from 'path'
import type { ResonatorArtEntry, ResonatorArtMap } from '../../shared/types/domain'

interface StoredArtManifestEntry {
  resonatorId: string
  avatarFile?: string
  splashFile?: string
  artist?: string
  pixivId?: string
  sourceUrl?: string
  updatedAt: string
}

type StoredManifest = Record<string, StoredArtManifestEntry>

const MAX_IMAGE_BYTES = 12 * 1024 * 1024

/**
 * 解析用户输入为 Pixiv 作品 ID 或直链 URL
 */
export function parsePixivInput(input: string): { pixivId?: string; directUrl?: string } {
  const trimmed = input.trim()
  if (/^\d{6,12}$/.test(trimmed)) {
    return { pixivId: trimmed }
  }
  const illustMatch = trimmed.match(/pixiv\.net\/(?:[a-z]{2}\/)?artworks\/(\d+)/i)
  if (illustMatch?.[1]) {
    return { pixivId: illustMatch[1] }
  }
  const legacyMatch = trimmed.match(/illust_id=(\d+)/i)
  if (legacyMatch?.[1]) {
    return { pixivId: legacyMatch[1] }
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return { directUrl: trimmed }
  }
  return {}
}

function guessMimeFromExt(ext: string): string {
  const clean = ext.toLowerCase().replace('.', '')
  if (clean === 'jpg' || clean === 'jpeg') return 'image/jpeg'
  if (clean === 'webp') return 'image/webp'
  if (clean === 'gif') return 'image/gif'
  return 'image/png'
}

function guessExtFromMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg'
  if (lower.includes('webp')) return 'webp'
  if (lower.includes('gif')) return 'gif'
  return 'png'
}

/**
 * 本地角色立绘与头像持久化缓存（含 Pixiv 作品解析与 Referer 下载支持）
 * 所有已导入的立绘/美图均保存于本机 %APPDATA%/WuWaTools/SolisTerminalData/art-cache/，断网零延迟加载。
 */
export class LocalArtCache {
  private readonly cacheDir: string
  private readonly manifestPath: string

  constructor(baseDir: string) {
    this.cacheDir = path.join(baseDir, 'art-cache')
    this.manifestPath = path.join(this.cacheDir, 'manifest.json')
    fs.mkdirSync(this.cacheDir, { recursive: true })
  }

  private readManifest(): StoredManifest {
    try {
      if (!fs.existsSync(this.manifestPath)) return {}
      return JSON.parse(fs.readFileSync(this.manifestPath, 'utf-8')) as StoredManifest
    } catch {
      return {}
    }
  }

  private writeManifest(manifest: StoredManifest): void {
    fs.mkdirSync(this.cacheDir, { recursive: true })
    const tmp = `${this.manifestPath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2), 'utf-8')
    fs.renameSync(tmp, this.manifestPath)
  }

  private fileToDataUrl(fileName?: string): string | undefined {
    if (!fileName) return undefined
    const full = path.join(this.cacheDir, fileName)
    if (!fs.existsSync(full)) return undefined
    try {
      const mime = guessMimeFromExt(path.extname(fileName))
      const b64 = fs.readFileSync(full).toString('base64')
      return `data:${mime};base64,${b64}`
    } catch {
      return undefined
    }
  }

  getAllArt(): ResonatorArtMap {
    const manifest = this.readManifest()
    const result: ResonatorArtMap = {}
    for (const [id, entry] of Object.entries(manifest)) {
      result[id] = {
        resonatorId: id,
        avatarDataUrl: this.fileToDataUrl(entry.avatarFile),
        splashDataUrl: this.fileToDataUrl(entry.splashFile),
        artist: entry.artist,
        pixivId: entry.pixivId,
        sourceUrl: entry.sourceUrl,
        updatedAt: entry.updatedAt
      }
    }
    return result
  }

  saveLocalFile(params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    sourceFilePath: string
    artist?: string
  }): ResonatorArtEntry {
    const buf = fs.readFileSync(params.sourceFilePath)
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('图片体积超过 12MB 上限，请压缩后再导入。')
    }
    const ext = path.extname(params.sourceFilePath).slice(1).toLowerCase() || 'png'
    return this.storeBuffer({
      resonatorId: params.resonatorId,
      slot: params.slot,
      buffer: buf,
      ext,
      artist: params.artist ?? '本地图库',
      sourceUrl: params.sourceFilePath
    })
  }

  /**
   * 支持传入 Pixiv 作品链接/ID（自动解析作品原图与画师署名，附带 Pixiv Referer 下载）或任意 HTTPS 图片链接
   */
  async importFromPixivOrUrl(params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    input: string
  }): Promise<{ success: boolean; message: string; entry?: ResonatorArtEntry }> {
    const parsed = parsePixivInput(params.input)
    if (!parsed.pixivId && !parsed.directUrl) {
      return {
        success: false,
        message: '请输入有效的 Pixiv 作品链接 / 作品 ID（如 123456789）或直链图片 URL。'
      }
    }

    let imageUrl = parsed.directUrl ?? ''
    let artist: string | undefined
    let pixivId = parsed.pixivId
    let sourceUrl = params.input.trim()

    try {
      if (pixivId) {
        const metaResp = await fetch(`https://www.pixiv.net/ajax/illust/${pixivId}`, {
          headers: {
            Referer: 'https://www.pixiv.net/',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
          },
          signal: AbortSignal.timeout(15000)
        })
        if (!metaResp.ok) {
          return {
            success: false,
            message: `Pixiv 元数据请求失败 (HTTP ${metaResp.status})。若网络无法直连 Pixiv，可直接在浏览器保存图片后点击「从本地导入」。`
          }
        }
        const metaJson = (await metaResp.json()) as {
          error?: boolean
          message?: string
          body?: {
            userName?: string
            urls?: { regular?: string; original?: string; small?: string }
          }
        }
        if (metaJson.error || !metaJson.body?.urls) {
          return {
            success: false,
            message: metaJson.message || '未找到该 Pixiv 作品（可能为 R18/私密作品需登录或已删除）。'
          }
        }
        artist = metaJson.body.userName
        imageUrl =
          params.slot === 'splash'
            ? metaJson.body.urls.regular || metaJson.body.urls.original || ''
            : metaJson.body.urls.small || metaJson.body.urls.regular || ''
        sourceUrl = `https://www.pixiv.net/artworks/${pixivId}`
      }

      if (!imageUrl) {
        return { success: false, message: '未能解析出可下载的图片地址。' }
      }

      const isPixivHost = imageUrl.includes('pximg.net') || imageUrl.includes('pixiv.net')
      const imgResp = await fetch(imageUrl, {
        headers: {
          ...(isPixivHost ? { Referer: 'https://www.pixiv.net/' } : {}),
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        },
        signal: AbortSignal.timeout(20000)
      })

      if (!imgResp.ok) {
        return {
          success: false,
          message: `图片下载失败 (HTTP ${imgResp.status})，请检查网络或改用本地导入。`
        }
      }

      const contentType = imgResp.headers.get('content-type') ?? 'image/png'
      if (!contentType.startsWith('image/')) {
        return { success: false, message: '目标链接返回的不是有效的图片文件。' }
      }

      const arrBuf = await imgResp.arrayBuffer()
      if (arrBuf.byteLength > MAX_IMAGE_BYTES) {
        return { success: false, message: '远端图片超过 12MB 限制。' }
      }

      const ext = guessExtFromMime(contentType)
      const entry = this.storeBuffer({
        resonatorId: params.resonatorId,
        slot: params.slot,
        buffer: Buffer.from(arrBuf),
        ext,
        artist: artist || (isPixivHost ? 'Pixiv 画师' : '网络美图'),
        pixivId,
        sourceUrl
      })

      return {
        success: true,
        message: `已下载并离线缓存${params.slot === 'splash' ? '全身立绘' : '角色头像'}${artist ? `（画师：${artist}）` : ''}！`,
        entry
      }
    } catch (err) {
      return {
        success: false,
        message: `拉取失败：${err instanceof Error ? err.message : String(err)}（如当前网络无法直连 Pixiv，可点击「选择本地图片」直接导入已保存美图）`
      }
    }
  }

  clearArt(resonatorId: string, slot?: 'avatar' | 'splash'): ResonatorArtMap {
    const manifest = this.readManifest()
    const entry = manifest[resonatorId]
    if (!entry) return this.getAllArt()

    const removeFile = (f?: string) => {
      if (!f) return
      const p = path.join(this.cacheDir, f)
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p)
      } catch {
        // ignore
      }
    }

    if (!slot || slot === 'avatar') {
      removeFile(entry.avatarFile)
      delete entry.avatarFile
    }
    if (!slot || slot === 'splash') {
      removeFile(entry.splashFile)
      delete entry.splashFile
    }

    if (!entry.avatarFile && !entry.splashFile) {
      delete manifest[resonatorId]
    } else {
      manifest[resonatorId] = entry
    }
    this.writeManifest(manifest)
    return this.getAllArt()
  }

  private storeBuffer(params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    buffer: Buffer
    ext: string
    artist?: string
    pixivId?: string
    sourceUrl?: string
  }): ResonatorArtEntry {
    const safeId = params.resonatorId.replace(/[^a-zA-Z0-9_-]/g, '')
    const fileName = `${safeId}_${params.slot}.${params.ext}`
    const targetPath = path.join(this.cacheDir, fileName)
    fs.writeFileSync(targetPath, params.buffer)

    const manifest = this.readManifest()
    const prev = manifest[safeId] ?? { resonatorId: safeId, updatedAt: new Date().toISOString() }
    const next: StoredArtManifestEntry = {
      ...prev,
      ...(params.slot === 'avatar' ? { avatarFile: fileName } : { splashFile: fileName }),
      artist: params.artist ?? prev.artist,
      pixivId: params.pixivId ?? prev.pixivId,
      sourceUrl: params.sourceUrl ?? prev.sourceUrl,
      updatedAt: new Date().toISOString()
    }
    manifest[safeId] = next
    this.writeManifest(manifest)

    return {
      resonatorId: safeId,
      avatarDataUrl: this.fileToDataUrl(next.avatarFile),
      splashDataUrl: this.fileToDataUrl(next.splashFile),
      artist: next.artist,
      pixivId: next.pixivId,
      sourceUrl: next.sourceUrl,
      updatedAt: next.updatedAt
    }
  }
}
