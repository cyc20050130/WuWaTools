import { create } from 'zustand'
import { applyElementTheme } from '@renderer/components/wuwa/elementTheme'
import {
  DEFAULT_VERSION_WINDOWS,
  applyCatalogOverride,
  getCatalogMeta,
  getCatalogRevision,
  getResonatorById,
  getResonatorByName
} from '@shared/data/wuwaCatalog'
import { sortRecordsChronologically } from '@shared/engines/gachaAnalytics'
import type {
  AppearanceSettings, BackupSyncResult, EchoItem, EchoWeightConfig, GameEnvironmentSnapshot, GameInstallInfo,
  GitHubReleaseInfo, HotRulesBundle, ImportProgressEvent, ImportResult, KuroBbsStatus, KuroSmsResult,
  KuroWidgetSummary, PlannerInput, ProfileSummary, RemoteCatalogSyncResult, ResonatorArtEntry,
  ResonatorArtMap, ResonatorBuild, SnapshotMeta, UidProfile, UpdateDownloadProgress, ViewTab, WebDavStatus
} from '@shared/types/domain'

const FALLBACK_APPEARANCE: AppearanceSettings = {
  themeId: 'solis-obsidian', syncSystemTheme: false, cornerStyle: 'rounded', customAccent: null,
  wallpaperDataUrl: null, glassOpacity: 0.44, glassBlur: 24, motionQuality: 'ultra',
  maskUidByDefault: false, useWebGLShader: true
}

const FALLBACK_RULES: HotRulesBundle = {
  rulesVersion: '2026.12.01', updatedAt: new Date().toISOString(),
  versions: DEFAULT_VERSION_WINDOWS, customWeightsOverride: {}
}

export interface ToastNotice { id: string; type: 'info' | 'success' | 'warning' | 'error'; text: string }

interface SolisState {
  initialized: boolean
  activeTab: ViewTab
  activeProfile: UidProfile | null
  profiles: ProfileSummary[]
  snapshots: SnapshotMeta[]
  appearance: AppearanceSettings
  hotRules: HotRulesBundle
  kuroStatus: KuroBbsStatus | null
  kuroWidget: KuroWidgetSummary | null
  kuroSyncing: boolean
  kuroLastError: string | null
  gameInstalls: GameInstallInfo[]
  gameEnvironment: GameEnvironmentSnapshot | null
  clipboardWatching: boolean
  detectedClipboardUrl: { rawUrl: string; uid: string; region: 'cn' | 'global' } | null
  importProgress: ImportProgressEvent | null
  importModalOpen: boolean
  appearanceDrawerOpen: boolean
  shareModalOpen: boolean
  gameLinkModalOpen: boolean
  artGalleryModalOpen: boolean
  artGalleryResonatorId: string
  resonatorArtMap: ResonatorArtMap
  skinEnabledMap: Record<string, boolean>
  selectedResonatorId: string
  focusResonatorId: string | null
  toasts: ToastNotice[]
  updateInfo: GitHubReleaseInfo | null
  updateProgress: UpdateDownloadProgress | null
  checkingUpdate: boolean
  catalogVersion: string
  catalogRevision: number
  catalogSyncing: boolean
  webdavStatus: WebDavStatus | null
  backupBusy: boolean

  initApp: () => Promise<void>
  setActiveTab: (tab: ViewTab) => void
  setSelectedResonatorId: (id: string) => void
  setFocusResonatorId: (id: string | null) => void
  setImportModalOpen: (open: boolean) => void
  setAppearanceDrawerOpen: (open: boolean) => void
  setShareModalOpen: (open: boolean) => void
  setGameLinkModalOpen: (open: boolean) => void
  setArtGalleryModal: (open: boolean, resonatorId?: string) => void
  toggleResonatorSkin: (resonatorId: string) => void
  pushToast: (type: ToastNotice['type'], text: string) => void
  dismissToast: (id: string) => void
  switchProfile: (uid: string) => Promise<void>
  createProfile: (params: { uid: string; label: string; region: 'cn' | 'global' }) => Promise<void>
  deleteProfile: (uid: string) => Promise<void>
  clearDemoProfiles: () => Promise<void>
  refreshActiveProfile: () => Promise<void>
  saveActiveProfile: (next: UidProfile, options?: { createSnapshot?: boolean; reason?: string }) => Promise<void>
  updatePlannerDraft: (patch: Partial<PlannerInput>) => void
  upsertEchoItem: (echo: EchoItem, equipSlot?: { resonatorId: string; slotIndex: number }) => Promise<void>
  deleteEchoItem: (echoId: string) => Promise<void>
  updateResonatorBuild: (resonatorId: string, updater: (prev: ResonatorBuild) => ResonatorBuild) => Promise<void>
  updateCustomWeights: (resonatorId: string, weights: EchoWeightConfig | undefined) => Promise<void>
  refreshSnapshots: () => Promise<void>
  createManualSnapshot: (reason: string) => Promise<void>
  restoreSnapshot: (snapshotId: string) => Promise<void>
  updateAppearance: (patch: Partial<AppearanceSettings>) => Promise<void>
  pickWallpaper: () => Promise<void>
  importHotRules: () => Promise<void>
  discoverGameInstalls: () => Promise<void>
  pickGameDirectory: () => Promise<void>
  readGameEnvironment: (installPath: string, region?: 'cn' | 'global') => Promise<void>
  openFolder: (folderPath: string) => Promise<void>
  fetchGachaByUrl: (url: string) => Promise<void>
  toggleClipboardWatch: (enabled: boolean) => Promise<void>
  clearDetectedClipboardUrl: () => void
  importGachaFromText: (text: string, fileName?: string) => Promise<void>
  openImportFileDialog: () => Promise<void>
  exportGacha: (format: 'json' | 'wwgf' | 'uigf_v4' | 'csv') => Promise<void>
  refreshKuroStatus: () => Promise<void>
  saveKuroToken: (params: { token: string; devCode?: string; uid?: string }) => Promise<void>
  clearKuroToken: () => Promise<void>
  openKuroLoginWindow: () => Promise<void>
  sendKuroSmsCode: (mobile: string, devCode?: string) => Promise<KuroSmsResult | null>
  loginKuroSmsCode: (mobile: string, code: string, devCode?: string) => Promise<boolean>
  fetchKuroWidget: () => Promise<void>
  importKuroWidgetJson: (jsonText: string) => Promise<void>
  syncKuroResonators: () => Promise<void>
  importKuroJsonPayload: (jsonText: string) => Promise<void>
  importArtFromPixivOrUrl: (params: { resonatorId: string; slot: 'avatar' | 'splash'; input: string }) => Promise<boolean>
  pickLocalCharacterArt: (params: { resonatorId: string; slot: 'avatar' | 'splash' }) => Promise<void>
  clearResonatorArt: (resonatorId: string, slot?: 'avatar' | 'splash') => Promise<void>
  checkForUpdates: (silent?: boolean) => Promise<GitHubReleaseInfo | null>
  downloadAndInstallUpdate: () => Promise<void>
  syncRemoteCatalog: (customUrl?: string) => Promise<RemoteCatalogSyncResult | null>
  saveWebDavConfig: (params: { url: string; username: string; password: string }) => Promise<WebDavStatus | null>
  exportEncryptedBackup: (passphrase: string) => Promise<BackupSyncResult | null>
  importEncryptedBackup: (passphrase: string) => Promise<BackupSyncResult | null>
  syncWebDav: (params: { direction: 'upload' | 'download'; passphrase: string }) => Promise<BackupSyncResult | null>
  testWaveplateNotification: () => Promise<void>
}

function parseHexToRgbTuple(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`
}

function applyAppearanceToDom(s: AppearanceSettings): void {
  const root = document.documentElement
  let theme = s.themeId
  if (s.syncSystemTheme) {
    const light = window.matchMedia?.('(prefers-color-scheme: light)').matches
    theme = light ? 'daybreak-light' : theme === 'daybreak-light' ? 'solis-obsidian' : theme
  }
  root.setAttribute('data-theme', theme)
  root.setAttribute('data-corner', s.cornerStyle)
  root.setAttribute('data-motion', s.motionQuality)
  if (s.customAccent) {
    root.style.setProperty('--solis-accent', s.customAccent)
    root.style.setProperty('--solis-glow', `${s.customAccent}55`)
    root.style.setProperty('--ww-element', s.customAccent)
    const rgb = parseHexToRgbTuple(s.customAccent)
    if (rgb) root.style.setProperty('--ww-element-rgb', rgb)
  } else {
    root.style.removeProperty('--solis-accent')
    root.style.removeProperty('--solis-glow')
    root.style.removeProperty('--ww-element')
    root.style.removeProperty('--ww-element-rgb')
  }
  root.style.setProperty('--solis-glass-blur', `${s.glassBlur}px`)
  root.style.setProperty('--ww-glass-blur', `${s.glassBlur}px`)
  root.style.setProperty('--solis-glass-opacity', String(s.glassOpacity))
}

const DEFAULT_FOCUS_RESONATOR_ID = 'aemeath'

function resolveDefaultFocusResonatorId(profile: UidProfile | null): string {
  if (profile) {
    if (profile.records.length > 0) {
      const sorted = sortRecordsChronologically(profile.records)
      for (let i = sorted.length - 1; i >= 0; i--) {
        const rec = sorted[i]
        if (rec.qualityLevel !== 5) continue
        const meta = getResonatorByName(rec.name)
        if (meta && (rec.resourceType === '角色' || meta.rarity === 5)) return meta.id
      }
    }
    if (profile.syncedResonators && profile.syncedResonators.length > 0) {
      for (const sr of profile.syncedResonators) {
        const meta = getResonatorById(sr.id) ?? getResonatorByName(sr.name)
        if (meta) return meta.id
      }
      return profile.syncedResonators[0].id
    }
    const buildId = Object.keys(profile.builds).find((k) => getResonatorById(k))
    if (buildId) return buildId
  }
  return DEFAULT_FOCUS_RESONATOR_ID
}

function syncFocusElementTheme(id: string | null): string | null {
  const meta = id ? (getResonatorById(id) ?? getResonatorByName(id)) : undefined
  applyElementTheme(meta?.element ?? null)
  return meta?.id ?? id
}

const defaultBuild = (resonatorId: string): ResonatorBuild => ({
  resonatorId, level: 90, resonanceChain: 0, weaponName: '千古洑流',
  weaponLevel: 90, weaponRank: 1, equippedEchoIds: [null, null, null, null, null]
})

export const useSolisStore = create<SolisState>((set, get) => {
  let profileSeq = 0
  let initPromise: Promise<void> | null = null

  const handleImport = async (res: ImportResult, ignoreCancel = false) => {
    if (res.success) { await get().refreshActiveProfile(); get().pushToast('success', res.message) }
    else if (!ignoreCancel || !res.message.includes('取消')) get().pushToast('error', res.message)
  }

  const handleArt = (resonatorId: string, res: { success: boolean; message: string; entry?: ResonatorArtEntry }, ignoreCancel = false) => {
    if (res.success && res.entry) {
      set((s) => ({ resonatorArtMap: { ...s.resonatorArtMap, [resonatorId]: res.entry! } }))
      get().pushToast('success', res.message)
      return true
    }
    if (!ignoreCancel || !res.message.includes('取消')) get().pushToast('error', res.message)
    return false
  }

  const hydrateUid = async (uid: string, fallbackProfiles?: ProfileSummary[]) => {
    const seq = ++profileSeq
    const api = window.solisApi!
    const profile = uid ? await api.getProfile(uid) : null
    if (seq !== profileSeq) return
    const [profilesRes, snapshots] = await Promise.all([
      fallbackProfiles ? Promise.resolve({ profiles: fallbackProfiles }) : api.listProfiles(),
      profile ? api.listSnapshots(profile.uid) : Promise.resolve([])
    ])
    if (seq !== profileSeq) return
    const focusResonatorId = syncFocusElementTheme(resolveDefaultFocusResonatorId(profile))
    set({ activeProfile: profile, profiles: profilesRes.profiles, snapshots, kuroWidget: profile?.kuroWidget ?? null, focusResonatorId })
  }

  return {
    initialized: false, activeTab: 'convene', activeProfile: null, profiles: [], snapshots: [],
    appearance: FALLBACK_APPEARANCE, hotRules: FALLBACK_RULES,
    kuroStatus: null, kuroWidget: null, kuroSyncing: false, kuroLastError: null,
    gameInstalls: [], gameEnvironment: null, clipboardWatching: false, detectedClipboardUrl: null,
    importProgress: null, importModalOpen: false, appearanceDrawerOpen: false, shareModalOpen: false,
    gameLinkModalOpen: false, artGalleryModalOpen: false, artGalleryResonatorId: 'cartethyia',
    resonatorArtMap: {}, selectedResonatorId: 'cartethyia', focusResonatorId: DEFAULT_FOCUS_RESONATOR_ID, toasts: [],
    skinEnabledMap: { changli: true, carlotta: true, jinhsi: true, zani: true, sanhua: true },
    updateInfo: null, updateProgress: null, checkingUpdate: false,
    catalogVersion: getCatalogMeta().catalogVersion, catalogRevision: getCatalogRevision(), catalogSyncing: false,
    webdavStatus: null, backupBusy: false,

    pushToast: (type, text) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      set((s) => ({ toasts: [...s.toasts.slice(-3), { id, type, text }] }))
      setTimeout(() => get().dismissToast(id), 4200)
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    initApp: async () => {
      if (get().initialized) return
      if (initPromise) return initPromise
      initPromise = (async () => {
        const api = window.solisApi
        if (!api) {
          applyAppearanceToDom(FALLBACK_APPEARANCE)
          const focusResonatorId = syncFocusElementTheme(DEFAULT_FOCUS_RESONATOR_ID)
          set({ initialized: true, focusResonatorId, kuroStatus: { hasToken: false, endpoint: 'https://api.kurobbs.com', note: '浏览器预览模式' } })
          return
        }
        const [{ activeUid, profiles }, appearance, hotRules, kuroStatus, resonatorArtMap, catalogOverride, webdavStatus] = await Promise.all([
          api.listProfiles(), api.getAppearance(), api.getHotRules(), api.getKuroStatus(), api.getAllResonatorArt(),
          api.getCatalogOverride().catch(() => null),
          api.getWebDavStatus().catch(() => null)
        ])
        if (catalogOverride) applyCatalogOverride(catalogOverride)
        const activeProfile = await api.getProfile(activeUid)
        const snapshots = activeProfile ? await api.listSnapshots(activeProfile.uid) : []
        applyAppearanceToDom(appearance)
        api.onImportProgress((importProgress) => set({ importProgress }))
        api.onClipboardUrlDetected((data) => {
          set({ detectedClipboardUrl: data })
          get().pushToast('info', `检测到剪贴板唤取链接（UID ${data.uid}），可一键导入！`)
        })
        api.onUpdateProgress((updateProgress) => set({ updateProgress }))
        const focusResonatorId = syncFocusElementTheme(resolveDefaultFocusResonatorId(activeProfile))
        set({
          initialized: true, activeProfile, profiles, snapshots, appearance, hotRules,
          kuroStatus, kuroWidget: activeProfile?.kuroWidget ?? null, resonatorArtMap,
          focusResonatorId,
          catalogVersion: getCatalogMeta().catalogVersion, catalogRevision: getCatalogRevision(),
          webdavStatus
        })
        setTimeout(() => void get().checkForUpdates(true), 2800)
      })()
      try {
        await initPromise
      } finally {
        if (!get().initialized) initPromise = null
      }
    },

    setActiveTab: (activeTab) => set({ activeTab }),
    setSelectedResonatorId: (selectedResonatorId) => set({ selectedResonatorId }),
    setFocusResonatorId: (id) => {
      const resolved = syncFocusElementTheme(id)
      set({ focusResonatorId: resolved })
    },
    setImportModalOpen: (importModalOpen) => set({ importModalOpen }),
    setAppearanceDrawerOpen: (appearanceDrawerOpen) => set({ appearanceDrawerOpen }),
    setShareModalOpen: (shareModalOpen) => set({ shareModalOpen }),
    setGameLinkModalOpen: (gameLinkModalOpen) => set({ gameLinkModalOpen }),
    setArtGalleryModal: (artGalleryModalOpen, resonatorId) =>
      set((s) => ({ artGalleryModalOpen, artGalleryResonatorId: resonatorId ?? s.artGalleryResonatorId })),
    toggleResonatorSkin: (id) =>
      set((s) => ({ skinEnabledMap: { ...s.skinEnabledMap, [id]: !(s.skinEnabledMap[id] ?? true) } })),

    switchProfile: async (uid) => {
      if (!window.solisApi) return
      await window.solisApi.switchProfile(uid)
      await hydrateUid(uid)
      get().pushToast('info', `已切换至档案 UID ${uid}`)
    },

    createProfile: async (params) => {
      const cleanUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').trim()
      if (!cleanUid) { get().pushToast('warning', '请输入有效的数字 UID'); return }
      if (!window.solisApi) return
      const seq = ++profileSeq
      const fresh = await window.solisApi.createProfile({ ...params, uid: cleanUid })
      if (seq !== profileSeq) return
      const { profiles } = await window.solisApi.listProfiles()
      if (seq !== profileSeq) return
      const focusResonatorId = syncFocusElementTheme(resolveDefaultFocusResonatorId(fresh))
      set({ activeProfile: fresh, profiles, snapshots: [], kuroWidget: fresh?.kuroWidget ?? null, focusResonatorId })
      get().pushToast('success', `已切换至档案 UID ${cleanUid}`)
    },

    deleteProfile: async (uid) => {
      if (!window.solisApi) return
      const res = await window.solisApi.deleteProfile(uid)
      await hydrateUid(res.activeUid)
      get().pushToast('info', `已删除档案 UID ${uid}`)
    },

    clearDemoProfiles: async () => {
      if (!window.solisApi) return
      const res = await window.solisApi.clearDemoProfiles()
      await hydrateUid(res.activeUid, res.profiles)
      get().pushToast('success', '已清除全部演示档案')
    },

    refreshActiveProfile: async () => {
      const api = window.solisApi
      if (!api) return
      const seq = ++profileSeq
      const prevUid = get().activeProfile?.uid ?? null
      const { activeUid, profiles } = await api.listProfiles()
      if (seq !== profileSeq) return
      const activeProfile = await api.getProfile(activeUid)
      if (seq !== profileSeq) return
      const snapshots = activeProfile ? await api.listSnapshots(activeProfile.uid) : []
      if (seq !== profileSeq) return
      const curFocus = get().focusResonatorId
      const uidChanged = (activeProfile?.uid ?? null) !== prevUid
      const shouldResolveFocus = uidChanged || !curFocus || curFocus === DEFAULT_FOCUS_RESONATOR_ID
      const nextFocus = shouldResolveFocus
        ? syncFocusElementTheme(resolveDefaultFocusResonatorId(activeProfile))
        : syncFocusElementTheme(curFocus)
      set({ activeProfile, profiles, snapshots, kuroWidget: activeProfile?.kuroWidget ?? get().kuroWidget, focusResonatorId: nextFocus })
    },

    saveActiveProfile: async (next, options) => {
      set({ activeProfile: next })
      const api = window.solisApi
      if (!api) return
      await api.saveProfile(next, options?.createSnapshot ?? false, options?.reason)
      const [{ profiles }, snapshots] = await Promise.all([api.listProfiles(), api.listSnapshots(next.uid)])
      set({ profiles, snapshots })
    },

    updatePlannerDraft: (patch) => {
      const cur = get().activeProfile
      if (cur) void get().saveActiveProfile({ ...cur, plannerDraft: { ...(cur.plannerDraft ?? {}), ...patch } })
    },

    upsertEchoItem: async (echo, equipSlot) => {
      const cur = get().activeProfile
      if (!cur) return
      const nextInv = cur.echoInventory.some((e) => e.id === echo.id)
        ? cur.echoInventory.map((e) => (e.id === echo.id ? echo : e))
        : [echo, ...cur.echoInventory]
      const nextBuilds = { ...cur.builds }
      if (equipSlot) {
        const prev = nextBuilds[equipSlot.resonatorId] ?? defaultBuild(equipSlot.resonatorId)
        const slots = [...prev.equippedEchoIds]
        slots[equipSlot.slotIndex] = echo.id
        nextBuilds[equipSlot.resonatorId] = { ...prev, equippedEchoIds: slots }
      }
      await get().saveActiveProfile({ ...cur, echoInventory: nextInv, builds: nextBuilds })
    },

    deleteEchoItem: async (echoId) => {
      const cur = get().activeProfile
      if (!cur) return
      const nextBuilds: Record<string, ResonatorBuild> = {}
      for (const [k, b] of Object.entries(cur.builds)) {
        nextBuilds[k] = { ...b, equippedEchoIds: b.equippedEchoIds.map((id) => (id === echoId ? null : id)) }
      }
      await get().saveActiveProfile(
        { ...cur, echoInventory: cur.echoInventory.filter((e) => e.id !== echoId), builds: nextBuilds },
        { createSnapshot: true, reason: '删除声骸前自动保护' }
      )
      get().pushToast('info', '已删除声骸并保留保护快照')
    },

    updateResonatorBuild: async (resonatorId, updater) => {
      const cur = get().activeProfile
      if (cur) await get().saveActiveProfile({ ...cur, builds: { ...cur.builds, [resonatorId]: updater(cur.builds[resonatorId] ?? defaultBuild(resonatorId)) } })
    },

    updateCustomWeights: async (resonatorId, customWeights) =>
      get().updateResonatorBuild(resonatorId, (prev) => ({ ...prev, customWeights })),

    refreshSnapshots: async () => {
      const cur = get().activeProfile
      if (cur && window.solisApi) set({ snapshots: await window.solisApi.listSnapshots(cur.uid) })
    },

    createManualSnapshot: async (reason) => {
      const cur = get().activeProfile
      if (!cur || !window.solisApi) return
      await window.solisApi.createSnapshot(cur.uid, reason)
      await get().refreshSnapshots()
      get().pushToast('success', '已创建手动防误删快照')
    },

    restoreSnapshot: async (snapshotId) => {
      const cur = get().activeProfile
      if (!cur || !window.solisApi) return
      if (await window.solisApi.restoreSnapshot(cur.uid, snapshotId)) {
        await get().refreshActiveProfile()
        get().pushToast('success', '已成功回滚至所选快照版本')
      }
    },

    updateAppearance: async (patch) => {
      const next: AppearanceSettings = { ...get().appearance, ...patch }
      applyAppearanceToDom(next)
      set({ appearance: next })
      if (window.solisApi) await window.solisApi.saveAppearance(next)
    },

    pickWallpaper: async () => {
      const dataUrl = await window.solisApi?.pickWallpaper()
      if (dataUrl) { await get().updateAppearance({ wallpaperDataUrl: dataUrl }); get().pushToast('success', '已应用自定义壁纸与毛玻璃层') }
    },

    importHotRules: async () => {
      const updated = await window.solisApi?.importHotRulesFile()
      if (updated) { set({ hotRules: updated }); get().pushToast('success', `已免升级热更新规则包 v${updated.rulesVersion}`) }
    },

    discoverGameInstalls: async () => {
      if (!window.solisApi) { get().pushToast('warning', '请在桌面端扫描本机游戏目录'); return }
      const installs = await window.solisApi.discoverGameInstalls()
      set({ gameInstalls: installs })
      get().pushToast(installs.length > 0 ? 'success' : 'warning', installs.length > 0 ? `检测到 ${installs.length} 个本机鸣潮客户端目录` : '未自动扫描到游戏目录，请点击「手动选择」定位 Client.log')
    },

    pickGameDirectory: async () => {
      const info = await window.solisApi?.pickGameDirectory()
      if (!info) return
      set((s) => ({ gameInstalls: [info, ...s.gameInstalls.filter((i) => i.logPath !== info.logPath)] }))
      if (info.found) {
        await get().readGameEnvironment(info.installPath, info.region)
        get().pushToast('success', info.detectedGachaUrl ? '已定位 Client.log 并成功提取唤取链接！' : '已定位 Client.log 并解析本地环境。')
      } else get().pushToast('error', '该目录下未找到 Client/Saved/Logs/Client.log')
    },

    readGameEnvironment: async (installPath, region = 'cn') => {
      if (window.solisApi) set({ gameEnvironment: await window.solisApi.readGameEnvironment(installPath, region) })
    },

    openFolder: async (folderPath) => {
      if (window.solisApi && !(await window.solisApi.openFolder(folderPath))) get().pushToast('warning', '目标路径不存在或无法打开')
    },

    fetchGachaByUrl: async (url) => {
      if (!window.solisApi) { get().pushToast('warning', '请在桌面端执行官方唤取同步'); return }
      await handleImport(await window.solisApi.fetchGachaByUrl(url))
    },

    toggleClipboardWatch: async (enabled) => {
      if (!window.solisApi) return
      const next = await window.solisApi.setClipboardWatch(enabled)
      set({ clipboardWatching: next })
      get().pushToast('info', next ? '已开启剪贴板唤取链接实时监听' : '已关闭剪贴板监听')
    },
    clearDetectedClipboardUrl: () => set({ detectedClipboardUrl: null }),

    importGachaFromText: async (text, fileName) => {
      if (!window.solisApi) { get().pushToast('warning', '请在桌面端执行文件导入'); return }
      await handleImport(await window.solisApi.importGachaText({ text, fileName, targetUid: get().activeProfile?.uid }))
    },

    openImportFileDialog: async () => {
      if (window.solisApi) await handleImport(await window.solisApi.openImportDialog(get().activeProfile?.uid), true)
    },

    exportGacha: async (format) => {
      const uid = get().activeProfile?.uid
      if (!uid || !window.solisApi) return
      const res = await window.solisApi.exportGacha(uid, format)
      if (res.success) get().pushToast('success', res.message)
      else if (!res.message.includes('取消')) get().pushToast('error', res.message)
    },

    refreshKuroStatus: async () => {
      if (window.solisApi) set({ kuroStatus: await window.solisApi.getKuroStatus() })
    },

    saveKuroToken: async (params) => {
      if (!window.solisApi) return
      set({ kuroStatus: await window.solisApi.saveKuroToken(params), kuroLastError: null })
      get().pushToast('success', '库街区 Token 已加密保存，正在自动同步账号与声骸面板...')
      await get().fetchKuroWidget()
      await get().syncKuroResonators()
    },

    clearKuroToken: async () => {
      if (!window.solisApi) return
      set({ kuroStatus: await window.solisApi.clearKuroToken(), kuroLastError: null })
      get().pushToast('info', '已清除本地加密凭据')
    },

    openKuroLoginWindow: async () => {
      if (!window.solisApi) { get().pushToast('warning', '库街区安全登录需在桌面端使用'); return }
      set({ kuroLastError: null })
      const res = await window.solisApi.openKuroLoginWindow(get().activeProfile?.uid)
      await get().refreshKuroStatus()
      get().pushToast(res.success ? 'success' : 'info', res.message)
      if (res.success) { await get().fetchKuroWidget(); await get().syncKuroResonators() }
    },

    fetchKuroWidget: async () => {
      if (!window.solisApi) return
      set({ kuroSyncing: true, kuroLastError: null })
      try {
        const res = await window.solisApi.fetchKuroWidget(get().activeProfile?.uid)
        await get().refreshKuroStatus()
        if (res.success && res.widget) {
          set({ kuroWidget: res.widget, kuroLastError: null })
          await get().refreshActiveProfile()
          get().pushToast('success', res.profileCreated && res.uid ? `已自动创建档案 UID ${res.uid} 并同步波片总览` : res.message)
        } else {
          set({ kuroLastError: res.message }); get().pushToast('warning', res.message)
        }
      } finally { set({ kuroSyncing: false }) }
    },

    importKuroWidgetJson: async (jsonText) => {
      if (!window.solisApi) return
      const res = await window.solisApi.importKuroWidgetJson(get().activeProfile?.uid ?? '', jsonText)
      if (res.success && res.widget) {
        set({ kuroWidget: res.widget, kuroLastError: null })
        await get().refreshActiveProfile()
        get().pushToast('success', res.message)
      } else { set({ kuroLastError: res.message }); get().pushToast('error', res.message) }
    },

    syncKuroResonators: async () => {
      if (!window.solisApi) return
      set({ kuroSyncing: true })
      try {
        const res = await window.solisApi.syncKuroResonators(get().activeProfile?.uid)
        await get().refreshKuroStatus()
        if (res.success) {
          await get().refreshActiveProfile()
          set({ kuroLastError: null })
          const p = get().activeProfile
          if (p && !p.echoInventory.some((e) => e.equippedBy === get().selectedResonatorId)) {
            const target = p.echoInventory.find((e) => e.equippedBy)?.equippedBy || Object.keys(p.builds)[0]
            if (target) set({ selectedResonatorId: target })
          }
          get().pushToast('success', res.message)
        } else { set({ kuroLastError: res.message }); get().pushToast('warning', res.message) }
      } finally { set({ kuroSyncing: false }) }
    },

    importKuroJsonPayload: async (jsonText) => {
      if (!window.solisApi) return
      const res = await window.solisApi.importKuroJsonPayload(get().activeProfile?.uid ?? '', jsonText)
      if (res.success) { set({ kuroLastError: null }); await get().refreshActiveProfile(); get().pushToast('success', res.message) }
      else { set({ kuroLastError: res.message }); get().pushToast('error', res.message) }
    },

    sendKuroSmsCode: async (mobile, devCode) => {
      if (!window.solisApi) { get().pushToast('info', '手机号验证码登录仅在桌面端可用'); return null }
      try {
        const res = await window.solisApi.sendKuroSmsCode(mobile.trim(), devCode)
        get().pushToast(res.success ? 'success' : 'warning', res.message)
        return res
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err))
        return null
      }
    },

    loginKuroSmsCode: async (mobile, code, devCode) => {
      if (!window.solisApi) { get().pushToast('info', '手机号验证码登录仅在桌面端可用'); return false }
      try {
        const res = await window.solisApi.loginKuroSmsCode({
          mobile: mobile.trim(),
          code: code.trim(),
          devCode,
          uid: get().activeProfile?.uid
        })
        if (res.success) {
          set({ kuroLastError: null })
          await get().refreshKuroStatus()
          get().pushToast('success', res.message)
          await get().fetchKuroWidget()
          await get().syncKuroResonators()
          return true
        }
        set({ kuroLastError: res.message })
        get().pushToast('error', res.message)
        return false
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        set({ kuroLastError: msg })
        get().pushToast('error', msg)
        return false
      }
    },

    importArtFromPixivOrUrl: async (params) => {
      if (!window.solisApi) { get().pushToast('warning', 'Pixiv 离线缓存需在桌面端运行'); return false }
      return handleArt(params.resonatorId, await window.solisApi.importArtFromPixivOrUrl(params))
    },

    pickLocalCharacterArt: async (params) => {
      if (!window.solisApi) { get().pushToast('warning', '本地图片缓存导入需在桌面端运行'); return }
      handleArt(params.resonatorId, await window.solisApi.pickLocalCharacterArt(params), true)
    },

    clearResonatorArt: async (resonatorId, slot) => {
      if (!window.solisApi) return
      set({ resonatorArtMap: await window.solisApi.clearResonatorArt(resonatorId, slot) })
      get().pushToast('info', '已清除自定义立绘并恢复内置图')
    },

    checkForUpdates: async (silent = false) => {
      if (!window.solisApi) { if (!silent) get().pushToast('info', '检查更新仅在桌面端可用'); return null }
      if (get().checkingUpdate) return get().updateInfo
      set({ checkingUpdate: true })
      try {
        const info = await window.solisApi.checkForUpdates()
        set({ updateInfo: info })
        if (info.hasUpdate) get().pushToast('success', `发现新版本 v${info.latestVersion}，可在右上角设置中一键更新`)
        else if (!silent) get().pushToast(info.error ? 'warning' : 'info', info.error || `当前 v${info.currentVersion} 已是最新版本`)
        return info
      } finally { set({ checkingUpdate: false }) }
    },

    downloadAndInstallUpdate: async () => {
      const info = get().updateInfo
      if (!window.solisApi || !info?.downloadUrl || !info.assetName) {
        if (info?.releaseUrl) void window.solisApi?.openExternalUrl(info.releaseUrl)
        return
      }
      const st = get().updateProgress?.status
      if (st === 'downloading' || st === 'launching') return
      const res = await window.solisApi.downloadAndInstallUpdate(info.downloadUrl, info.assetName, info.sha256)
      get().pushToast(res.success ? 'success' : 'error', res.message)
    },

    syncRemoteCatalog: async (customUrl) => {
      if (!window.solisApi) { get().pushToast('info', '目录热更新仅在桌面端可用'); return null }
      if (get().catalogSyncing) return null
      set({ catalogSyncing: true })
      try {
        const res = await window.solisApi.syncRemoteCatalog(customUrl)
        if (res.success && res.bundle) {
          applyCatalogOverride(res.bundle)
          set({ catalogVersion: getCatalogMeta().catalogVersion, catalogRevision: getCatalogRevision() })
          get().pushToast('success', res.message)
        } else {
          get().pushToast(res.success ? 'info' : 'warning', res.message)
        }
        return res
      } finally { set({ catalogSyncing: false }) }
    },

    saveWebDavConfig: async (params) => {
      if (!window.solisApi) { get().pushToast('info', 'WebDAV 同步仅在桌面端可用'); return null }
      try {
        const status = await window.solisApi.saveWebDavConfig(params)
        set({ webdavStatus: status })
        get().pushToast('success', status.configured ? '已加密保存 WebDAV 配置' : '已清除 WebDAV 配置')
        return status
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err))
        return null
      }
    },

    exportEncryptedBackup: async (passphrase) => {
      if (!window.solisApi) { get().pushToast('info', '加密备份仅在桌面端可用'); return null }
      if (get().backupBusy) return null
      set({ backupBusy: true })
      try {
        const res = await window.solisApi.exportEncryptedBackup(passphrase)
        if (!res.message.includes('取消')) get().pushToast(res.success ? 'success' : 'error', res.message)
        return res
      } finally { set({ backupBusy: false }) }
    },

    importEncryptedBackup: async (passphrase) => {
      if (!window.solisApi) { get().pushToast('info', '加密备份仅在桌面端可用'); return null }
      if (get().backupBusy) return null
      set({ backupBusy: true })
      try {
        const res = await window.solisApi.importEncryptedBackup(passphrase)
        if (res.success) {
          await get().refreshActiveProfile()
          const appearance = await window.solisApi.getAppearance()
          applyAppearanceToDom(appearance)
          set({ appearance })
        }
        if (!res.message.includes('取消')) get().pushToast(res.success ? 'success' : 'error', res.message)
        return res
      } finally { set({ backupBusy: false }) }
    },

    syncWebDav: async (params) => {
      if (!window.solisApi) { get().pushToast('info', 'WebDAV 同步仅在桌面端可用'); return null }
      if (get().backupBusy) return null
      set({ backupBusy: true })
      try {
        const res = await window.solisApi.syncWebDav(params)
        if (res.success) {
          const webdavStatus = await window.solisApi.getWebDavStatus().catch(() => get().webdavStatus)
          set({ webdavStatus })
          if (params.direction === 'download') {
            await get().refreshActiveProfile()
            const appearance = await window.solisApi.getAppearance()
            applyAppearanceToDom(appearance)
            set({ appearance })
          }
        }
        get().pushToast(res.success ? 'success' : 'error', res.message)
        return res
      } finally { set({ backupBusy: false }) }
    },

    testWaveplateNotification: async () => {
      if (!window.solisApi) { get().pushToast('info', '桌面通知仅在桌面端可用'); return }
      const res = await window.solisApi.testWaveplateNotification()
      get().pushToast(res.success ? 'success' : 'warning', res.message)
    }
  }
})
