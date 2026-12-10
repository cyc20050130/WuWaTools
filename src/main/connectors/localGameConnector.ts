import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import type {
  GameEnvironmentSnapshot,
  GameGraphicsSettings,
  GameInstallInfo,
  GameScreenshotItem,
  ServerRegion
} from '../../shared/types/domain'
import type { ConnectorDescriptor, DataConnector } from './types'

const GACHA_URL_REGEX =
  /https:\/\/aki-gm-resources(?:-oversea)?\.aki-game\.(?:com|net)\/aki\/gacha\/index\.html#\/record[^\s"'<>]+/g

export interface ParsedGachaUrlParams {
  rawUrl: string
  region: ServerRegion
  apiBase: string
  playerId: string
  svrId: string
  recordId: string
  cardPoolId: string
  languageCode: string
}

/**
 * 解析鸣潮唤取记录链接（兼容国服 & 国际服）
 */
export function parseGachaRecordUrl(rawUrl: string): ParsedGachaUrlParams | null {
  try {
    const trimmed = rawUrl.trim()
    const hashQueryIndex = trimmed.indexOf('?')
    if (hashQueryIndex < 0) return null

    const queryStr = trimmed.slice(hashQueryIndex + 1)
    const params = new URLSearchParams(queryStr)
    const playerId = params.get('player_id') ?? ''
    const svrId = params.get('svr_id') ?? ''
    const recordId = params.get('record_id') ?? ''
    const cardPoolId = params.get('resources_id') ?? ''
    const languageCode = params.get('lang') ?? 'zh-Hans'

    if (!playerId || !recordId || !svrId) return null

    const isGlobal =
      trimmed.includes('oversea') ||
      trimmed.includes('aki-game.net') ||
      !['76402e5b20be2c39f095a152090afddc'].includes(svrId)

    const region: ServerRegion =
      trimmed.includes('oversea') || trimmed.includes('aki-game.net')
        ? 'global'
        : isGlobal && !trimmed.includes('aki-game.com')
          ? 'global'
          : 'cn'

    const apiBase =
      region === 'global'
        ? 'https://gmserver-api.aki-game2.net/gacha/record/query'
        : 'https://gmserver-api.aki-game2.com/gacha/record/query'

    return {
      rawUrl: trimmed,
      region,
      apiBase,
      playerId,
      svrId,
      recordId,
      cardPoolId,
      languageCode
    }
  } catch {
    return null
  }
}

/**
 * 从 Client.log 内容提取最新一条有效的唤取记录链接
 */
export function extractLatestGachaUrlFromLog(logContent: string): string | null {
  const matches = logContent.match(GACHA_URL_REGEX)
  if (!matches || matches.length === 0) return null
  return matches[matches.length - 1]
}

/**
 * 本地游戏信息只读连接器
 * 严格遵循纯只读合规原则：仅探测安装目录与读取 Client.log / 本地只读配置，绝不修改游戏文件或读取内存。
 */
export class LocalGameConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'local-game-reader',
    kind: 'local-game',
    name: '本地游戏信息读取器',
    description: '只读探测国服/国际服鸣潮安装路径、解析 Client.log 唤取链接及本地环境元数据',
    regions: ['cn', 'global'],
    readOnly: true,
    capabilities: [
      'detect-install-paths',
      'extract-client-log-url',
      'read-game-metadata',
      'parse-graphics-ini',
      'scan-screenshots-readonly'
    ]
  }

  /**
   * 自动扫描常见目录与 Windows 注册表，发现本机已安装的鸣潮客户端
   */
  discoverInstallations(): GameInstallInfo[] {
    const candidates: { dir: string; region: ServerRegion; source: 'registry' | 'scan' }[] = []

    // 1. 查询 Windows 卸载注册表中的 Kuro Launcher / Wuthering Waves 安装路径
    if (process.platform === 'win32') {
      const regPaths = [
        'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KRInstall Wuthering Waves',
        'HKCU\\Software\\KuroGames\\Wuthering Waves',
        'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Wuthering Waves'
      ]
      for (const regKey of regPaths) {
        try {
          const out = execFileSync('reg', ['query', regKey, '/v', 'InstallPath'], {
            encoding: 'utf-8',
            timeout: 2000,
            windowsHide: true
          })
          const match = out.match(/InstallPath\s+REG_SZ\s+(.+)/i)
          if (match?.[1]) {
            const p = match[1].trim()
            candidates.push({
              dir: p,
              region: p.toLowerCase().includes('oversea') ? 'global' : 'cn',
              source: 'registry'
            })
          }
        } catch {
          // key not present
        }
      }
    }

    // 2. 扫描常见盘符安装目录（官方启动器、WeGame 国服、国际服）
    const drives = ['C:', 'D:', 'E:', 'F:', 'G:']
    const relativeTemplates: { rel: string; region: ServerRegion }[] = [
      { rel: 'Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Program Files\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'WeGameApps\\rail_apps\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Games\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Wuthering Waves Overseas\\Wuthering Waves Game', region: 'global' },
      { rel: 'Program Files\\Epic Games\\WutheringWaves\\Wuthering Waves Game', region: 'global' }
    ]

    for (const drive of drives) {
      for (const tpl of relativeTemplates) {
        candidates.push({
          dir: path.join(drive, tpl.rel),
          region: tpl.region,
          source: 'scan'
        })
      }
    }

    const seen = new Set<string>()
    const results: GameInstallInfo[] = []

    for (const c of candidates) {
      const normalized = path.normalize(c.dir)
      if (seen.has(normalized.toLowerCase())) continue
      seen.add(normalized.toLowerCase())

      const inspected = this.inspectDirectory(normalized, c.region, c.source)
      if (inspected.found) {
        results.push(inspected)
      }
    }

    return results
  }

  /**
   * 检验指定游戏目录（或直接传入的 Client.log 路径）并提取唤取链接与日志元数据
   */
  inspectDirectory(
    inputPath: string,
    regionHint: ServerRegion = 'cn',
    source: 'registry' | 'scan' | 'manual' = 'manual'
  ): GameInstallInfo {
    const cleanPath = inputPath.trim()
    let logPath = ''
    let installPath = cleanPath

    if (cleanPath.toLowerCase().endsWith('.log') && fs.existsSync(cleanPath)) {
      logPath = cleanPath
      installPath = path.resolve(path.dirname(cleanPath), '../../..')
    } else {
      const candidateLogs = [
        path.join(cleanPath, 'Client', 'Saved', 'Logs', 'Client.log'),
        path.join(cleanPath, 'Wuthering Waves Game', 'Client', 'Saved', 'Logs', 'Client.log')
      ]
      for (const p of candidateLogs) {
        if (fs.existsSync(p)) {
          logPath = p
          break
        }
      }
    }

    if (!logPath || !fs.existsSync(logPath)) {
      return {
        found: false,
        region: regionHint,
        installPath,
        logPath: path.join(installPath, 'Client', 'Saved', 'Logs', 'Client.log'),
        source
      }
    }

    const stat = fs.statSync(logPath)
    let detectedGachaUrl: string | undefined
    let detectedRegion = regionHint

    try {
      // 仅读取尾部最多 6MB 内容避免大日志卡顿
      const maxBytes = 6 * 1024 * 1024
      const fd = fs.openSync(logPath, 'r')
      const readLen = Math.min(stat.size, maxBytes)
      const startPos = Math.max(0, stat.size - readLen)
      const buf = Buffer.alloc(readLen)
      fs.readSync(fd, buf, 0, readLen, startPos)
      fs.closeSync(fd)

      const content = buf.toString('utf-8')
      const url = extractLatestGachaUrlFromLog(content)
      if (url) {
        detectedGachaUrl = url
        const parsed = parseGachaRecordUrl(url)
        if (parsed) detectedRegion = parsed.region
      }
    } catch {
      // 只读异常时优雅降级
    }

    return {
      found: true,
      region: detectedRegion,
      installPath,
      logPath,
      logUpdatedAt: stat.mtime.toISOString(),
      detectedGachaUrl,
      source
    }
  }

  /**
   * 只读解析 GameUserSettings.ini 画质与帧率配置
   */
  parseGameUserSettingsIni(iniContent: string, rawIniPath?: string): GameGraphicsSettings {
    const getNum = (key: string): number | undefined => {
      const m = iniContent.match(new RegExp(`^${key}=([0-9.]+)`, 'm'))
      return m ? Number(m[1]) : undefined
    }
    const getBool = (key: string): boolean | undefined => {
      const m = iniContent.match(new RegExp(`^${key}=(True|False|1|0)`, 'mi'))
      if (!m) return undefined
      return m[1].toLowerCase() === 'true' || m[1] === '1'
    }

    const fsModeNum = getNum('FullscreenMode')
    const fullscreenMode =
      fsModeNum === 0
        ? '独占全屏'
        : fsModeNum === 1
          ? '无边框窗口全屏'
          : fsModeNum === 2
            ? '窗口模式'
            : undefined

    const shadowNum = getNum('sg.ShadowQuality')
    const shadowLabels = ['极低', '低', '中', '高', '极高']
    const shadowQuality =
      shadowNum !== undefined ? shadowLabels[Math.min(4, Math.max(0, Math.round(shadowNum)))] : undefined

    return {
      resolutionX: getNum('ResolutionSizeX'),
      resolutionY: getNum('ResolutionSizeY'),
      fullscreenMode,
      frameRateLimit: getNum('FrameRateLimit'),
      vsync: getBool('bUseVSync'),
      dlssEnabled: getBool('bEnableDLSS') ?? getBool('r.NGX.DLSS.Enable'),
      shadowQuality,
      rawIniPath
    }
  }

  /**
   * 深度只读采集指定游戏目录的环境快照（日志、画质 INI、截图库缩略图）
   */
  readGameEnvironment(installPath: string, region: ServerRegion = 'cn'): GameEnvironmentSnapshot {
    const inspected = this.inspectDirectory(installPath, region, 'manual')
    const rootDir = inspected.installPath

    const logSizeBytes =
      inspected.found && fs.existsSync(inspected.logPath)
        ? fs.statSync(inspected.logPath).size
        : 0

    // 只读解析 GameUserSettings.ini
    const iniCandidates = [
      path.join(rootDir, 'Client', 'Saved', 'Config', 'WindowsNoEditor', 'GameUserSettings.ini'),
      path.join(rootDir, 'Client', 'Saved', 'Config', 'WindowsClient', 'GameUserSettings.ini')
    ]
    let graphics: GameGraphicsSettings | null = null
    for (const iniPath of iniCandidates) {
      if (fs.existsSync(iniPath)) {
        try {
          const content = fs.readFileSync(iniPath, 'utf-8')
          graphics = this.parseGameUserSettingsIni(content, iniPath)
          break
        } catch {
          // ignore read error
        }
      }
    }

    // 只读扫描游戏截图目录（返回最新 12 张，限制读取单张 <4MB 避免内存飙升）
    const screenshotDir = path.join(rootDir, 'Client', 'Saved', 'ScreenShot')
    let screenshotCount = 0
    const recentScreenshots: GameScreenshotItem[] = []
    if (fs.existsSync(screenshotDir)) {
      try {
        const files = fs
          .readdirSync(screenshotDir)
          .filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f))
          .map((fileName) => {
            const fullPath = path.join(screenshotDir, fileName)
            const stat = fs.statSync(fullPath)
            return { fileName, fullPath, mtimeMs: stat.mtimeMs, createdAt: stat.mtime.toISOString(), sizeBytes: stat.size }
          })
          .sort((a, b) => b.mtimeMs - a.mtimeMs)

        screenshotCount = files.length
        for (const item of files.slice(0, 12)) {
          let thumbnailDataUrl: string | undefined
          if (item.sizeBytes <= 4 * 1024 * 1024) {
            try {
              const ext = path.extname(item.fileName).slice(1).toLowerCase()
              const mime = ext === 'jpg' ? 'jpeg' : ext
              const b64 = fs.readFileSync(item.fullPath).toString('base64')
              thumbnailDataUrl = `data:image/${mime};base64,${b64}`
            } catch {
              // skip unreadable image
            }
          }
          recentScreenshots.push({
            fileName: item.fileName,
            filePath: item.fullPath,
            createdAt: item.createdAt,
            sizeBytes: item.sizeBytes,
            thumbnailDataUrl
          })
        }
      } catch {
        // ignore screenshot folder scan error
      }
    }

    return {
      installPath: rootDir,
      region: inspected.region,
      logPath: inspected.logPath,
      logSizeBytes,
      logUpdatedAt: inspected.logUpdatedAt,
      hasGachaUrl: Boolean(inspected.detectedGachaUrl),
      graphics,
      screenshotDir,
      screenshotCount,
      recentScreenshots
    }
  }
}
