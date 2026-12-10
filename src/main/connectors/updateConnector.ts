export interface GitHubReleaseInfo {
  checked: boolean
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  releaseName?: string
  releaseUrl?: string
  downloadUrl?: string
  publishedAt?: string
  notes?: string
  repoSlug: string
  error?: string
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
      const resp = await fetch(`https://api.github.com/repos/${this.repoSlug}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'WuWaTools-Desktop'
        },
        signal: AbortSignal.timeout(12000)
      })

      if (resp.status === 404) {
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

      if (!resp.ok) {
        return {
          checked: false,
          hasUpdate: false,
          currentVersion: this.currentVersion,
          latestVersion: this.currentVersion,
          repoSlug: this.repoSlug,
          error: `GitHub API 返回 HTTP ${resp.status}`
        }
      }

      const data = (await resp.json()) as {
        tag_name?: string
        name?: string
        html_url?: string
        published_at?: string
        body?: string
        assets?: { name?: string; browser_download_url?: string }[]
      }

      const latestVersion = (data.tag_name || this.currentVersion).replace(/^v/i, '')
      const exeAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'))
      const hasUpdate = isNewerVersion(latestVersion, this.currentVersion)

      return {
        checked: true,
        hasUpdate,
        currentVersion: this.currentVersion,
        latestVersion,
        releaseName: data.name || data.tag_name,
        releaseUrl: data.html_url || `https://github.com/${this.repoSlug}/releases`,
        downloadUrl: exeAsset?.browser_download_url || data.html_url,
        publishedAt: data.published_at,
        notes: data.body?.slice(0, 600),
        repoSlug: this.repoSlug
      }
    } catch (err) {
      return {
        checked: false,
        hasUpdate: false,
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        repoSlug: this.repoSlug,
        error: `检查更新失败：${err instanceof Error ? err.message : String(err)}`
      }
    }
  }
}
