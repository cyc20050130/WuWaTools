import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'
import { fetchWithTimeout, isTimeoutError } from './http'

export interface GitHubReleaseInfo {
  checked: boolean
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  releaseName?: string
  releaseUrl?: string
  downloadUrl?: string
  assetName?: string
  assetSize?: number
  publishedAt?: string
  notes?: string
  repoSlug: string
  error?: string
}

export interface UpdateDownloadProgress {
  percent: number
  transferred: number
  total: number
  status: 'downloading' | 'launching' | 'error'
  message?: string
}

type RawRelease = {
  tag_name?: string
  name?: string
  html_url?: string
  published_at?: string
  body?: string
  draft?: boolean
  assets?: { name?: string; size?: number; browser_download_url?: string }[]
}

function parseSemver(v: string): { core: number[]; pre: string[] } {
  const noBuild = v.trim().replace(/^v/i, '').split('+')[0]
  const dashIdx = noBuild.indexOf('-')
  const coreStr = dashIdx >= 0 ? noBuild.slice(0, dashIdx) : noBuild
  const preStr = dashIdx >= 0 ? noBuild.slice(dashIdx + 1) : ''
  return {
    core: coreStr.split('.').map((n) => parseInt(n, 10) || 0),
    pre: preStr ? preStr.split('.') : []
  }
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest)
  const b = parseSemver(current)
  for (let i = 0; i < Math.max(a.core.length, b.core.length); i++) {
    const av = a.core[i] ?? 0
    const bv = b.core[i] ?? 0
    if (av !== bv) return av > bv
  }
  if (a.pre.length === 0 && b.pre.length === 0) return false
  if (a.pre.length === 0) return true
  if (b.pre.length === 0) return false
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const ap = a.pre[i]
    const bp = b.pre[i]
    if (ap === undefined) return false
    if (bp === undefined) return true
    if (ap === bp) continue
    const an = /^\d+$/.test(ap) ? Number(ap) : null
    const bn = /^\d+$/.test(bp) ? Number(bp) : null
    if (an !== null && bn !== null) return an > bn
    if (an !== null) return false
    if (bn !== null) return true
    return ap > bp
  }
  return false
}

const GH_HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'WuWaTools-Desktop' }
const pickExe = (r: RawRelease) => r.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'))

export class GitHubUpdateConnector {
  constructor(
    private readonly currentVersion: string,
    private repoSlug: string
  ) {}

  setRepoSlug(slug: string): void {
    this.repoSlug = slug
  }

  private baseFail(error: string): GitHubReleaseInfo {
    return {
      checked: false,
      hasUpdate: false,
      currentVersion: this.currentVersion,
      latestVersion: this.currentVersion,
      repoSlug: this.repoSlug,
      releaseUrl: this.repoSlug ? `https://github.com/${this.repoSlug}/releases` : undefined,
      error
    }
  }

  private toInfo(data: RawRelease): GitHubReleaseInfo {
    const latestVersion = (data.tag_name || this.currentVersion).replace(/^v/i, '')
    const exe = pickExe(data)
    return {
      checked: true,
      hasUpdate: isNewerVersion(latestVersion, this.currentVersion),
      currentVersion: this.currentVersion,
      latestVersion,
      releaseName: data.name || data.tag_name,
      releaseUrl: data.html_url || `https://github.com/${this.repoSlug}/releases`,
      downloadUrl: exe?.browser_download_url || data.html_url,
      assetName: exe?.name,
      assetSize: exe?.size,
      publishedAt: data.published_at,
      notes: data.body?.slice(0, 600),
      repoSlug: this.repoSlug
    }
  }

  private async fetchFallbackRelease(): Promise<RawRelease | null> {
    const r = await fetchWithTimeout(
      `https://api.github.com/repos/${this.repoSlug}/releases?per_page=5`,
      { headers: GH_HEADERS, redirect: 'follow' },
      15000,
      true
    )
    if (!r.ok) return null
    const list = (await r.json()) as RawRelease[]
    const pub = Array.isArray(list) ? list.filter((x) => !x.draft) : []
    return pub.find((x) => Boolean(pickExe(x))) ?? pub[0] ?? null
  }

  async checkForUpdates(): Promise<GitHubReleaseInfo> {
    if (!this.repoSlug?.includes('/')) return this.baseFail('尚未配置 GitHub 仓库地址。')
    try {
      const resp = await fetchWithTimeout(
        `https://api.github.com/repos/${this.repoSlug}/releases/latest`,
        { headers: GH_HEADERS, redirect: 'follow' },
        15000,
        true
      )
      if (resp.status === 404) {
        const fb = await this.fetchFallbackRelease()
        return fb
          ? this.toInfo(fb)
          : { ...this.baseFail(''), checked: true, error: undefined, notes: '仓库尚未发布正式 Release，当前已是最新版本。' }
      }
      if (resp.status === 403 || resp.status === 429) {
        const limited = resp.headers.get('x-ratelimit-remaining') === '0' || resp.status === 429
        return this.baseFail(limited ? 'GitHub API 访问频率受限，请稍后再试或直接打开发布页查看。' : `GitHub API 拒绝访问 (HTTP ${resp.status})。`)
      }
      if (!resp.ok) return this.baseFail(`GitHub 服务器返回异常 (HTTP ${resp.status})，请稍后重试。`)
      const data = (await resp.json()) as RawRelease
      if (!pickExe(data)) {
        const fb = await this.fetchFallbackRelease()
        if (fb && pickExe(fb)) return this.toInfo(fb)
      }
      return this.toInfo(data)
    } catch (err) {
      return this.baseFail(
        isTimeoutError(err)
          ? '连接 GitHub 超时，请检查网络或代理设置后重试。'
          : '无法连接 GitHub 服务器，请检查网络或代理设置。'
      )
    }
  }

  async downloadAndInstallUpdate(
    downloadUrl: string,
    assetName: string,
    onProgress?: (p: UpdateDownloadProgress) => void,
    options?: { tempDir?: string; onLaunch?: () => void }
  ): Promise<{ success: boolean; filePath?: string; message: string }> {
    const cleanUrl = downloadUrl.trim()
    if (!/^https:\/\//i.test(cleanUrl)) {
      const message = '无效的更新下载地址（仅支持 HTTPS）。'
      onProgress?.({ percent: 0, transferred: 0, total: 0, status: 'error', message })
      return { success: false, message }
    }
    const safeName = path.basename(assetName.trim() || 'WuWaTools-Update.exe').replace(/[<>:"/\\|?*]/g, '_')
    if (!safeName.toLowerCase().endsWith('.exe')) {
      const message = '安装包格式不受支持，请前往 GitHub Releases 页面手动下载。'
      onProgress?.({ percent: 0, transferred: 0, total: 0, status: 'error', message })
      return { success: false, message }
    }

    const destPath = path.join(options?.tempDir || os.tmpdir(), safeName)
    let stream: fs.WriteStream | null = null
    try {
      onProgress?.({ percent: 0, transferred: 0, total: 0, status: 'downloading', message: '正在连接 GitHub 下载节点...' })
      const resp = await fetchWithTimeout(
        cleanUrl,
        { headers: { 'User-Agent': 'WuWaTools-Desktop', Accept: 'application/octet-stream' }, redirect: 'follow' },
        10 * 60 * 1000,
        true
      )
      if (!resp.ok || !resp.body) throw new Error(`下载服务器响应异常 (HTTP ${resp.status})`)

      const total = Number(resp.headers.get('content-length') || 0)
      let transferred = 0
      let lastEmit = 0
      stream = fs.createWriteStream(destPath)
      const reader = resp.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        transferred += value.byteLength
        if (!stream.write(Buffer.from(value))) await new Promise<void>((r) => stream?.once('drain', r))
        const now = Date.now()
        if (now - lastEmit >= 120 || (total > 0 && transferred >= total)) {
          lastEmit = now
          const percent = total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0
          onProgress?.({ percent, transferred, total, status: 'downloading', message: total > 0 ? `正在下载更新包 (${percent}%)...` : '正在下载更新包...' })
        }
      }
      await new Promise<void>((resolve, reject) => {
        if (!stream) return resolve()
        stream.once('error', reject)
        stream.end(() => resolve())
      })
      stream = null

      onProgress?.({ percent: 100, transferred, total: total || transferred, status: 'launching', message: '下载完成，正在启动安装程序...' })
      spawn(destPath, [], { detached: true, stdio: 'ignore' }).unref()
      options?.onLaunch?.()
      return { success: true, filePath: destPath, message: '已启动新版安装程序，应用即将退出以完成更新。' }
    } catch (err) {
      try { stream?.destroy() } catch { /* ignore */ }
      try { fs.rmSync(destPath, { force: true }) } catch { /* ignore */ }
      const message = isTimeoutError(err)
        ? '下载更新包超时，请检查网络或代理设置后重试。'
        : `下载更新包失败：${err instanceof Error ? err.message : String(err)}`
      onProgress?.({ percent: 0, transferred: 0, total: 0, status: 'error', message })
      return { success: false, message }
    }
  }
}
