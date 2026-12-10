import fs from 'fs'
import path from 'path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron'
import type { AppearanceSettings, HotRulesBundle, ImportResult, UidProfile } from '../shared/types/domain'
import { GachaApiConnector } from './connectors/gachaApiConnector'
import { CHROME_UA, stripBom } from './connectors/http'
import { KuroBbsConnector, type KuroSyncResult } from './connectors/kuroBbsConnector'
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

const sanitizeUid = (uid?: string): string => (uid ?? '').replace(/[^a-zA-Z0-9_-]/g, '').trim()

function resolveWindowIconPath(): string | undefined {
  const roots = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.ico'), path.join(process.resourcesPath, 'icon.png'), path.join(process.resourcesPath, 'app-icon.png'), path.join(__dirname, '../renderer/app-icon.png')]
    : [path.join(__dirname, '../../build/icon.ico'), path.join(__dirname, '../../build/icon.png'), path.join(__dirname, '../renderer/app-icon.png')]
  return roots.find((p) => fs.existsSync(p))
}

function createWindow(): void {
  const icon = resolveWindowIconPath()
  mainWindow = new BrowserWindow({
    width: 1420, height: 900, minWidth: 1120, minHeight: 720,
    frame: false, titleBarStyle: 'hidden', backgroundColor: '#0b0d12', show: false,
    ...(icon ? { icon } : {}),
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), sandbox: false, contextIsolation: true, nodeIntegration: false }
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function isValidCapturedToken(val: unknown): val is string {
  if (typeof val !== 'string') return false
  const clean = val.trim()
  if (clean.length < 16) return false
  const lower = clean.toLowerCase()
  return lower !== 'null' && lower !== 'undefined' && !lower.startsWith('bearer null')
}

function openKuroLoginWindow(kuroBbs: KuroBbsConnector, uid?: string): Promise<{ success: boolean; message: string; hasToken?: boolean }> {
  const kuroTargetUrl = 'https://www.kurobbs.com/mc/home/9'
  const icon = resolveWindowIconPath()
  return new Promise((resolve) => {
    const authWin = new BrowserWindow({
      width: 1080, height: 760, parent: mainWindow ?? undefined,
      title: '库街区安全登录 · 登录完成后将自动加密提取 Token',
      autoHideMenuBar: true, backgroundColor: '#0e1117', ...(icon ? { icon } : {}),
      webPreferences: { partition: 'persist:kuro-auth', contextIsolation: true, nodeIntegration: false }
    })
    authWin.setMenu(null)
    authWin.webContents.setUserAgent(CHROME_UA)

    const authSession = authWin.webContents.session
    let settled = false
    let triedSystemProxy = false
    const cleanup = () => { try { authSession.webRequest.onBeforeSendHeaders(null) } catch { /* ignore */ } }
    const commit = (token: string, devCode?: string) => {
      if (!isValidCapturedToken(token) || settled) return
      settled = true; cleanup()
      kuroBbs.saveToken({ token: token.trim(), devCode: devCode?.trim() || undefined, uid })
      if (!authWin.isDestroyed()) authWin.close()
      resolve({ success: true, hasToken: true, message: '已自动捕获库街区登录 Token 并通过 Windows DPAPI 加密保存，正在自动同步数据...' })
    }

    authWin.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void authWin.loadURL(url)
      return { action: 'deny' }
    })
    authSession.webRequest.onBeforeSendHeaders({ urls: ['https://*.kurobbs.com/*'] }, (details, cb) => {
      const h = details.requestHeaders
      const hdrToken = h.token || h.Token || h.TOKEN
      const hdrDevCode = h.devCode || h.devcode || h.DevCode || h.did || h.Did || h.DID
      if (isValidCapturedToken(hdrToken)) commit(hdrToken, typeof hdrDevCode === 'string' ? hdrDevCode : undefined)
      cb({ requestHeaders: h })
    })

    const tryExtract = async () => {
      try {
        const cookies = await authSession.cookies.get({ domain: 'kurobbs.com' })
        const cookieToken = cookies.find((c) => c.name === 'token' || c.name === 'user_token')?.value
        const ls = (await authWin.webContents
          .executeJavaScript(`(()=>{try{return{token:localStorage.getItem('token')||localStorage.getItem('kuro_token')||localStorage.getItem('user_token')||'',devCode:localStorage.getItem('devCode')||localStorage.getItem('did')||localStorage.getItem('kuro_devCode')||''}}catch{return{token:'',devCode:''}}})()`)
          .catch(() => ({ token: '', devCode: '' }))) as { token?: string; devCode?: string }
        const token = (ls?.token || cookieToken || '').trim()
        if (isValidCapturedToken(token)) commit(token, ls?.devCode)
      } catch { /* wait */ }
    }

    authWin.webContents.on('did-fail-load', (_ev, code, desc, url, isMain) => {
      if (!isMain || code === -3 || authWin.isDestroyed()) return
      if (!triedSystemProxy) {
        triedSystemProxy = true
        void authSession.setProxy({ mode: 'system' })
          .then(() => { if (!authWin.isDestroyed()) void authWin.loadURL(url && /^https?:\/\//i.test(url) ? url : kuroTargetUrl) })
          .catch(() => undefined)
        return
      }
      const safeErr = String(desc || `ERR_${code}`).replace(/[<>&"]/g, '')
      const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0e1117;color:#f1f5f9;font-family:"Segoe UI Variable","Microsoft YaHei UI",sans-serif}.box{max-width:440px;padding:28px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(232,199,123,.32);text-align:center}h2{margin:0 0 10px;font-size:18px;color:#e8c77b}p{margin:0 0 16px;font-size:13px;line-height:1.6;color:#94a3b8}code{display:block;margin:0 0 18px;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.35);color:#fb7185;font-size:12px}button{cursor:pointer;border:0;border-radius:10px;padding:10px 20px;font-weight:700;font-size:13px;background:#e8c77b;color:#0b0d12}</style></head><body><div class="box"><h2>无法加载库街区登录页</h2><p>已尝试直连与系统代理模式均未成功，请检查网络连接或返回主窗口手动粘贴 Token。</p><code>${safeErr}</code><button onclick="location.href='${kuroTargetUrl}'">重新加载库街区</button></div></body></html>`
      void authWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    })

    authWin.webContents.on('did-navigate', () => void tryExtract())
    authWin.webContents.on('did-finish-load', () => void tryExtract())
    authWin.on('closed', () => {
      cleanup()
      if (!settled) { settled = true; resolve({ success: false, message: '登录窗口已关闭，未检测到有效库街区 Token（如已登录可重新打开或手动粘贴）。' }) }
    })

    void authSession.clearStorageData({ storages: ['cookies', 'localstorage'] })
      .catch(() => undefined)
      .then(() => authSession.setProxy({ mode: 'direct' }).catch(() => undefined))
      .finally(() => { if (!authWin.isDestroyed()) void authWin.loadURL(kuroTargetUrl) })
  })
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

  let pkgVersion = app.getVersion()
  let repoSlug = ''
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf-8')) as { version?: string; repository?: { url?: string } | string }
    if (pkg.version) pkgVersion = pkg.version
    const rawRepo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || ''
    repoSlug = rawRepo.match(/github\.com[/:]([^/]+\/[^/.]+)/i)?.[1] ?? ''
  } catch { /* ignore */ }
  const githubUpdater = new GitHubUpdateConnector(pkgVersion, repoSlug)

  const importRecordsText = (text: string, fileName?: string, targetUid?: string, reason?: string): ImportResult => {
    try {
      const parsed = universalIO.parseImportText(text, fileName)
      const uid = parsed.uid || targetUid || store.getActiveUid()
      if (!uid) return { success: false, addedCount: 0, totalCount: 0, message: '该文件不含 UID 信息，请先在左上角新建你的 UID 档案后再导入。' }
      if (parsed.uid) store.clearDemoProfiles()
      const merged = store.mergeRecords(uid, parsed.records, { region: parsed.region, reason: reason ?? `导入 ${parsed.format.toUpperCase()} 文件前快照` })
      store.setActiveUid(merged.profile.uid)
      return { success: true, uid: merged.profile.uid, addedCount: merged.addedCount, totalCount: merged.profile.records.length, snapshotId: merged.snapshotId, message: `已从 ${parsed.format.toUpperCase()} 导入 ${merged.addedCount} 条新记录（总计 ${merged.profile.records.length} 条）` }
    } catch (err) {
      return { success: false, addedCount: 0, totalCount: 0, message: err instanceof Error ? err.message : String(err) }
    }
  }

  const persistKuroSync = (resolvedUid: string, res: KuroSyncResult, reason: string) => {
    const { profile, created } = store.ensureProfile(resolvedUid, { label: res.roleName || undefined, region: 'cn' })
    const hasData = res.importedEchoes.length > 0 || Object.keys(res.importedBuilds).length > 0 || (res.syncedResonators?.length ?? 0) > 0
    if (hasData) {
      if (!created && (profile.echoInventory.length > 0 || Object.keys(profile.builds).length > 0)) store.createSnapshot(resolvedUid, reason)
      const syncedIds = new Set(Object.keys(res.importedBuilds))
      const preserved = profile.echoInventory.filter((e) => !(e.id.startsWith('kuro_') && e.equippedBy && syncedIds.has(e.equippedBy)))
      store.saveProfile({
        ...profile,
        echoInventory: [...res.importedEchoes, ...preserved],
        builds: { ...profile.builds, ...res.importedBuilds },
        syncedResonators: res.syncedResonators ?? profile.syncedResonators
      }, { createSnapshot: false })
    }
    store.setActiveUid(resolvedUid)
  }

  const h = ipcMain.handle.bind(ipcMain)
  h('window:minimize', () => mainWindow?.minimize())
  h('window:maximize', () => { if (!mainWindow) return false; if (mainWindow.isMaximized()) { mainWindow.unmaximize(); return false } mainWindow.maximize(); return true })
  h('window:close', () => mainWindow?.close())
  h('connectors:list', () => registry.listDescriptors())

  h('profiles:list', () => ({ activeUid: store.getActiveUid(), profiles: store.listProfiles() }))
  h('profiles:get', (_e, uid?: string) => store.getProfile(uid || store.getActiveUid()))
  h('profiles:switch', (_e, uid: string) => { store.setActiveUid(uid); return store.getProfile(uid) })
  h('profiles:save', (_e, profile: UidProfile, createSnapshot = false, reason?: string) => ({
    snapshot: store.saveProfile(profile, { createSnapshot, snapshotReason: reason }),
    profile: store.getProfile(profile.uid)
  }))
  h('profiles:create', (_e, params: { uid: string; label: string; region: 'cn' | 'global' }) => {
    const cleanUid = sanitizeUid(params.uid)
    if (!cleanUid) throw new Error('请输入有效的数字 UID')
    const { profile } = store.ensureProfile(cleanUid, { label: params.label, region: params.region })
    if (params.label.trim() && params.label.trim() !== profile.label) store.saveProfile({ ...profile, label: params.label.trim() }, { createSnapshot: false })
    store.setActiveUid(cleanUid)
    return store.getProfile(cleanUid)
  })
  h('profiles:clearDemos', () => {
    const removed = store.clearDemoProfiles()
    const profiles = store.listProfiles()
    const activeUid = profiles[0]?.uid ?? ''
    if (activeUid) store.setActiveUid(activeUid)
    return { removed, activeUid, profiles }
  })
  h('profiles:delete', (_e, uid: string) => {
    const ok = store.deleteProfile(uid)
    const remaining = store.listProfiles()
    if (remaining.length > 0 && store.getActiveUid() === uid) store.setActiveUid(remaining[0].uid)
    return { ok, activeUid: remaining.length > 0 ? store.getActiveUid() : '' }
  })
  h('snapshots:list', (_e, uid: string) => store.listSnapshots(uid))
  h('snapshots:create', (_e, uid: string, reason: string) => store.createSnapshot(uid, reason))
  h('snapshots:restore', (_e, uid: string, snapshotId: string) => store.restoreSnapshot(uid, snapshotId))

  h('appearance:get', () => store.getAppearance())
  h('appearance:save', (_e, settings: AppearanceSettings) => store.saveAppearance(settings))
  h('appearance:pickWallpaper', async () => {
    const res = await dialog.showOpenDialog({ title: '选择终端背景壁纸', filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return null
    try {
      const fp = res.filePaths[0]
      if (fs.statSync(fp).size > 15 * 1024 * 1024) return null
      const ext = path.extname(fp).slice(1).toLowerCase() || 'png'
      return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(fp).toString('base64')}`
    } catch { return null }
  })
  h('rules:get', () => store.getHotRules())
  h('rules:save', (_e, bundle: HotRulesBundle) => store.saveHotRules(bundle))
  h('rules:importFile', async () => {
    const res = await dialog.showOpenDialog({ title: '导入热更新评分/版本规则 JSON', filters: [{ name: 'JSON 规则包', extensions: ['json'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return null
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8')) as Partial<HotRulesBundle>
      const cur = store.getHotRules()
      return store.saveHotRules({ ...cur, ...parsed, versions: parsed.versions ?? cur.versions, customWeightsOverride: { ...cur.customWeightsOverride, ...(parsed.customWeightsOverride ?? {}) } })
    } catch { return null }
  })

  h('game:discover', () => localGame.discoverInstallations())
  h('game:pickDirectory', async () => {
    const res = await dialog.showOpenDialog({ title: '选择鸣潮游戏目录或 Client.log 文件', properties: ['openDirectory'] })
    return res.canceled || !res.filePaths[0] ? null : localGame.inspectDirectory(res.filePaths[0], 'cn', 'manual')
  })
  h('game:readEnvironment', (_e, installPath: string, region: 'cn' | 'global' = 'cn') => localGame.readGameEnvironment(installPath, region))
  h('game:openFolder', async (_e, folderPath: string) => { if (!folderPath || !fs.existsSync(folderPath)) return false; await shell.openPath(folderPath); return true })
  h('gacha:fetchByUrl', async (_e, rawUrl: string): Promise<ImportResult> => {
    try {
      const fetched = await gachaApi.fetchByUrl(rawUrl, (ev) => mainWindow?.webContents.send('import:progress', ev))
      store.clearDemoProfiles()
      const merged = store.mergeRecords(fetched.uid, fetched.records, { region: fetched.region, reason: '官方唤取接口拉取前快照' })
      store.setActiveUid(merged.profile.uid)
      mainWindow?.webContents.send('import:progress', { stage: 'done', fetchedCount: fetched.records.length, message: `导入完成：新增 ${merged.addedCount} 条，共 ${merged.profile.records.length} 条。` })
      return { success: true, uid: merged.profile.uid, addedCount: merged.addedCount, totalCount: merged.profile.records.length, snapshotId: merged.snapshotId, message: `成功同步 UID ${merged.profile.uid}（新增 ${merged.addedCount} 条）` }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      mainWindow?.webContents.send('import:progress', { stage: 'error', fetchedCount: 0, message })
      return { success: false, addedCount: 0, totalCount: 0, message }
    }
  })

  h('clipboard:watch', (_e, enabled: boolean) => {
    if (clipboardTimer) { clearInterval(clipboardTimer); clipboardTimer = null }
    if (enabled) {
      lastClipboardUrl = ''
      clipboardTimer = setInterval(() => {
        const text = clipboard.readText().trim()
        if (!text || text === lastClipboardUrl) return
        const parsed = parseGachaRecordUrl(text)
        if (parsed) { lastClipboardUrl = text; mainWindow?.webContents.send('clipboard:urlDetected', { rawUrl: text, uid: parsed.playerId, region: parsed.region }) }
      }, 1200)
    }
    return enabled
  })
  h('io:importText', (_e, p: { text: string; fileName?: string; targetUid?: string }) => importRecordsText(p.text, p.fileName, p.targetUid))
  h('io:openImportDialog', async (_e, targetUid?: string): Promise<ImportResult> => {
    const res = await dialog.showOpenDialog({ title: '选择抽卡记录文件 (JSON / WWGF / UIGF v4 / CSV)', filters: [{ name: '抽卡记录文件', extensions: ['json', 'csv'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return { success: false, addedCount: 0, totalCount: 0, message: '已取消选择文件。' }
    const fp = res.filePaths[0]
    return importRecordsText(fs.readFileSync(fp, 'utf-8'), path.basename(fp), targetUid, `文件导入 (${path.basename(fp)})`)
  })
  h('io:exportGacha', async (_e, uid: string, format: ExportFormat) => {
    const profile = store.getProfile(uid)
    if (!profile) return { success: false, message: '未找到对应 UID 档案。' }
    const { content, extension } = universalIO.serializeExport(profile, format)
    const saveRes = await dialog.showSaveDialog({ title: `导出 ${format.toUpperCase()} 记录`, defaultPath: `WuWa_${uid}_${format}_${Date.now()}.${extension}`, filters: [{ name: format.toUpperCase(), extensions: [extension] }] })
    if (saveRes.canceled || !saveRes.filePath) return { success: false, message: '已取消导出。' }
    fs.writeFileSync(saveRes.filePath, content, 'utf-8')
    return { success: true, filePath: saveRes.filePath, message: `已导出至 ${saveRes.filePath}` }
  })
  h('io:savePngDataUrl', async (_e, dataUrl: string, defaultName: string) => {
    const saveRes = await dialog.showSaveDialog({ title: '保存 2× 高清分享长图', defaultPath: defaultName, filters: [{ name: 'PNG 图像', extensions: ['png'] }] })
    if (saveRes.canceled || !saveRes.filePath) return { success: false, message: '已取消保存。' }
    fs.writeFileSync(saveRes.filePath, Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'))
    return { success: true, filePath: saveRes.filePath, message: `已保存高清长图至 ${saveRes.filePath}` }
  })
  h('io:copyPngToClipboard', (_e, dataUrl: string) => { clipboard.writeImage(nativeImage.createFromDataURL(dataUrl)); return true })

  h('kuro:status', () => kuroBbs.getStatus())
  h('kuro:saveToken', (_e, p: { token: string; devCode?: string; uid?: string }) => kuroBbs.saveToken(p))
  h('kuro:clearToken', () => kuroBbs.clearToken())
  h('kuro:openLoginWindow', (_e, uid?: string) => openKuroLoginWindow(kuroBbs, uid))
  h('kuro:fetchWidget', async (_e, uid?: string) => {
    const res = await kuroBbs.fetchWidgetSummary(uid)
    const resolvedUid = res.success && res.widget ? sanitizeUid(res.widget.uid || res.uid || uid) : ''
    if (res.success && res.widget && resolvedUid) {
      const { profile, created } = store.ensureProfile(resolvedUid, { label: res.widget.roleName || undefined, region: 'cn' })
      store.saveProfile({ ...profile, kuroWidget: res.widget }, { createSnapshot: false })
      store.setActiveUid(resolvedUid)
      return { ...res, uid: resolvedUid, profileCreated: created }
    }
    return res
  })
  h('kuro:importWidgetJson', (_e, uid: string, jsonText: string) => {
    try {
      const widget = kuroBbs.parseWidgetPayload(jsonText, uid, 'kuro-json')
      const resolvedUid = sanitizeUid(widget.uid || uid || store.getActiveUid())
      if (resolvedUid) {
        const { profile } = store.ensureProfile(resolvedUid, { label: widget.roleName || undefined, region: 'cn' })
        store.saveProfile({ ...profile, kuroWidget: widget }, { createSnapshot: false })
        store.setActiveUid(resolvedUid)
      }
      return { success: true, uid: resolvedUid || undefined, message: '已解析并保存库街区总览 JSON', widget }
    } catch (err) {
      return { success: false, message: `总览 JSON 解析失败：${err instanceof Error ? err.message : String(err)}` }
    }
  })
  h('kuro:syncResonators', async (_e, uid?: string) => {
    const res = await kuroBbs.syncResonators(uid)
    const resolvedUid = sanitizeUid(res.uid || uid || store.getActiveUid())
    if (res.success && resolvedUid) { persistKuroSync(resolvedUid, res, '库街区声骸同步前快照'); return { ...res, uid: resolvedUid } }
    return res
  })
  h('kuro:importJsonPayload', (_e, uid: string, jsonText: string) => {
    try {
      const payload = JSON.parse(stripBom(jsonText)) as Record<string, unknown>
      const res = kuroBbs.parseKuroPayload(payload)
      const dataObj = payload?.data && typeof payload.data === 'object' ? (payload.data as Record<string, unknown>) : undefined
      const resolvedUid = sanitizeUid(uid || String(payload?.roleId ?? payload?.uid ?? dataObj?.roleId ?? dataObj?.uid ?? '') || store.getActiveUid())
      if (res.success && !resolvedUid) return { success: false, message: '该 JSON 不含 UID 信息，请先在左上角新建 UID 档案后再导入。', importedEchoes: [], importedBuilds: {} }
      if (res.success && resolvedUid) { persistKuroSync(resolvedUid, res, '导入库街区/声骸 JSON 前快照'); return { ...res, uid: resolvedUid } }
      return res
    } catch (err) {
      return { success: false, message: `JSON 解析失败：${err instanceof Error ? err.message : String(err)}`, importedEchoes: [], importedBuilds: {} }
    }
  })

  h('art:getAll', () => artCache.getAllArt())
  h('art:importPixivOrUrl', (_e, p: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }) => artCache.importFromPixivOrUrl(p))
  h('art:pickLocalFile', async (_e, p: { resonatorId: string; slot: 'avatar' | 'splash' }) => {
    const res = await dialog.showOpenDialog({ title: `选择角色${p.slot === 'splash' ? '全身立绘/美图' : '头像'}图片`, filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return { success: false, message: '已取消选择图片。' }
    try { return { success: true, message: '已成功保存至本机离线立绘缓存！', entry: artCache.saveLocalFile({ ...p, sourceFilePath: res.filePaths[0] }) } }
    catch (err) { return { success: false, message: err instanceof Error ? err.message : String(err) } }
  })
  h('art:clear', (_e, resonatorId: string, slot?: 'avatar' | 'splash') => artCache.clearArt(resonatorId, slot))
  h('updater:check', () => githubUpdater.checkForUpdates())
  h('updater:downloadAndInstall', (_e, downloadUrl: string, assetName: string) =>
    githubUpdater.downloadAndInstallUpdate(
      downloadUrl, assetName,
      (progress) => mainWindow?.webContents.send('updater:progress', progress),
      { tempDir: app.getPath('temp'), onLaunch: () => setTimeout(() => app.quit(), 450) }
    )
  )
  h('shell:openExternal', async (_e, url: string) => { if (!/^https?:\/\//i.test(url)) return false; await shell.openExternal(url); return true })

  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => {
  if (clipboardTimer) clearInterval(clipboardTimer)
  if (process.platform !== 'darwin') app.quit()
})
