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
  /https:\/\/aki-gm-resources(?:-oversea)?\.aki-game\.(?:com|net)\/aki\/gacha\/index\.html#\/record[^\s"'<>`\\]+/g

const CN_SERVER_IDS = new Set([
  '76402e5b20be2c39f095a152090afddc', // 官服 CN
  '919752ae5ea09c1ced910dd668a63ffb' // Bilibili 服
])

/**
 * 去除 UTF-8 / UTF-16LE BOM 并安全解码日志或 INI 文本
 */
function decodeTextBufferSafe(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le').replace(/^\uFEFF/, '')
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf-8')
  }
  // 部分游戏日志可能包含偶发空字节，清理后再匹配
  return buf.toString('utf-8').replace(/^\uFEFF/, '').replace(/\0/g, '')
}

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
 * 解析鸣潮唤取记录链接（兼容国服官服、B 服、WeGame 及国际服）
 */
export function parseGachaRecordUrl(rawUrl: string): ParsedGachaUrlParams | null {
  try {
    const trimmed = rawUrl
      .trim()
      .replace(/^\uFEFF/, '')
      .replace(/^["'`(<[]+|["'`)>\],;]+$/g, '')
    const hashQueryIndex = trimmed.indexOf('?')
    if (hashQueryIndex < 0) return null

    const queryStr = trimmed.slice(hashQueryIndex + 1)
    const params = new URLSearchParams(queryStr)
    const playerId = (params.get('player_id') ?? '').trim()
    const svrId = (params.get('svr_id') ?? '').trim()
    const recordId = (params.get('record_id') ?? '').trim()
    const cardPoolId = (params.get('resources_id') ?? '').trim()
    const languageCode = (params.get('lang') ?? 'zh-Hans').trim()
    const svrArea = (params.get('svr_area') ?? '').toLowerCase()

    if (!playerId || !recordId || !svrId) return null

    const lower = trimmed.toLowerCase()
    const isGlobal =
      lower.includes('oversea') ||
      lower.includes('aki-game.net') ||
      svrArea === 'global' ||
      (!lower.includes('aki-game.com') && !CN_SERVER_IDS.has(svrId))

    const region: ServerRegion = isGlobal ? 'global' : 'cn'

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
 * 从 Client.log 内容提取最新一条有效的唤取记录链接（倒序校验，跳过残缺链接）
 */
export function extractLatestGachaUrlFromLog(logContent: string): string | null {
  const clean = logContent.replace(/^\uFEFF/, '')
  const matches = clean.match(GACHA_URL_REGEX)
  if (!matches || matches.length === 0) return null
  for (let i = matches.length - 1; i >= 0; i--) {
    const candidate = matches[i].replace(/["'`)>\],;]+$/g, '')
    if (parseGachaRecordUrl(candidate)) {
      return candidate
    }
  }
  return null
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

    // 1. 查询 Windows 卸载注册表中的 Kuro Launcher / Wuthering Waves / WeGame / Bilibili 安装路径
    if (process.platform === 'win32') {
      const regQueries: { key: string; value: string; regionHint?: ServerRegion }[] = [
        {
          key: 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KRInstall Wuthering Waves',
          value: 'InstallPath',
          regionHint: 'cn'
        },
        {
          key: 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KRInstall Wuthering Waves Overseas',
          value: 'InstallPath',
          regionHint: 'global'
        },
        {
          key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KRInstall Wuthering Waves',
          value: 'InstallPath',
          regionHint: 'cn'
        },
        {
          key: 'HKCU\\Software\\KuroGames\\Wuthering Waves',
          value: 'InstallPath',
          regionHint: 'cn'
        },
        {
          key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Wuthering Waves',
          value: 'InstallPath'
        },
        {
          key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Wuthering Waves',
          value: 'InstallLocation'
        },
        {
          key: 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Wuthering Waves',
          value: 'InstallLocation'
        }
      ]
      for (const q of regQueries) {
        try {
          const out = execFileSync('reg', ['query', q.key, '/v', q.value], {
            encoding: 'utf-8',
            timeout: 2000,
            windowsHide: true
          })
          const match = out.match(new RegExp(`${q.value}\\s+REG_\\w+\\s+(.+)`, 'i'))
          if (match?.[1]) {
            const p = match[1].trim().replace(/^"|"$/g, '')
            if (p) {
              candidates.push({
                dir: p,
                region: q.regionHint ?? (p.toLowerCase().includes('oversea') ? 'global' : 'cn'),
                source: 'registry'
              })
            }
          }
        } catch {
          // key not present
        }
      }
    }

    // 2. 扫描常见盘符安装目录（官方启动器、WeGame 国服、Bilibili 服、Steam、Epic 国际服）
    const drives = ['C:', 'D:', 'E:', 'F:', 'G:', 'H:'].filter((d) => {
      try {
        return fs.existsSync(`${d}\\`)
      } catch {
        return false
      }
    })
    const relativeTemplates: { rel: string; region: ServerRegion }[] = [
      { rel: 'Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Program Files\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Program Files (x86)\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'WeGameApps\\rail_apps\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'WeGameApps\\rail_apps\\鸣潮\\Wuthering Waves Game', region: 'cn' },
      { rel: 'WeGameApps\\rail_apps\\Wuthering Waves(2002137)\\Wuthering Waves Game', region: 'cn' },
      { rel: 'WeGame\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'BiliGame\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Bilibili\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Games\\Wuthering Waves\\Wuthering Waves Game', region: 'cn' },
      { rel: 'Wuthering Waves Overseas\\Wuthering Waves Game', region: 'global' },
      { rel: 'Program Files\\Wuthering Waves Overseas\\Wuthering Waves Game', region: 'global' },
      { rel: 'Program Files\\Epic Games\\WutheringWaves\\Wuthering Waves Game', region: 'global' },
      { rel: 'Program Files (x86)\\Steam\\steamapps\\common\\Wuthering Waves\\Wuthering Waves Game', region: 'global' },
      { rel: 'SteamLibrary\\steamapps\\common\\Wuthering Waves\\Wuthering Waves Game', region: 'global' }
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

    const candidateLogs: string[] = []
    if (cleanPath.toLowerCase().endsWith('.log') && fs.existsSync(cleanPath)) {
      logPath = cleanPath
      candidateLogs.push(cleanPath)
      installPath = path.resolve(path.dirname(cleanPath), '../../..')
    } else {
      const logRelativeCandidates = [
        path.join(cleanPath, 'Client', 'Saved', 'Logs', 'Client.log'),
        path.join(cleanPath, 'Wuthering Waves Game', 'Client', 'Saved', 'Logs', 'Client.log'),
        path.join(cleanPath, 'Client', 'Saved', 'Logs', 'Client-Win64-Shipping.log'),
        path.join(cleanPath, 'Wuthering Waves Game', 'Client', 'Saved', 'Logs', 'Client-Win64-Shipping.log'),
        path.join(cleanPath, 'Client', 'Binaries', 'Win64', 'ThirdParty', 'KrPcSdk_Global', 'KRSDKRes', 'KRSDKWebView', 'debug.log'),
        path.join(cleanPath, 'Wuthering Waves Game', 'Client', 'Binaries', 'Win64', 'ThirdParty', 'KrPcSdk_Global', 'KRSDKRes', 'KRSDKWebView', 'debug.log')
      ]
      for (const p of logRelativeCandidates) {
        if (fs.existsSync(p)) {
          candidateLogs.push(p)
          if (!logPath) {
            logPath = p
            if (p.includes(`${path.sep}Wuthering Waves Game${path.sep}`)) {
              installPath = path.join(cleanPath, 'Wuthering Waves Game')
            }
          }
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

    for (const candidateLog of candidateLogs) {
      let fd: number | null = null
      try {
        const logStat = fs.statSync(candidateLog)
        // 仅读取尾部最多 6MB 内容避免大日志卡顿，纯只读打开
        const maxBytes = 6 * 1024 * 1024
        fd = fs.openSync(candidateLog, 'r')
        const readLen = Math.min(logStat.size, maxBytes)
        const startPos = Math.max(0, logStat.size - readLen)
        const buf = Buffer.alloc(readLen)
        fs.readSync(fd, buf, 0, readLen, startPos)

        const content = decodeTextBufferSafe(buf)
        const url = extractLatestGachaUrlFromLog(content)
        if (url) {
          detectedGachaUrl = url
          const parsed = parseGachaRecordUrl(url)
          if (parsed) detectedRegion = parsed.region
          break
        }
      } catch {
        // 只读异常时优雅降级
      } finally {
        if (fd !== null) {
          try {
            fs.closeSync(fd)
          } catch {
            // ignore close error
          }
        }
      }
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
          const content = decodeTextBufferSafe(fs.readFileSync(iniPath))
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
