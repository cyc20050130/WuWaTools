import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import type { GameEnvironmentSnapshot, GameGraphicsSettings, GameInstallInfo, GameScreenshotItem, ServerRegion } from '../../shared/types/domain'
import { stripBom } from './http'
import type { ConnectorDescriptor, DataConnector } from './types'

const GACHA_URL_REGEX = /https:\/\/aki-gm-resources(?:-oversea)?\.aki-game\.(?:com|net)\/aki\/gacha\/index\.html#\/record[^\s"'<>`\\]+/g
const CN_SERVER_IDS = new Set(['76402e5b20be2c39f095a152090afddc', '919752ae5ea09c1ced910dd668a63ffb'])

function decodeBufferSafe(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return stripBom(buf.subarray(2).toString('utf16le'))
  const sliced = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf
  return stripBom(sliced.toString('utf-8')).replace(/\0/g, '')
}

function readTailChunk(filePath: string, size: number, maxBytes: number): string {
  let fd: number | null = null
  try {
    fd = fs.openSync(filePath, 'r')
    const len = Math.min(size, maxBytes)
    const buf = Buffer.alloc(len)
    fs.readSync(fd, buf, 0, len, Math.max(0, size - len))
    return decodeBufferSafe(buf)
  } finally {
    if (fd !== null) try { fs.closeSync(fd) } catch { /* ignore */ }
  }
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

export function parseGachaRecordUrl(rawUrl: string): ParsedGachaUrlParams | null {
  try {
    const trimmed = stripBom(rawUrl).trim().replace(/^["'`(<[]+|["'`)>\],;]+$/g, '')
    const qIdx = trimmed.indexOf('?')
    if (qIdx < 0) return null
    const params = new URLSearchParams(trimmed.slice(qIdx + 1))
    const playerId = (params.get('player_id') ?? '').trim()
    const svrId = (params.get('svr_id') ?? '').trim()
    const recordId = (params.get('record_id') ?? '').trim()
    if (!playerId || !recordId || !svrId) return null
    const lower = trimmed.toLowerCase()
    const region: ServerRegion =
      lower.includes('oversea') || lower.includes('aki-game.net') || (params.get('svr_area') ?? '').toLowerCase() === 'global' || (!lower.includes('aki-game.com') && !CN_SERVER_IDS.has(svrId))
        ? 'global' : 'cn'
    return {
      rawUrl: trimmed, region,
      apiBase: region === 'global' ? 'https://gmserver-api.aki-game2.net/gacha/record/query' : 'https://gmserver-api.aki-game2.com/gacha/record/query',
      playerId, svrId, recordId, cardPoolId: (params.get('resources_id') ?? '').trim(), languageCode: (params.get('lang') ?? 'zh-Hans').trim()
    }
  } catch { return null }
}

export function extractLatestGachaUrlFromLog(logContent: string): string | null {
  const matches = stripBom(logContent).match(GACHA_URL_REGEX)
  if (!matches) return null
  for (let i = matches.length - 1; i >= 0; i--) {
    const candidate = matches[i].replace(/["'`)>\],;]+$/g, '')
    if (parseGachaRecordUrl(candidate)) return candidate
  }
  return null
}

const UNINST = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'
const WOW = 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'
const REG_QUERIES: [string, string, ServerRegion?][] = [
  [`${WOW}KRInstall Wuthering Waves`, 'InstallPath', 'cn'],
  [`${WOW}KRInstall Wuthering Waves Overseas`, 'InstallPath', 'global'],
  [`${UNINST}KRInstall Wuthering Waves`, 'InstallPath', 'cn'],
  ['HKCU\\Software\\KuroGames\\Wuthering Waves', 'InstallPath', 'cn'],
  [`${UNINST}Wuthering Waves`, 'InstallPath'],
  [`${UNINST}Wuthering Waves`, 'InstallLocation'],
  [`${WOW}Wuthering Waves`, 'InstallLocation']
]

const WW = 'Wuthering Waves\\Wuthering Waves Game'
const WWO = 'Wuthering Waves Overseas\\Wuthering Waves Game'
const DRIVE_TEMPLATES: [string, ServerRegion][] = [
  [WW, 'cn'], [`Program Files\\${WW}`, 'cn'], [`Program Files (x86)\\${WW}`, 'cn'],
  [`WeGameApps\\rail_apps\\${WW}`, 'cn'], ['WeGameApps\\rail_apps\\鸣潮\\Wuthering Waves Game', 'cn'],
  ['WeGameApps\\rail_apps\\Wuthering Waves(2002137)\\Wuthering Waves Game', 'cn'],
  [`WeGame\\${WW}`, 'cn'], [`BiliGame\\${WW}`, 'cn'], [`Bilibili\\${WW}`, 'cn'], [`Games\\${WW}`, 'cn'],
  [WWO, 'global'], [`Program Files\\${WWO}`, 'global'],
  ['Program Files\\Epic Games\\WutheringWaves\\Wuthering Waves Game', 'global'],
  [`Program Files (x86)\\Steam\\steamapps\\common\\${WW}`, 'global'], [`SteamLibrary\\steamapps\\common\\${WW}`, 'global']
]

const LOG_REL_PATHS = [
  path.join('Client', 'Saved', 'Logs', 'Client.log'),
  path.join('Client', 'Saved', 'Logs', 'Client-Win64-Shipping.log'),
  path.join('Client', 'Binaries', 'Win64', 'ThirdParty', 'KrPcSdk_Global', 'KRSDKRes', 'KRSDKWebView', 'debug.log')
]

export class LocalGameConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'local-game-reader', kind: 'local-game', name: '本地游戏信息读取器',
    description: '只读探测国服/国际服鸣潮安装路径、解析 Client.log 唤取链接及本地环境元数据',
    regions: ['cn', 'global'], readOnly: true,
    capabilities: ['detect-install-paths', 'extract-client-log-url', 'read-game-metadata', 'parse-graphics-ini', 'scan-screenshots-readonly']
  }

  discoverInstallations(): GameInstallInfo[] {
    const candidates: { dir: string; region: ServerRegion; source: 'registry' | 'scan' }[] = []
    if (process.platform === 'win32') {
      for (const [key, value, hint] of REG_QUERIES) {
        try {
          const out = execFileSync('reg', ['query', key, '/v', value], { encoding: 'utf-8', timeout: 2000, windowsHide: true })
          const p = out.match(new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`, 'i'))?.[1]?.trim().replace(/^"|"$/g, '')
          if (p) candidates.push({ dir: p, region: hint ?? (p.toLowerCase().includes('oversea') ? 'global' : 'cn'), source: 'registry' })
        } catch { /* ignore */ }
      }
    }
    for (const d of ['C:', 'D:', 'E:', 'F:', 'G:', 'H:']) {
      try { if (!fs.existsSync(`${d}\\`)) continue } catch { continue }
      for (const [rel, region] of DRIVE_TEMPLATES) candidates.push({ dir: path.join(d, rel), region, source: 'scan' })
    }
    const seen = new Set<string>()
    const results: GameInstallInfo[] = []
    for (const c of candidates) {
      const norm = path.normalize(c.dir)
      const k = norm.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      const info = this.inspectDirectory(norm, c.region, c.source)
      if (info.found) results.push(info)
    }
    return results
  }

  inspectDirectory(inputPath: string, regionHint: ServerRegion = 'cn', source: 'registry' | 'scan' | 'manual' = 'manual'): GameInstallInfo {
    const cleanPath = inputPath.trim()
    let logPath = ''
    let installPath = cleanPath
    const candidateLogs: string[] = []
    if (cleanPath.toLowerCase().endsWith('.log') && fs.existsSync(cleanPath)) {
      logPath = cleanPath; candidateLogs.push(cleanPath); installPath = path.resolve(path.dirname(cleanPath), '../../..')
    } else {
      for (const base of [cleanPath, path.join(cleanPath, 'Wuthering Waves Game')]) {
        for (const rel of LOG_REL_PATHS) {
          const p = path.join(base, rel)
          if (fs.existsSync(p)) { candidateLogs.push(p); if (!logPath) { logPath = p; installPath = base } }
        }
      }
    }
    if (!logPath || !fs.existsSync(logPath)) {
      return { found: false, region: regionHint, installPath, logPath: path.join(installPath, 'Client', 'Saved', 'Logs', 'Client.log'), source }
    }
    const stat = fs.statSync(logPath)
    let detectedGachaUrl: string | undefined
    let detectedRegion = regionHint
    for (const logFile of candidateLogs) {
      try {
        const logSize = fs.statSync(logFile).size
        let url = extractLatestGachaUrlFromLog(readTailChunk(logFile, logSize, 2 * 1024 * 1024))
        if (!url && logSize > 2 * 1024 * 1024) url = extractLatestGachaUrlFromLog(readTailChunk(logFile, logSize, 12 * 1024 * 1024))
        if (url) { detectedGachaUrl = url; detectedRegion = parseGachaRecordUrl(url)?.region ?? detectedRegion; break }
      } catch { /* ignore */ }
    }
    return { found: true, region: detectedRegion, installPath, logPath, logUpdatedAt: stat.mtime.toISOString(), detectedGachaUrl, source }
  }

  parseGameUserSettingsIni(iniContent: string, rawIniPath?: string): GameGraphicsSettings {
    const getNum = (k: string) => { const m = iniContent.match(new RegExp(`^${k}=([0-9.]+)`, 'm')); return m ? Number(m[1]) : undefined }
    const getBool = (k: string) => { const m = iniContent.match(new RegExp(`^${k}=(True|False|1|0)`, 'mi')); return m ? m[1].toLowerCase() === 'true' || m[1] === '1' : undefined }
    const fsMode = getNum('FullscreenMode')
    const shadow = getNum('sg.ShadowQuality')
    return {
      resolutionX: getNum('ResolutionSizeX'), resolutionY: getNum('ResolutionSizeY'),
      fullscreenMode: fsMode !== undefined ? ['独占全屏', '无边框窗口全屏', '窗口模式'][fsMode] : undefined,
      frameRateLimit: getNum('FrameRateLimit'), vsync: getBool('bUseVSync'),
      dlssEnabled: getBool('bEnableDLSS') ?? getBool('r.NGX.DLSS.Enable'),
      shadowQuality: shadow !== undefined ? ['极低', '低', '中', '高', '极高'][Math.min(4, Math.max(0, Math.round(shadow)))] : undefined,
      rawIniPath
    }
  }

  readGameEnvironment(installPath: string, region: ServerRegion = 'cn'): GameEnvironmentSnapshot {
    const inspected = this.inspectDirectory(installPath, region, 'manual')
    const rootDir = inspected.installPath
    const logSizeBytes = inspected.found && fs.existsSync(inspected.logPath) ? fs.statSync(inspected.logPath).size : 0
    let graphics: GameGraphicsSettings | null = null
    for (const sub of ['WindowsNoEditor', 'WindowsClient']) {
      const iniPath = path.join(rootDir, 'Client', 'Saved', 'Config', sub, 'GameUserSettings.ini')
      if (fs.existsSync(iniPath)) { try { graphics = this.parseGameUserSettingsIni(decodeBufferSafe(fs.readFileSync(iniPath)), iniPath); break } catch { /* ignore */ } }
    }
    const screenshotDir = path.join(rootDir, 'Client', 'Saved', 'ScreenShot')
    let screenshotCount = 0
    const recentScreenshots: GameScreenshotItem[] = []
    if (fs.existsSync(screenshotDir)) {
      try {
        const files = fs.readdirSync(screenshotDir).filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f)).map((fileName) => {
          const fullPath = path.join(screenshotDir, fileName)
          const s = fs.statSync(fullPath)
          return { fileName, fullPath, mtimeMs: s.mtimeMs, createdAt: s.mtime.toISOString(), sizeBytes: s.size }
        }).sort((a, b) => b.mtimeMs - a.mtimeMs)
        screenshotCount = files.length
        for (const item of files.slice(0, 12)) {
          let thumbnailDataUrl: string | undefined
          if (item.sizeBytes <= 4 * 1024 * 1024) {
            try {
              const ext = path.extname(item.fileName).slice(1).toLowerCase()
              thumbnailDataUrl = `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(item.fullPath).toString('base64')}`
            } catch { /* skip */ }
          }
          recentScreenshots.push({ fileName: item.fileName, filePath: item.fullPath, createdAt: item.createdAt, sizeBytes: item.sizeBytes, thumbnailDataUrl })
        }
      } catch { /* ignore */ }
    }
    return { installPath: rootDir, region: inspected.region, logPath: inspected.logPath, logSizeBytes, logUpdatedAt: inspected.logUpdatedAt, hasGachaUrl: Boolean(inspected.detectedGachaUrl), graphics, screenshotDir, screenshotCount, recentScreenshots }
  }
}
