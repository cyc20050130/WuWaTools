import { create } from 'zustand'
import { createDemoProfiles } from '@shared/data/demoProfiles'
import { DEFAULT_VERSION_WINDOWS } from '@shared/data/wuwaCatalog'
import type {
  AppearanceSettings,
  EchoItem,
  EchoWeightConfig,
  GameEnvironmentSnapshot,
  GameInstallInfo,
  HotRulesBundle,
  ImportProgressEvent,
  KuroBbsStatus,
  KuroWidgetSummary,
  PlannerInput,
  ProfileSummary,
  ResonatorArtMap,
  ResonatorBuild,
  SnapshotMeta,
  UidProfile,
  ViewTab
} from '@shared/types/domain'
import type {
  GitHubReleaseInfo,
  UpdateDownloadProgress
} from '../../../main/connectors/updateConnector'

const FALLBACK_APPEARANCE: AppearanceSettings = {
  themeId: 'solis-obsidian',
  syncSystemTheme: false,
  cornerStyle: 'rounded',
  customAccent: null,
  wallpaperDataUrl: null,
  glassOpacity: 0.44,
  glassBlur: 24,
  motionQuality: 'ultra',
  maskUidByDefault: false,
  useWebGLShader: true
}

function createDemoWidget(uid = '108429301'): KuroWidgetSummary {
  return {
    uid,
    roleName: '漂泊者·演示档案',
    serverName: '鸣潮国服',
    unionLevel: 80,
    dataBankLevel: 24,
    waveplatesCurrent: 194,
    waveplatesMax: 240,
    waveplatesRefreshAt: new Date(Date.now() + (240 - 194) * 6 * 60 * 1000).toISOString(),
    crystalSolventCurrent: 260,
    crystalSolventMax: 480,
    dailyActivity: 100,
    dailyActivityMax: 100,
    towerStars: 30,
    towerStarsMax: 30,
    source: 'demo-preview',
    syncedAt: new Date().toISOString()
  }
}

const FALLBACK_RULES: HotRulesBundle = {
  rulesVersion: '2026.12.01',
  updatedAt: new Date().toISOString(),
  versions: DEFAULT_VERSION_WINDOWS,
  customWeightsOverride: {}
}

export interface ToastNotice {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  text: string
}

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
  toasts: ToastNotice[]
  updateInfo: GitHubReleaseInfo | null
  updateProgress: UpdateDownloadProgress | null
  checkingUpdate: boolean

  // Actions
  initApp: () => Promise<void>
  setActiveTab: (tab: ViewTab) => void
  setSelectedResonatorId: (id: string) => void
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
  saveActiveProfile: (
    next: UidProfile,
    options?: { createSnapshot?: boolean; reason?: string }
  ) => Promise<void>
  updatePlannerDraft: (patch: Partial<PlannerInput>) => void

  // Echo & Build mutations
  upsertEchoItem: (echo: EchoItem, equipSlot?: { resonatorId: string; slotIndex: number }) => Promise<void>
  deleteEchoItem: (echoId: string) => Promise<void>
  updateResonatorBuild: (resonatorId: string, updater: (prev: ResonatorBuild) => ResonatorBuild) => Promise<void>
  updateCustomWeights: (resonatorId: string, weights: EchoWeightConfig | undefined) => Promise<void>

  // Snapshots
  refreshSnapshots: () => Promise<void>
  createManualSnapshot: (reason: string) => Promise<void>
  restoreSnapshot: (snapshotId: string) => Promise<void>

  // Appearance & Rules
  updateAppearance: (patch: Partial<AppearanceSettings>) => Promise<void>
  pickWallpaper: () => Promise<void>
  importHotRules: () => Promise<void>

  // Connectors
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
  fetchKuroWidget: () => Promise<void>
  importKuroWidgetJson: (jsonText: string) => Promise<void>
  syncKuroResonators: () => Promise<void>
  importKuroJsonPayload: (jsonText: string) => Promise<void>
  importArtFromPixivOrUrl: (params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
    input: string
  }) => Promise<boolean>
  pickLocalCharacterArt: (params: {
    resonatorId: string
    slot: 'avatar' | 'splash'
  }) => Promise<void>
  clearResonatorArt: (resonatorId: string, slot?: 'avatar' | 'splash') => Promise<void>
  checkForUpdates: (silent?: boolean) => Promise<GitHubReleaseInfo | null>
  downloadAndInstallUpdate: () => Promise<void>
}

function applyAppearanceToDom(settings: AppearanceSettings): void {
  const root = document.documentElement
  let resolvedTheme = settings.themeId
  if (settings.syncSystemTheme) {
    const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches
    if (prefersLight) resolvedTheme = 'daybreak-light'
    else if (resolvedTheme === 'daybreak-light') resolvedTheme = 'solis-obsidian'
  }
  root.setAttribute('data-theme', resolvedTheme)
  root.setAttribute('data-corner', settings.cornerStyle)
  root.setAttribute('data-motion', settings.motionQuality)

  if (settings.customAccent) {
    root.style.setProperty('--solis-accent', settings.customAccent)
    root.style.setProperty('--solis-glow', `${settings.customAccent}55`)
  } else {
    root.style.removeProperty('--solis-accent')
    root.style.removeProperty('--solis-glow')
  }
  root.style.setProperty('--solis-glass-blur', `${settings.glassBlur}px`)
  root.style.setProperty('--solis-glass-opacity', String(settings.glassOpacity))
}

let fallbackDemoStore: UidProfile[] = createDemoProfiles()

export const useSolisStore = create<SolisState>((set, get) => ({
  initialized: false,
  activeTab: 'convene',
  activeProfile: null,
  profiles: [],
  snapshots: [],
  appearance: FALLBACK_APPEARANCE,
  hotRules: FALLBACK_RULES,
  kuroStatus: null,
  kuroWidget: null,
  kuroSyncing: false,
  kuroLastError: null,
  gameInstalls: [],
  gameEnvironment: null,
  clipboardWatching: false,
  detectedClipboardUrl: null,
  importProgress: null,
  importModalOpen: false,
  appearanceDrawerOpen: false,
  shareModalOpen: false,
  gameLinkModalOpen: false,
  artGalleryModalOpen: false,
  artGalleryResonatorId: 'cartethyia',
  resonatorArtMap: {},
  skinEnabledMap: {
    changli: true,
    carlotta: true,
    jinhsi: true,
    zani: true,
    sanhua: true
  },
  selectedResonatorId: 'cartethyia',
  toasts: [],
  updateInfo: null,
  updateProgress: null,
  checkingUpdate: false,

  pushToast: (type, text) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, type, text }] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, 4200)
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },

  initApp: async () => {
    if (get().initialized) return
    const api = window.solisApi

    if (api) {
      const [{ activeUid, profiles }, appearance, hotRules, kuroStatus, resonatorArtMap] =
        await Promise.all([
          api.listProfiles(),
          api.getAppearance(),
          api.getHotRules(),
          api.getKuroStatus(),
          api.getAllResonatorArt()
        ])
      const activeProfile = await api.getProfile(activeUid)
      const snapshots = activeProfile ? await api.listSnapshots(activeProfile.uid) : []
      applyAppearanceToDom(appearance)

      api.onImportProgress((ev) => {
        set({ importProgress: ev })
      })
      api.onClipboardUrlDetected((data) => {
        set({ detectedClipboardUrl: data })
        get().pushToast('info', `检测到剪贴板唤取链接（UID ${data.uid}），可一键导入！`)
      })
      api.onUpdateProgress((progress) => {
        set({ updateProgress: progress })
      })

      set({
        initialized: true,
        activeProfile,
        profiles,
        snapshots,
        appearance,
        hotRules,
        kuroStatus,
        kuroWidget: activeProfile?.kuroWidget ?? null,
        resonatorArtMap
      })

      // 启动后延迟静默检查 GitHub 新版本，有更新时自动提示
      setTimeout(() => {
        void get().checkForUpdates(true)
      }, 2800)
    } else {
      // 浏览器纯前端预览降级模式
      const activeProfile = fallbackDemoStore[0]
      applyAppearanceToDom(FALLBACK_APPEARANCE)
      set({
        initialized: true,
        activeProfile,
        profiles: fallbackDemoStore.map((p) => ({
          uid: p.uid,
          label: p.label,
          region: p.region,
          isDemo: p.isDemo,
          totalPulls: p.records.length,
          fiveStarCount: p.records.filter((r) => r.qualityLevel === 5).length,
          echoCount: p.echoInventory.length,
          updatedAt: p.updatedAt
        })),
        snapshots: [],
        appearance: FALLBACK_APPEARANCE,
        hotRules: FALLBACK_RULES,
        kuroStatus: {
          hasToken: false,
          endpoint: 'https://api.kurobbs.com',
          note: '浏览器预览模式：桌面端启动后启用 Electron safeStorage 加密凭据保管。'
        }
      })
    }
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedResonatorId: (id) => set({ selectedResonatorId: id }),
  setImportModalOpen: (open) => set({ importModalOpen: open }),
  setAppearanceDrawerOpen: (open) => set({ appearanceDrawerOpen: open }),
  setShareModalOpen: (open) => set({ shareModalOpen: open }),
  setGameLinkModalOpen: (open) => set({ gameLinkModalOpen: open }),
  setArtGalleryModal: (open, resonatorId) =>
    set((s) => ({
      artGalleryModalOpen: open,
      artGalleryResonatorId: resonatorId ?? s.artGalleryResonatorId
    })),

  toggleResonatorSkin: (resonatorId) =>
    set((s) => ({
      skinEnabledMap: {
        ...s.skinEnabledMap,
        [resonatorId]: !(s.skinEnabledMap[resonatorId] ?? true)
      }
    })),

  switchProfile: async (uid) => {
    const api = window.solisApi
    if (api) {
      const profile = await api.switchProfile(uid)
      const [{ profiles }, snapshots] = await Promise.all([
        api.listProfiles(),
        profile ? api.listSnapshots(profile.uid) : Promise.resolve([])
      ])
      set({
        activeProfile: profile,
        profiles,
        snapshots,
        kuroWidget: profile?.kuroWidget ?? null
      })
    } else {
      const found = fallbackDemoStore.find((p) => p.uid === uid) ?? fallbackDemoStore[0]
      set({ activeProfile: found })
    }
    get().pushToast('info', `已切换至档案 UID ${uid}`)
  },

  createProfile: async (params) => {
    const cleanUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').trim()
    if (!cleanUid) {
      get().pushToast('warning', '请输入有效的数字 UID')
      return
    }
    const api = window.solisApi
    if (api) {
      const fresh = await api.createProfile({ ...params, uid: cleanUid })
      const { profiles } = await api.listProfiles()
      set({ activeProfile: fresh, profiles, snapshots: [] })
    } else {
      const existing = fallbackDemoStore.find((p) => p.uid === cleanUid)
      if (existing) {
        set({ activeProfile: existing })
        get().pushToast('info', `档案 UID ${cleanUid} 已存在，已为你直接切换`)
        return
      }
      const now = new Date().toISOString()
      const fresh: UidProfile = {
        uid: cleanUid,
        label: params.label || `漂泊者 ${cleanUid}`,
        region: params.region,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
        records: [],
        echoInventory: [],
        builds: {}
      }
      fallbackDemoStore = [fresh, ...fallbackDemoStore.filter((p) => !p.isDemo)]
      set({
        activeProfile: fresh,
        profiles: fallbackDemoStore.map((p) => ({
          uid: p.uid,
          label: p.label,
          region: p.region,
          isDemo: p.isDemo,
          totalPulls: p.records.length,
          fiveStarCount: p.records.filter((r) => r.qualityLevel === 5).length,
          echoCount: p.echoInventory.length,
          updatedAt: p.updatedAt
        }))
      })
    }
    get().pushToast('success', `已切换至档案 UID ${cleanUid}`)
  },

  deleteProfile: async (uid) => {
    const api = window.solisApi
    if (api) {
      const res = await api.deleteProfile(uid)
      const { profiles } = await api.listProfiles()
      const nextActive = res.activeUid ? await api.getProfile(res.activeUid) : null
      const snapshots = nextActive ? await api.listSnapshots(nextActive.uid) : []
      set({ activeProfile: nextActive, profiles, snapshots })
    } else {
      fallbackDemoStore = fallbackDemoStore.filter((p) => p.uid !== uid)
      const nextActive = fallbackDemoStore[0] ?? null
      set({
        activeProfile: nextActive,
        profiles: fallbackDemoStore.map((p) => ({
          uid: p.uid,
          label: p.label,
          region: p.region,
          isDemo: p.isDemo,
          totalPulls: p.records.length,
          fiveStarCount: p.records.filter((r) => r.qualityLevel === 5).length,
          echoCount: p.echoInventory.length,
          updatedAt: p.updatedAt
        }))
      })
    }
    get().pushToast('info', `已删除档案 UID ${uid}`)
  },

  clearDemoProfiles: async () => {
    const api = window.solisApi
    if (api) {
      const res = await api.clearDemoProfiles()
      const nextActive = res.activeUid ? await api.getProfile(res.activeUid) : null
      const snapshots = nextActive ? await api.listSnapshots(nextActive.uid) : []
      set({ activeProfile: nextActive, profiles: res.profiles, snapshots })
    } else {
      fallbackDemoStore = fallbackDemoStore.filter((p) => !p.isDemo)
      const nextActive = fallbackDemoStore[0] ?? null
      set({
        activeProfile: nextActive,
        profiles: fallbackDemoStore.map((p) => ({
          uid: p.uid,
          label: p.label,
          region: p.region,
          isDemo: p.isDemo,
          totalPulls: p.records.length,
          fiveStarCount: p.records.filter((r) => r.qualityLevel === 5).length,
          echoCount: p.echoInventory.length,
          updatedAt: p.updatedAt
        }))
      })
    }
    get().pushToast('success', '已清除全部演示档案')
  },

  refreshActiveProfile: async () => {
    const api = window.solisApi
    if (!api) return
    const { activeUid, profiles } = await api.listProfiles()
    const activeProfile = await api.getProfile(activeUid)
    const snapshots = activeProfile ? await api.listSnapshots(activeProfile.uid) : []
    set({
      activeProfile,
      profiles,
      snapshots,
      kuroWidget: activeProfile?.kuroWidget ?? get().kuroWidget
    })
  },

  saveActiveProfile: async (next, options) => {
    set({ activeProfile: next })
    const api = window.solisApi
    if (api) {
      await api.saveProfile(next, options?.createSnapshot ?? false, options?.reason)
      const [{ profiles }, snapshots] = await Promise.all([
        api.listProfiles(),
        api.listSnapshots(next.uid)
      ])
      set({ profiles, snapshots })
    } else {
      fallbackDemoStore = fallbackDemoStore.map((p) => (p.uid === next.uid ? next : p))
    }
  },

  updatePlannerDraft: (patch) => {
    const cur = get().activeProfile
    if (!cur) return
    const next: UidProfile = {
      ...cur,
      plannerDraft: { ...(cur.plannerDraft ?? {}), ...patch }
    }
    void get().saveActiveProfile(next)
  },

  upsertEchoItem: async (echo, equipSlot) => {
    const cur = get().activeProfile
    if (!cur) return
    const exists = cur.echoInventory.some((e) => e.id === echo.id)
    const nextInv = exists
      ? cur.echoInventory.map((e) => (e.id === echo.id ? echo : e))
      : [echo, ...cur.echoInventory]

    const nextBuilds = { ...cur.builds }
    if (equipSlot) {
      const prevBuild: ResonatorBuild = nextBuilds[equipSlot.resonatorId] ?? {
        resonatorId: equipSlot.resonatorId,
        level: 90,
        resonanceChain: 0,
        weaponName: '千古洑流',
        weaponLevel: 90,
        weaponRank: 1,
        equippedEchoIds: [null, null, null, null, null]
      }
      const nextSlots = [...prevBuild.equippedEchoIds]
      nextSlots[equipSlot.slotIndex] = echo.id
      nextBuilds[equipSlot.resonatorId] = { ...prevBuild, equippedEchoIds: nextSlots }
    }

    await get().saveActiveProfile({
      ...cur,
      echoInventory: nextInv,
      builds: nextBuilds
    })
  },

  deleteEchoItem: async (echoId) => {
    const cur = get().activeProfile
    if (!cur) return
    const nextInv = cur.echoInventory.filter((e) => e.id !== echoId)
    const nextBuilds: Record<string, ResonatorBuild> = {}
    for (const [k, b] of Object.entries(cur.builds)) {
      nextBuilds[k] = {
        ...b,
        equippedEchoIds: b.equippedEchoIds.map((id) => (id === echoId ? null : id))
      }
    }
    await get().saveActiveProfile(
      { ...cur, echoInventory: nextInv, builds: nextBuilds },
      { createSnapshot: true, reason: '删除声骸前自动保护' }
    )
    get().pushToast('info', '已删除声骸并保留保护快照')
  },

  updateResonatorBuild: async (resonatorId, updater) => {
    const cur = get().activeProfile
    if (!cur) return
    const prev: ResonatorBuild = cur.builds[resonatorId] ?? {
      resonatorId,
      level: 90,
      resonanceChain: 0,
      weaponName: '千古洑流',
      weaponLevel: 90,
      weaponRank: 1,
      equippedEchoIds: [null, null, null, null, null]
    }
    await get().saveActiveProfile({
      ...cur,
      builds: {
        ...cur.builds,
        [resonatorId]: updater(prev)
      }
    })
  },

  updateCustomWeights: async (resonatorId, weights) => {
    await get().updateResonatorBuild(resonatorId, (prev) => ({
      ...prev,
      customWeights: weights
    }))
  },

  refreshSnapshots: async () => {
    const cur = get().activeProfile
    if (!cur || !window.solisApi) return
    const snapshots = await window.solisApi.listSnapshots(cur.uid)
    set({ snapshots })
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
    const restored = await window.solisApi.restoreSnapshot(cur.uid, snapshotId)
    if (restored) {
      await get().refreshActiveProfile()
      get().pushToast('success', '已成功回滚至所选快照版本')
    }
  },

  updateAppearance: async (patch) => {
    const next: AppearanceSettings = { ...get().appearance, ...patch }
    applyAppearanceToDom(next)
    set({ appearance: next })
    if (window.solisApi) {
      await window.solisApi.saveAppearance(next)
    }
  },

  pickWallpaper: async () => {
    if (!window.solisApi) return
    const dataUrl = await window.solisApi.pickWallpaper()
    if (dataUrl) {
      await get().updateAppearance({ wallpaperDataUrl: dataUrl })
      get().pushToast('success', '已应用自定义壁纸与毛玻璃层')
    }
  },

  importHotRules: async () => {
    if (!window.solisApi) return
    const updated = await window.solisApi.importHotRulesFile()
    if (updated) {
      set({ hotRules: updated })
      get().pushToast('success', `已免升级热更新规则包 v${updated.rulesVersion}`)
    }
  },

  discoverGameInstalls: async () => {
    if (!window.solisApi) {
      get().pushToast('warning', '请在 Electron 桌面端使用本机游戏目录扫描功能')
      return
    }
    const installs = await window.solisApi.discoverGameInstalls()
    set({ gameInstalls: installs })
    if (installs.length > 0) {
      get().pushToast('success', `检测到 ${installs.length} 个本机鸣潮客户端目录`)
    } else {
      get().pushToast('warning', '未自动扫描到游戏目录，请点击「手动选择游戏目录」定位 Client.log')
    }
  },

  pickGameDirectory: async () => {
    if (!window.solisApi) return
    const info = await window.solisApi.pickGameDirectory()
    if (!info) return
    set((s) => ({
      gameInstalls: [info, ...s.gameInstalls.filter((i) => i.logPath !== info.logPath)]
    }))
    if (info.found) {
      await get().readGameEnvironment(info.installPath, info.region)
      get().pushToast(
        'success',
        info.detectedGachaUrl
          ? '已定位 Client.log 并成功提取唤取链接！'
          : '已定位 Client.log 并解析本地游戏环境信息。'
      )
    } else {
      get().pushToast('error', '该目录下未找到 Client/Saved/Logs/Client.log')
    }
  },

  readGameEnvironment: async (installPath, region = 'cn') => {
    if (!window.solisApi) return
    const env = await window.solisApi.readGameEnvironment(installPath, region)
    set({ gameEnvironment: env })
  },

  openFolder: async (folderPath) => {
    if (!window.solisApi) return
    const ok = await window.solisApi.openFolder(folderPath)
    if (!ok) get().pushToast('warning', '目标路径不存在或无法打开')
  },

  fetchGachaByUrl: async (url) => {
    if (!window.solisApi) {
      get().pushToast('warning', '请在 Electron 桌面端执行官方唤取接口同步')
      return
    }
    set({
      importProgress: { stage: 'discovering', fetchedCount: 0, message: '正在连接官方唤取接口...' }
    })
    const res = await window.solisApi.fetchGachaByUrl(url)
    if (res.success) {
      await get().refreshActiveProfile()
      get().pushToast('success', res.message)
    } else {
      get().pushToast('error', res.message)
    }
  },

  toggleClipboardWatch: async (enabled) => {
    if (!window.solisApi) return
    const next = await window.solisApi.setClipboardWatch(enabled)
    set({ clipboardWatching: next })
    get().pushToast('info', next ? '已开启剪贴板唤取链接实时监听' : '已关闭剪贴板监听')
  },

  clearDetectedClipboardUrl: () => set({ detectedClipboardUrl: null }),

  importGachaFromText: async (text, fileName) => {
    const curUid = get().activeProfile?.uid
    if (!window.solisApi) {
      get().pushToast('warning', '请在桌面端执行文件导入')
      return
    }
    const res = await window.solisApi.importGachaText({ text, fileName, targetUid: curUid })
    if (res.success) {
      await get().refreshActiveProfile()
      get().pushToast('success', res.message)
    } else {
      get().pushToast('error', res.message)
    }
  },

  openImportFileDialog: async () => {
    const curUid = get().activeProfile?.uid
    if (!window.solisApi) return
    const res = await window.solisApi.openImportDialog(curUid)
    if (res.success) {
      await get().refreshActiveProfile()
      get().pushToast('success', res.message)
    } else if (!res.message.includes('取消')) {
      get().pushToast('error', res.message)
    }
  },

  exportGacha: async (format) => {
    const curUid = get().activeProfile?.uid
    if (!curUid || !window.solisApi) return
    const res = await window.solisApi.exportGacha(curUid, format)
    if (res.success) {
      get().pushToast('success', res.message)
    } else if (!res.message.includes('取消')) {
      get().pushToast('error', res.message)
    }
  },

  refreshKuroStatus: async () => {
    if (!window.solisApi) return
    const kuroStatus = await window.solisApi.getKuroStatus()
    set({ kuroStatus })
  },

  saveKuroToken: async (params) => {
    if (!window.solisApi) return
    const kuroStatus = await window.solisApi.saveKuroToken(params)
    set({ kuroStatus, kuroLastError: null })
    get().pushToast('success', '库街区 Token 已加密保存，正在自动同步账号与声骸面板...')
    await get().fetchKuroWidget()
    await get().syncKuroResonators()
  },

  clearKuroToken: async () => {
    if (!window.solisApi) return
    const kuroStatus = await window.solisApi.clearKuroToken()
    set({ kuroStatus, kuroLastError: null })
    get().pushToast('info', '已清除本地加密凭据')
  },

  openKuroLoginWindow: async () => {
    if (!window.solisApi) {
      get().pushToast('warning', '内嵌库街区安全登录窗口需在 Electron 桌面端使用')
      return
    }
    const uid = get().activeProfile?.uid
    set({ kuroLastError: null })
    const res = await window.solisApi.openKuroLoginWindow(uid)
    await get().refreshKuroStatus()
    get().pushToast(res.success ? 'success' : 'info', res.message)
    if (res.success) {
      await get().fetchKuroWidget()
      await get().syncKuroResonators()
    }
  },

  fetchKuroWidget: async () => {
    const uid = get().activeProfile?.uid
    if (!window.solisApi) {
      if (!uid) {
        get().pushToast('warning', '请先在左上角添加你的 UID')
        return
      }
      set({ kuroWidget: createDemoWidget(uid) })
      get().pushToast('info', '预览模式：已刷新波片总览')
      return
    }
    set({ kuroSyncing: true, kuroLastError: null })
    try {
      const res = await window.solisApi.fetchKuroWidget(uid)
      await get().refreshKuroStatus()
      if (res.success && res.widget) {
        set({ kuroWidget: res.widget, kuroLastError: null })
        await get().refreshActiveProfile()
        get().pushToast(
          'success',
          res.profileCreated && res.uid
            ? `已自动创建档案 UID ${res.uid} 并同步波片总览`
            : res.message
        )
      } else {
        set({ kuroLastError: res.message })
        get().pushToast('warning', res.message)
      }
    } finally {
      set({ kuroSyncing: false })
    }
  },

  importKuroWidgetJson: async (jsonText) => {
    const uid = get().activeProfile?.uid ?? ''
    if (!window.solisApi) return
    const res = await window.solisApi.importKuroWidgetJson(uid, jsonText)
    if (res.success && res.widget) {
      set({ kuroWidget: res.widget, kuroLastError: null })
      await get().refreshActiveProfile()
      get().pushToast('success', res.message)
    } else {
      set({ kuroLastError: res.message })
      get().pushToast('error', res.message)
    }
  },

  syncKuroResonators: async () => {
    if (!window.solisApi) return
    const curUid = get().activeProfile?.uid
    set({ kuroSyncing: true })
    try {
      const res = await window.solisApi.syncKuroResonators(curUid)
      await get().refreshKuroStatus()
      if (res.success) {
        await get().refreshActiveProfile()
        set({ kuroLastError: null })
        // 若当前选中的共鸣者无已同步声骸，自动切换到第一个有同步声骸/练度的共鸣者
        const nextProfile = get().activeProfile
        if (nextProfile) {
          const curSel = get().selectedResonatorId
          const curHasEchoes = nextProfile.echoInventory.some((e) => e.equippedBy === curSel)
          if (!curHasEchoes) {
            const firstWithEcho = nextProfile.echoInventory.find((e) => e.equippedBy)?.equippedBy
            const firstBuilt = Object.keys(nextProfile.builds)[0]
            const targetId = firstWithEcho || firstBuilt
            if (targetId) set({ selectedResonatorId: targetId })
          }
        }
        get().pushToast('success', res.message)
      } else {
        set({ kuroLastError: res.message })
        get().pushToast('warning', res.message)
      }
    } finally {
      set({ kuroSyncing: false })
    }
  },

  importKuroJsonPayload: async (jsonText) => {
    if (!window.solisApi) return
    const curUid = get().activeProfile?.uid ?? ''
    const res = await window.solisApi.importKuroJsonPayload(curUid, jsonText)
    if (res.success) {
      set({ kuroLastError: null })
      await get().refreshActiveProfile()
      get().pushToast('success', res.message)
    } else {
      set({ kuroLastError: res.message })
      get().pushToast('error', res.message)
    }
  },

  importArtFromPixivOrUrl: async (params) => {
    if (!window.solisApi) {
      get().pushToast('warning', 'Pixiv 防盗链抓取与离线缓存需在 Electron 桌面端运行')
      return false
    }
    const res = await window.solisApi.importArtFromPixivOrUrl(params)
    if (res.success && res.entry) {
      set((s) => ({
        resonatorArtMap: { ...s.resonatorArtMap, [params.resonatorId]: res.entry! }
      }))
      get().pushToast('success', res.message)
      return true
    }
    get().pushToast('error', res.message)
    return false
  },

  pickLocalCharacterArt: async (params) => {
    if (!window.solisApi) {
      get().pushToast('warning', '本地图片缓存导入需在 Electron 桌面端运行')
      return
    }
    const res = await window.solisApi.pickLocalCharacterArt(params)
    if (res.success && res.entry) {
      set((s) => ({
        resonatorArtMap: { ...s.resonatorArtMap, [params.resonatorId]: res.entry! }
      }))
      get().pushToast('success', res.message)
    } else if (!res.message.includes('取消')) {
      get().pushToast('error', res.message)
    }
  },

  clearResonatorArt: async (resonatorId, slot) => {
    if (!window.solisApi) return
    const updated = await window.solisApi.clearResonatorArt(resonatorId, slot)
    set({ resonatorArtMap: updated })
    get().pushToast('info', '已清除自定义立绘并恢复内置图')
  },

  checkForUpdates: async (silent = false) => {
    if (!window.solisApi) {
      if (!silent) get().pushToast('info', '检查更新仅在桌面端可用')
      return null
    }
    if (get().checkingUpdate) return get().updateInfo
    set({ checkingUpdate: true })
    try {
      const info = await window.solisApi.checkForUpdates()
      set({ updateInfo: info })
      if (info.hasUpdate) {
        get().pushToast('success', `发现新版本 v${info.latestVersion}，可在右上角设置中一键更新`)
      } else if (!silent) {
        if (info.error) {
          get().pushToast('warning', info.error)
        } else {
          get().pushToast('info', `当前 v${info.currentVersion} 已是最新版本`)
        }
      }
      return info
    } finally {
      set({ checkingUpdate: false })
    }
  },

  downloadAndInstallUpdate: async () => {
    const info = get().updateInfo
    if (!window.solisApi || !info?.downloadUrl || !info.assetName) {
      if (info?.releaseUrl) {
        void window.solisApi?.openExternalUrl(info.releaseUrl)
      }
      return
    }
    if (get().updateProgress?.status === 'downloading' || get().updateProgress?.status === 'launching') {
      return
    }
    const res = await window.solisApi.downloadAndInstallUpdate(info.downloadUrl, info.assetName)
    if (res.success) {
      get().pushToast('success', res.message)
    } else {
      get().pushToast('error', res.message)
    }
  }
}))
