import fs from 'fs'
import path from 'path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron'
import type {
  AppearanceSettings,
  HotRulesBundle,
  ImportResult,
  UidProfile
} from '../shared/types/domain'
import { GachaApiConnector } from './connectors/gachaApiConnector'
import { KuroBbsConnector } from './connectors/kuroBbsConnector'
import { LocalGameConnector, parseGachaRecordUrl } from './connectors/localGameConnector'
import { ConnectorRegistry } from './connectors/types'
import { UniversalIOConnector, type ExportFormat } from './connectors/universalIOConnector'
import { GitHubUpdateConnector } from './connectors/updateConnector'
import { LocalArtCache } from './storage/artCache'
import { CredentialVault } from './storage/credentialVault'
import { AtomicProfileStore } from './storage/profileStore'

let mainWindow: BrowserWindow | null = null
let clipboardTimer: NodeJS.Timeout | null = null
let lastClipboardUrl = ''

function resolveWindowIconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'icon.ico'),
        path.join(process.resourcesPath, 'icon.png'),
        path.join(process.resourcesPath, 'app-icon.png'),
        path.join(__dirname, '../renderer/app-icon.png')
      ]
    : [
        path.join(__dirname, '../../build/icon.ico'),
        path.join(__dirname, '../../build/icon.png'),
        path.join(__dirname, '../renderer/app-icon.png')
      ]
  return candidates.find((p) => fs.existsSync(p))
}

function createWindow(): void {
  const iconPath = resolveWindowIconPath()
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0b0d12',
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  const userDataDir = path.join(app.getPath('userData'), 'SolisTerminalData')
  const store = new AtomicProfileStore(userDataDir)
  const vault = new CredentialVault(userDataDir)
  const artCache = new LocalArtCache(userDataDir)

  const registry = new ConnectorRegistry()
  const localGame = registry.register(new LocalGameConnector())
  const gachaApi = registry.register(new GachaApiConnector())
  const kuroBbs = registry.register(new KuroBbsConnector(vault))
  const universalIO = registry.register(new UniversalIOConnector())
  const pkgPath = path.join(app.getAppPath(), 'package.json')
  let pkgVersion = app.getVersion()
  let repoSlug = ''
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      version?: string
      repository?: { url?: string } | string
    }
    if (pkg.version) pkgVersion = pkg.version
    const rawRepo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || ''
    const m = rawRepo.match(/github\.com[/:]([^/]+\/[^/.]+)/i)
    if (m?.[1]) repoSlug = m[1]
  } catch {
    // ignore
  }
  const githubUpdater = new GitHubUpdateConnector(pkgVersion, repoSlug)

  // Window Controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize())
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
      return false
    }
    mainWindow.maximize()
    return true
  })
  ipcMain.handle('window:close', () => mainWindow?.close())

  // Connectors meta
  ipcMain.handle('connectors:list', () => registry.listDescriptors())

  // Profiles & Snapshots
  ipcMain.handle('profiles:list', () => ({
    activeUid: store.getActiveUid(),
    profiles: store.listProfiles()
  }))

  ipcMain.handle('profiles:get', (_e, uid?: string) => {
    const target = uid || store.getActiveUid()
    return store.getProfile(target)
  })

  ipcMain.handle('profiles:switch', (_e, uid: string) => {
    store.setActiveUid(uid)
    return store.getProfile(uid)
  })

  ipcMain.handle(
    'profiles:save',
    (_e, profile: UidProfile, createSnapshot = false, reason?: string) => {
      const snap = store.saveProfile(profile, { createSnapshot, snapshotReason: reason })
      return { profile: store.getProfile(profile.uid), snapshot: snap }
    }
  )

  ipcMain.handle(
    'profiles:create',
    (_e, params: { uid: string; label: string; region: 'cn' | 'global' }) => {
      const cleanUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').trim()
      if (!cleanUid) {
        throw new Error('请输入有效的数字 UID')
      }
      // 若该 UID 已存在，直接切换并保留原数据，绝不静默清空覆盖
      const existing = store.getProfile(cleanUid)
      if (existing) {
        if (params.label.trim() && params.label.trim() !== existing.label) {
          store.saveProfile({ ...existing, label: params.label.trim() }, { createSnapshot: false })
        }
        store.setActiveUid(cleanUid)
        return store.getProfile(cleanUid)
      }
      // 用户创建真实 UID 时自动清除演示档案
      store.clearDemoProfiles()
      const now = new Date().toISOString()
      const fresh: UidProfile = {
        uid: cleanUid,
        label: params.label.trim() || `漂泊者 ${cleanUid}`,
        region: params.region,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
        records: [],
        echoInventory: [],
        builds: {}
      }
      store.saveProfile(fresh, { createSnapshot: false })
      store.setActiveUid(fresh.uid)
      return fresh
    }
  )

  ipcMain.handle('profiles:clearDemos', () => {
    const removed = store.clearDemoProfiles()
    const remaining = store.listProfiles()
    const activeUid = remaining[0]?.uid ?? ''
    if (activeUid) store.setActiveUid(activeUid)
    return { removed, activeUid, profiles: remaining }
  })

  ipcMain.handle('profiles:delete', (_e, uid: string) => {
    const ok = store.deleteProfile(uid)
    const remaining = store.listProfiles()
    if (remaining.length > 0 && store.getActiveUid() === uid) {
      store.setActiveUid(remaining[0].uid)
    }
    return { ok, activeUid: remaining.length > 0 ? store.getActiveUid() : '' }
  })

  ipcMain.handle('snapshots:list', (_e, uid: string) => store.listSnapshots(uid))
  ipcMain.handle('snapshots:create', (_e, uid: string, reason: string) =>
    store.createSnapshot(uid, reason)
  )
  ipcMain.handle('snapshots:restore', (_e, uid: string, snapshotId: string) =>
    store.restoreSnapshot(uid, snapshotId)
  )

  // Appearance & Wallpaper
  ipcMain.handle('appearance:get', () => store.getAppearance())
  ipcMain.handle('appearance:save', (_e, settings: AppearanceSettings) =>
    store.saveAppearance(settings)
  )
  ipcMain.handle('appearance:pickWallpaper', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择终端背景壁纸',
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    })
    if (res.canceled || res.filePaths.length === 0) return null
    try {
      const fp = res.filePaths[0]
      const stat = fs.statSync(fp)
      if (stat.size > 15 * 1024 * 1024) return null
      const ext = path.extname(fp).slice(1).toLowerCase() || 'png'
      const b64 = fs.readFileSync(fp).toString('base64')
      return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b64}`
    } catch {
      return null
    }
  })

  // Hot Rules
  ipcMain.handle('rules:get', () => store.getHotRules())
  ipcMain.handle('rules:save', (_e, bundle: HotRulesBundle) => store.saveHotRules(bundle))
  ipcMain.handle('rules:importFile', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入热更新评分/版本规则 JSON',
      filters: [{ name: 'JSON 规则包', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (res.canceled || res.filePaths.length === 0) return null
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8')) as Partial<HotRulesBundle>
      const current = store.getHotRules()
      return store.saveHotRules({
        ...current,
        ...parsed,
        versions: parsed.versions ?? current.versions,
        customWeightsOverride: {
          ...current.customWeightsOverride,
          ...(parsed.customWeightsOverride ?? {})
        }
      })
    } catch {
      return null
    }
  })

  // Local Game Reader
  ipcMain.handle('game:discover', () => localGame.discoverInstallations())
  ipcMain.handle('game:pickDirectory', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择鸣潮游戏目录或 Client.log 文件',
      properties: ['openDirectory']
    })
    if (res.canceled || res.filePaths.length === 0) return null
    return localGame.inspectDirectory(res.filePaths[0], 'cn', 'manual')
  })
  ipcMain.handle('game:readEnvironment', (_e, installPath: string, region: 'cn' | 'global' = 'cn') =>
    localGame.readGameEnvironment(installPath, region)
  )
  ipcMain.handle('game:openFolder', async (_e, folderPath: string) => {
    if (!folderPath || !fs.existsSync(folderPath)) return false
    await shell.openPath(folderPath)
    return true
  })

  // Official Gacha Fetch by URL
  ipcMain.handle('gacha:fetchByUrl', async (_e, rawUrl: string): Promise<ImportResult> => {
    try {
      const fetched = await gachaApi.fetchByUrl(rawUrl, (ev) => {
        mainWindow?.webContents.send('import:progress', ev)
      })
      store.clearDemoProfiles()
      const merged = store.mergeRecords(fetched.uid, fetched.records, {
        region: fetched.region,
        reason: '官方唤取接口拉取前快照'
      })
      store.setActiveUid(merged.profile.uid)
      mainWindow?.webContents.send('import:progress', {
        stage: 'done',
        fetchedCount: fetched.records.length,
        message: `导入完成：新增 ${merged.addedCount} 条，共 ${merged.profile.records.length} 条。`
      })
      return {
        success: true,
        uid: merged.profile.uid,
        addedCount: merged.addedCount,
        totalCount: merged.profile.records.length,
        snapshotId: merged.snapshotId,
        message: `成功同步 UID ${merged.profile.uid}（新增 ${merged.addedCount} 条）`
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      mainWindow?.webContents.send('import:progress', {
        stage: 'error',
        fetchedCount: 0,
        message: msg
      })
      return { success: false, addedCount: 0, totalCount: 0, message: msg }
    }
  })

  // Clipboard Watcher
  ipcMain.handle('clipboard:watch', (_e, enabled: boolean) => {
    if (clipboardTimer) {
      clearInterval(clipboardTimer)
      clipboardTimer = null
    }
    if (enabled) {
      lastClipboardUrl = ''
      clipboardTimer = setInterval(() => {
        const text = clipboard.readText().trim()
        if (!text || text === lastClipboardUrl) return
        const parsed = parseGachaRecordUrl(text)
        if (parsed) {
          lastClipboardUrl = text
          mainWindow?.webContents.send('clipboard:urlDetected', {
            rawUrl: text,
            uid: parsed.playerId,
            region: parsed.region
          })
        }
      }, 1200)
    }
    return enabled
  })

  // Universal File Import / Export
  ipcMain.handle(
    'io:importText',
    (_e, params: { text: string; fileName?: string; targetUid?: string }): ImportResult => {
      try {
        const parsed = universalIO.parseImportText(params.text, params.fileName)
        const targetUid = parsed.uid || params.targetUid || store.getActiveUid()
        if (!targetUid) {
          return {
            success: false,
            addedCount: 0,
            totalCount: 0,
            message: '该文件不含 UID 信息，请先在左上角新建你的 UID 档案后再导入。'
          }
        }
        if (parsed.uid) store.clearDemoProfiles()
        const merged = store.mergeRecords(targetUid, parsed.records, {
          region: parsed.region,
          reason: `导入 ${parsed.format.toUpperCase()} 文件前快照`
        })
        store.setActiveUid(merged.profile.uid)
        return {
          success: true,
          uid: merged.profile.uid,
          addedCount: merged.addedCount,
          totalCount: merged.profile.records.length,
          snapshotId: merged.snapshotId,
          message: `已从 ${parsed.format.toUpperCase()} 导入 ${merged.addedCount} 条新记录（总计 ${merged.profile.records.length} 条）`
        }
      } catch (err) {
        return {
          success: false,
          addedCount: 0,
          totalCount: 0,
          message: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle('io:openImportDialog', async (_e, targetUid?: string): Promise<ImportResult> => {
    const res = await dialog.showOpenDialog({
      title: '选择抽卡记录文件 (JSON / WWGF / UIGF v4 / CSV)',
      filters: [{ name: '抽卡记录文件', extensions: ['json', 'csv'] }],
      properties: ['openFile']
    })
    if (res.canceled || res.filePaths.length === 0) {
      return { success: false, addedCount: 0, totalCount: 0, message: '已取消选择文件。' }
    }
    const filePath = res.filePaths[0]
    const text = fs.readFileSync(filePath, 'utf-8')
    try {
      const parsed = universalIO.parseImportText(text, path.basename(filePath))
      const uid = parsed.uid || targetUid || store.getActiveUid()
      if (!uid) {
        return {
          success: false,
          addedCount: 0,
          totalCount: 0,
          message: '该文件不含 UID 信息，请先在左上角新建你的 UID 档案后再导入。'
        }
      }
      if (parsed.uid) store.clearDemoProfiles()
      const merged = store.mergeRecords(uid, parsed.records, {
        region: parsed.region,
        reason: `文件导入 (${path.basename(filePath)})`
      })
      store.setActiveUid(merged.profile.uid)
      return {
        success: true,
        uid: merged.profile.uid,
        addedCount: merged.addedCount,
        totalCount: merged.profile.records.length,
        snapshotId: merged.snapshotId,
        message: `成功导入 ${merged.addedCount} 条新记录（格式：${parsed.format.toUpperCase()}）`
      }
    } catch (err) {
      return {
        success: false,
        addedCount: 0,
        totalCount: 0,
        message: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle('io:exportGacha', async (_e, uid: string, format: ExportFormat) => {
    const profile = store.getProfile(uid)
    if (!profile) return { success: false, message: '未找到对应 UID 档案。' }
    const { content, extension } = universalIO.serializeExport(profile, format)
    const saveRes = await dialog.showSaveDialog({
      title: `导出 ${format.toUpperCase()} 记录`,
      defaultPath: `WuWa_${uid}_${format}_${Date.now()}.${extension}`,
      filters: [{ name: format.toUpperCase(), extensions: [extension] }]
    })
    if (saveRes.canceled || !saveRes.filePath) {
      return { success: false, message: '已取消导出。' }
    }
    fs.writeFileSync(saveRes.filePath, content, 'utf-8')
    return { success: true, filePath: saveRes.filePath, message: `已导出至 ${saveRes.filePath}` }
  })

  ipcMain.handle('io:savePngDataUrl', async (_e, dataUrl: string, defaultName: string) => {
    const saveRes = await dialog.showSaveDialog({
      title: '保存 2× 高清分享长图',
      defaultPath: defaultName,
      filters: [{ name: 'PNG 图像', extensions: ['png'] }]
    })
    if (saveRes.canceled || !saveRes.filePath) {
      return { success: false, message: '已取消保存。' }
    }
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '')
    fs.writeFileSync(saveRes.filePath, Buffer.from(base64, 'base64'))
    return { success: true, filePath: saveRes.filePath, message: `已保存高清长图至 ${saveRes.filePath}` }
  })

  ipcMain.handle('io:copyPngToClipboard', (_e, dataUrl: string) => {
    const img = nativeImage.createFromDataURL(dataUrl)
    clipboard.writeImage(img)
    return true
  })

  // KuroBBS Sync Adapter
  ipcMain.handle('kuro:status', () => kuroBbs.getStatus())
  ipcMain.handle(
    'kuro:saveToken',
    (_e, params: { token: string; devCode?: string; uid?: string }) => kuroBbs.saveToken(params)
  )
  ipcMain.handle('kuro:clearToken', () => kuroBbs.clearToken())
  ipcMain.handle('kuro:fetchWidget', async (_e, uid?: string) => {
    const res = await kuroBbs.fetchWidgetSummary(uid)
    if (res.success && res.widget) {
      const resolvedUid = (res.widget.uid || res.uid || uid || '').replace(/[^a-zA-Z0-9_-]/g, '')
      if (resolvedUid) {
        const { profile, created } = store.ensureProfile(resolvedUid, {
          label: res.widget.roleName ? `${res.widget.roleName}` : undefined,
          region: 'cn'
        })
        store.saveProfile({ ...profile, kuroWidget: res.widget }, { createSnapshot: false })
        store.setActiveUid(resolvedUid)
        return { ...res, uid: resolvedUid, profileCreated: created }
      }
    }
    return res
  })
  ipcMain.handle('kuro:importWidgetJson', (_e, uid: string, jsonText: string) => {
    try {
      const widget = kuroBbs.parseWidgetPayload(jsonText, uid, 'kuro-json')
      const resolvedUid = (widget.uid || uid || store.getActiveUid()).replace(/[^a-zA-Z0-9_-]/g, '')
      if (resolvedUid) {
        const { profile } = store.ensureProfile(resolvedUid, {
          label: widget.roleName || undefined,
          region: 'cn'
        })
        store.saveProfile({ ...profile, kuroWidget: widget }, { createSnapshot: false })
        store.setActiveUid(resolvedUid)
      }
      return { success: true, uid: resolvedUid || undefined, message: '已解析并保存库街区总览 JSON', widget }
    } catch (err) {
      return {
        success: false,
        message: `总览 JSON 解析失败：${err instanceof Error ? err.message : String(err)}`
      }
    }
  })
  ipcMain.handle('kuro:openLoginWindow', async (_e, uid?: string) => {
    const kuroTargetUrl = 'https://www.kurobbs.com/mc/home/9'
    const iconPath = resolveWindowIconPath()
    return await new Promise<{ success: boolean; message: string; hasToken?: boolean }>((resolve) => {
      const authWin = new BrowserWindow({
        width: 1080,
        height: 760,
        parent: mainWindow ?? undefined,
        title: '库街区安全登录 · 登录完成后将自动加密提取 Token',
        autoHideMenuBar: true,
        backgroundColor: '#0e1117',
        ...(iconPath ? { icon: iconPath } : {}),
        webPreferences: {
          partition: 'persist:kuro-auth',
          contextIsolation: true,
          nodeIntegration: false
        }
      })
      authWin.setMenu(null)
      authWin.webContents.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      )

      const authSession = authWin.webContents.session
      let settled = false
      let triedSystemProxyFallback = false
      const cleanup = () => {
        try {
          authSession.webRequest.onBeforeSendHeaders(null)
        } catch {
          // ignore
        }
      }
      const isValidCapturedToken = (val: unknown): val is string => {
        if (typeof val !== 'string') return false
        const clean = val.trim()
        if (clean.length < 16) return false
        const lower = clean.toLowerCase()
        if (lower === 'null' || lower === 'undefined' || lower.startsWith('bearer null')) return false
        return true
      }

      const commitCapturedToken = (token: string, devCode?: string) => {
        if (!isValidCapturedToken(token) || settled) return
        const clean = token.trim()
        settled = true
        cleanup()
        kuroBbs.saveToken({ token: clean, devCode: devCode?.trim() || undefined, uid })
        if (!authWin.isDestroyed()) authWin.close()
        resolve({
          success: true,
          hasToken: true,
          message: '已自动捕获库街区登录 Token 并通过 Windows DPAPI 加密保存，正在自动同步数据...'
        })
      }

      authWin.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) {
          void authWin.loadURL(url)
        }
        return { action: 'deny' }
      })

      // 方式 A：监听发往 *.kurobbs.com 的请求头，精准捕获真实登录 JWT token 与 devCode
      authSession.webRequest.onBeforeSendHeaders(
        { urls: ['https://*.kurobbs.com/*'] },
        (details, callback) => {
          const hdrToken =
            details.requestHeaders.token ||
            details.requestHeaders.Token ||
            details.requestHeaders.TOKEN
          const hdrDevCode =
            details.requestHeaders.devCode ||
            details.requestHeaders.devcode ||
            details.requestHeaders.DevCode ||
            details.requestHeaders.did ||
            details.requestHeaders.Did ||
            details.requestHeaders.DID
          if (isValidCapturedToken(hdrToken)) {
            commitCapturedToken(hdrToken, typeof hdrDevCode === 'string' ? hdrDevCode : undefined)
          }
          callback({ requestHeaders: details.requestHeaders })
        }
      )

      // 方式 B：检查 Cookie 与 localStorage
      const tryExtractToken = async () => {
        try {
          const cookies = await authSession.cookies.get({ domain: 'kurobbs.com' })
          const cookieToken = cookies.find((c) => c.name === 'token' || c.name === 'user_token')?.value
          const lsData = (await authWin.webContents
            .executeJavaScript(
              `(() => {
                try {
                  return {
                    token: localStorage.getItem('token') || localStorage.getItem('kuro_token') || localStorage.getItem('user_token') || '',
                    devCode: localStorage.getItem('devCode') || localStorage.getItem('did') || localStorage.getItem('kuro_devCode') || ''
                  };
                } catch { return { token: '', devCode: '' }; }
              })()`
            )
            .catch(() => ({ token: '', devCode: '' }))) as { token?: string; devCode?: string }

          const token = (lsData?.token || cookieToken || '').trim()
          if (token && token.length >= 16) {
            commitCapturedToken(token, lsData?.devCode)
          }
        } catch {
          // wait for login completion
        }
      }

      authWin.webContents.on('did-fail-load', (_ev, errorCode, errorDesc, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3 || authWin.isDestroyed()) return
        if (!triedSystemProxyFallback) {
          triedSystemProxyFallback = true
          void authSession
            .setProxy({ mode: 'system' })
            .then(() => {
              if (!authWin.isDestroyed()) {
                void authWin.loadURL(validatedURL && /^https?:\/\//i.test(validatedURL) ? validatedURL : kuroTargetUrl)
              }
            })
            .catch(() => undefined)
          return
        }
        const safeErr = String(errorDesc || `ERR_${errorCode}`).replace(/[<>&"]/g, '')
        const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
          body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0e1117;color:#f1f5f9;font-family:"Segoe UI Variable","Microsoft YaHei UI",sans-serif}
          .box{max-width:440px;padding:28px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(232,199,123,.32);text-align:center}
          h2{margin:0 0 10px;font-size:18px;color:#e8c77b}
          p{margin:0 0 16px;font-size:13px;line-height:1.6;color:#94a3b8}
          code{display:block;margin:0 0 18px;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.35);color:#fb7185;font-size:12px}
          button{cursor:pointer;border:0;border-radius:10px;padding:10px 20px;font-weight:700;font-size:13px;background:#e8c77b;color:#0b0d12}
          button:hover{filter:brightness(1.08)}
        </style></head><body><div class="box">
          <h2>无法加载库街区登录页</h2>
          <p>已尝试直连与系统代理模式均未成功，请检查网络连接或暂时关闭异常代理规则后重试，也可返回主窗口手动粘贴 Token。</p>
          <code>${safeErr}</code>
          <button onclick="location.href='${kuroTargetUrl}'">重新加载库街区</button>
        </div></body></html>`
        void authWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      })

      authWin.webContents.on('did-navigate', () => void tryExtractToken())
      authWin.webContents.on('did-finish-load', () => void tryExtractToken())
      authWin.on('closed', () => {
        cleanup()
        if (!settled) {
          settled = true
          resolve({
            success: false,
            message: '登录窗口已关闭，未检测到有效库街区 Token（如已登录可重新打开或手动粘贴）。'
          })
        }
      })

      // 清除旧的过期 Cookie/LocalStorage，确保重新登录必定捕获全新 Token；默认直连绕过 VPN 分流导致的白屏
      void authSession
        .clearStorageData({ storages: ['cookies', 'localstorage'] })
        .catch(() => undefined)
        .then(() => authSession.setProxy({ mode: 'direct' }).catch(() => undefined))
        .finally(() => {
          if (!authWin.isDestroyed()) {
            void authWin.loadURL(kuroTargetUrl)
          }
        })
    })
  })
  ipcMain.handle('kuro:syncResonators', async (_e, uid?: string) => {
    const res = await kuroBbs.syncResonators(uid)
    const resolvedUid = (res.uid || uid || store.getActiveUid() || '').replace(/[^a-zA-Z0-9_-]/g, '')
    const hasSyncedData =
      res.importedEchoes.length > 0 ||
      Object.keys(res.importedBuilds).length > 0 ||
      (res.syncedResonators?.length ?? 0) > 0

    if (res.success && resolvedUid) {
      const { profile, created } = store.ensureProfile(resolvedUid, {
        label: res.roleName || undefined,
        region: 'cn'
      })
      if (hasSyncedData) {
        if (!created && (profile.echoInventory.length > 0 || Object.keys(profile.builds).length > 0)) {
          store.createSnapshot(resolvedUid, '库街区声骸同步前快照')
        }
        const syncedResIds = new Set(Object.keys(res.importedBuilds))
        // 幂等替换旧的库街区同步声骸，保留用户手动录入/强化模拟声骸
        const preservedEchoes = profile.echoInventory.filter(
          (e) => !(e.id.startsWith('kuro_') && e.equippedBy && syncedResIds.has(e.equippedBy))
        )
        const mergedProfile: UidProfile = {
          ...profile,
          echoInventory: [...res.importedEchoes, ...preservedEchoes],
          builds: { ...profile.builds, ...res.importedBuilds },
          syncedResonators: res.syncedResonators ?? profile.syncedResonators
        }
        store.saveProfile(mergedProfile, { createSnapshot: false })
      }
      store.setActiveUid(resolvedUid)
      return { ...res, uid: resolvedUid }
    }
    return res
  })

  ipcMain.handle('kuro:importJsonPayload', (_e, uid: string, jsonText: string) => {
    try {
      const payload = JSON.parse(jsonText.replace(/^\uFEFF/, '')) as Record<string, unknown>
      const res = kuroBbs.parseKuroPayload(payload)
      const dataObj =
        payload?.data && typeof payload.data === 'object'
          ? (payload.data as Record<string, unknown>)
          : undefined
      const payloadUid = String(
        payload?.roleId ?? payload?.uid ?? dataObj?.roleId ?? dataObj?.uid ?? ''
      )
      const resolvedUid = (uid || payloadUid || store.getActiveUid() || '').replace(
        /[^a-zA-Z0-9_-]/g,
        ''
      )
      if (res.success && !resolvedUid) {
        return {
          success: false,
          message: '该 JSON 不含 UID 信息，请先在左上角新建 UID 档案后再导入。',
          importedEchoes: [],
          importedBuilds: {}
        }
      }
      const hasSyncedData =
        res.importedEchoes.length > 0 ||
        Object.keys(res.importedBuilds).length > 0 ||
        (res.syncedResonators?.length ?? 0) > 0
      if (res.success && resolvedUid) {
        const { profile } = store.ensureProfile(resolvedUid, { region: 'cn' })
        if (hasSyncedData) {
          store.createSnapshot(resolvedUid, '导入库街区/声骸 JSON 前快照')
          const mergedProfile: UidProfile = {
            ...profile,
            echoInventory: [...res.importedEchoes, ...profile.echoInventory],
            builds: { ...profile.builds, ...res.importedBuilds },
            syncedResonators: res.syncedResonators ?? profile.syncedResonators
          }
          store.saveProfile(mergedProfile, { createSnapshot: false })
        }
        store.setActiveUid(resolvedUid)
        return { ...res, uid: resolvedUid }
      }
      return res
    } catch (err) {
      return {
        success: false,
        message: `JSON 解析失败：${err instanceof Error ? err.message : String(err)}`,
        importedEchoes: [],
        importedBuilds: {}
      }
    }
  })

  // Local Character Art Cache & Pixiv Artwork Downloader
  ipcMain.handle('art:getAll', () => artCache.getAllArt())
  ipcMain.handle(
    'art:importPixivOrUrl',
    (_e, params: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }) =>
      artCache.importFromPixivOrUrl(params)
  )
  ipcMain.handle(
    'art:pickLocalFile',
    async (_e, params: { resonatorId: string; slot: 'avatar' | 'splash' }) => {
      const res = await dialog.showOpenDialog({
        title: `选择角色${params.slot === 'splash' ? '全身立绘/美图' : '头像'}图片`,
        filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
        properties: ['openFile']
      })
      if (res.canceled || res.filePaths.length === 0) {
        return { success: false, message: '已取消选择图片。' }
      }
      try {
        const entry = artCache.saveLocalFile({
          resonatorId: params.resonatorId,
          slot: params.slot,
          sourceFilePath: res.filePaths[0]
        })
        return { success: true, message: '已成功保存至本机离线立绘缓存！', entry }
      } catch (err) {
        return {
          success: false,
          message: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )
  ipcMain.handle('art:clear', (_e, resonatorId: string, slot?: 'avatar' | 'splash') =>
    artCache.clearArt(resonatorId, slot)
  )
  ipcMain.handle('updater:check', () => githubUpdater.checkForUpdates())
  ipcMain.handle(
    'updater:downloadAndInstall',
    (_e, downloadUrl: string, assetName: string) =>
      githubUpdater.downloadAndInstallUpdate(
        downloadUrl,
        assetName,
        (progress) => {
          mainWindow?.webContents.send('updater:progress', progress)
        },
        {
          tempDir: app.getPath('temp'),
          onLaunch: () => {
            setTimeout(() => app.quit(), 450)
          }
        }
      )
  )
  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url)
      return true
    }
    return false
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (clipboardTimer) clearInterval(clipboardTimer)
  if (process.platform !== 'darwin') app.quit()
})
