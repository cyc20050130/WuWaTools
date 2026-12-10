import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'

type FetchLike = typeof fetch

/**
 * 优先使用 Electron 的 net.fetch（走 Chromium 原生网络栈，自动遵循 Windows 系统代理 / VPN / PAC 与系统根证书），
 * 在 Vitest / 纯 Node 环境下安全降级为 globalThis.fetch。
 */
function getSystemAwareFetch(): FetchLike {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { fetch?: FetchLike } }
    if (electron?.net && typeof electron.net.fetch === 'function') {
      return electron.net.fetch.bind(electron.net) as FetchLike
    }
  } catch {
    // fallback to global fetch outside Electron runtime
  }
  return globalThis.fetch
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)
  try {
    const fetcher = getSystemAwareFetch()
    return await fetcher(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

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

function normalizeSemver(v: string): number[] {
  const clean = v.trim().replace(/^v/i, '').split('-')[0]
  return clean.split('.').map((n) => parseInt(n, 10) || 0)
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = normalizeSemver(latest)
  const b = normalizeSemver(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    if (av !== bv) return av > bv
  }
  // 若主版本号相同，正式版大于 beta 预发布版
  const latestIsPre = latest.includes('-')
  const currentIsPre = current.includes('-')
  return !latestIsPre && currentIsPre
}

/**
 * 基于 GitHub Releases API 的免 Token 客户端更新检查器
 */
export class GitHubUpdateConnector {
  constructor(
    private readonly currentVersion: string,
    private repoSlug: string
  ) {}

  setRepoSlug(slug: string): void {
    this.repoSlug = slug
  }

  async checkForUpdates(): Promise<GitHubReleaseInfo> {
    if (!this.repoSlug || !this.repoSlug.includes('/')) {
      return {
        checked: false,
        hasUpdate: false,
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        repoSlug: this.repoSlug,
        error: '尚未配置 GitHub 仓库地址。'
      }
    }

    try {
      const ghHeaders = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'WuWaTools-Desktop'
      }

      type RawGitHubRelease = {
        tag_name?: string
        name?: string
        html_url?: string
        published_at?: string
        body?: string
        draft?: boolean
        assets?: { name?: string; size?: number; browser_download_url?: string }[]
      }

      const pickExeAsset = (r: RawGitHubRelease) =>
        r.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'))

      const buildInfo = (data: RawGitHubRelease): GitHubReleaseInfo => {
        const latestVersion = (data.tag_name || this.currentVersion).replace(/^v/i, '')
        const exeAsset = pickExeAsset(data)
        const hasUpdate = isNewerVersion(latestVersion, this.currentVersion)
        return {
          checked: true,
          hasUpdate,
          currentVersion: this.currentVersion,
          latestVersion,
          releaseName: data.name || data.tag_name,
          releaseUrl: data.html_url || `https://github.com/${this.repoSlug}/releases`,
          downloadUrl: exeAsset?.browser_download_url || data.html_url,
          assetName: exeAsset?.name,
          assetSize: exeAsset?.size,
          publishedAt: data.published_at,
          notes: data.body?.slice(0, 600),
          repoSlug: this.repoSlug
        }
      }

      const fetchFallbackRelease = async (): Promise<RawGitHubRelease | null> => {
        const listResp = await fetchWithTimeout(
          `https://api.github.com/repos/${this.repoSlug}/releases?per_page=5`,
          {
            headers: ghHeaders,
            redirect: 'follow'
          },
          15000
        )
        if (!listResp.ok) return null
        const list = (await listResp.json()) as RawGitHubRelease[]
        if (!Array.isArray(list)) return null
        const published = list.filter((r) => !r.draft)
        return published.find((r) => Boolean(pickExeAsset(r))) ?? published[0] ?? null
      }

      const resp = await fetchWithTimeout(
        `https://api.github.com/repos/${this.repoSlug}/releases/latest`,
        {
          headers: ghHeaders,
          redirect: 'follow'
        },
        15000
      )

      if (resp.status === 404) {
        const fallback = await fetchFallbackRelease()
        if (fallback) return buildInfo(fallback)
        return {
          checked: true,
          hasUpdate: false,
          currentVersion: this.currentVersion,
          latestVersion: this.currentVersion,
          repoSlug: this.repoSlug,
          releaseUrl: `https://github.com/${this.repoSlug}/releases`,
          notes: '仓库尚未发布正式 Release，当前已是最新版本。'
        }
      }

      if (resp.status === 403 || resp.status === 429) {
        const remaining = resp.headers.get('x-ratelimit-remaining')
        return {
          checked: false,
          hasUpdate: false,
          currentVersion: this.currentVersion,
          latestVersion: this.currentVersion,
          repoSlug: this.repoSlug,
          releaseUrl: `https://github.com/${this.repoSlug}/releases`,
          error:
            remaining === '0' || resp.status === 429
              ? 'GitHub API 访问频率受限，请稍后再试或直接打开发布页查看。'
              : `GitHub API 拒绝访问 (HTTP ${resp.status})，请稍后重试。`
        }
      }

      if (!resp.ok) {
        return {
          checked: false,
          hasUpdate: false,
          currentVersion: this.currentVersion,
          latestVersion: this.currentVersion,
          repoSlug: this.repoSlug,
          releaseUrl: `https://github.com/${this.repoSlug}/releases`,
          error: `GitHub 服务器返回异常 (HTTP ${resp.status})，请稍后重试。`
        }
      }

      const data = (await resp.json()) as RawGitHubRelease
      if (!pickExeAsset(data)) {
        const fallback = await fetchFallbackRelease()
        if (fallback && pickExeAsset(fallback)) {
          return buildInfo(fallback)
        }
      }

      return buildInfo(data)
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message))
      return {
        checked: false,
        hasUpdate: false,
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        repoSlug: this.repoSlug,
        releaseUrl: `https://github.com/${this.repoSlug}/releases`,
        error: isTimeout
          ? '连接 GitHub 超时，请检查网络或代理设置后重试。'
          : '无法连接 GitHub 服务器，请检查网络或代理设置。'
      }
    }
  }

  /**
   * 流式下载 GitHub Release .exe 安装包到临时目录，校验后以分离进程启动安装程序
   */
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

    const destDir = options?.tempDir || os.tmpdir()
    const destPath = path.join(destDir, safeName)
    let fileStream: fs.WriteStream | null = null

    try {
      onProgress?.({
        percent: 0,
        transferred: 0,
        total: 0,
        status: 'downloading',
        message: '正在连接 GitHub 下载节点...'
      })

      const resp = await fetchWithTimeout(
        cleanUrl,
        {
          headers: {
            'User-Agent': 'WuWaTools-Desktop',
            Accept: 'application/octet-stream'
          },
          redirect: 'follow'
        },
        10 * 60 * 1000
      )

      if (!resp.ok || !resp.body) {
        throw new Error(`下载服务器响应异常 (HTTP ${resp.status})`)
      }

      const total = Number(resp.headers.get('content-length') || 0)
      let transferred = 0
      let lastEmit = 0

      fileStream = fs.createWriteStream(destPath)
      const reader = resp.body.getReader()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue

        transferred += value.byteLength
        const canContinue = fileStream.write(Buffer.from(value))
        if (!canContinue) {
          await new Promise<void>((resolve) => fileStream?.once('drain', resolve))
        }

        const now = Date.now()
        if (now - lastEmit >= 120 || (total > 0 && transferred >= total)) {
          lastEmit = now
          const percent = total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0
          onProgress?.({
            percent,
            transferred,
            total,
            status: 'downloading',
            message: total > 0 ? `正在下载更新包 (${percent}%)...` : '正在下载更新包...'
          })
        }
      }

      await new Promise<void>((resolve, reject) => {
        if (!fileStream) return resolve()
        fileStream.once('error', reject)
        fileStream.end(() => resolve())
      })
      fileStream = null

      onProgress?.({
        percent: 100,
        transferred,
        total: total || transferred,
        status: 'launching',
        message: '下载完成，正在启动安装程序...'
      })

      const child = spawn(destPath, [], {
        detached: true,
        stdio: 'ignore'
      })
      child.unref()

      options?.onLaunch?.()
      return { success: true, filePath: destPath, message: '已启动新版安装程序，应用即将退出以完成更新。' }
    } catch (err) {
      if (fileStream) {
        try {
          fileStream.destroy()
        } catch {
          // ignore
        }
      }
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath)
      } catch {
        // ignore cleanup error
      }
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message))
      const message = isTimeout
        ? '下载更新包超时，请检查网络或代理设置后重试。'
        : `下载更新包失败：${err instanceof Error ? err.message : String(err)}`
      onProgress?.({ percent: 0, transferred: 0, total: 0, status: 'error', message })
      return { success: false, message }
    }
  }
}
