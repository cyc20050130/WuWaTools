import fs from 'fs'
import path from 'path'
import { createDemoProfiles } from '../../shared/data/demoProfiles'
import { DEFAULT_VERSION_WINDOWS } from '../../shared/data/wuwaCatalog'
import type {
  AppearanceSettings,
  GachaRecord,
  HotRulesBundle,
  ProfileSummary,
  SnapshotMeta,
  UidProfile
} from '../../shared/types/domain'

const MAX_SNAPSHOTS = 12

export const DEFAULT_APPEARANCE: AppearanceSettings = {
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

export const DEFAULT_HOT_RULES: HotRulesBundle = {
  rulesVersion: '2026.12.01',
  updatedAt: new Date().toISOString(),
  versions: DEFAULT_VERSION_WINDOWS,
  customWeightsOverride: {}
}

/**
 * 原子落盘：先写临时文件再 rename 替换，防止断电/异常导致 JSON 损坏
 */
function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  const payload = JSON.stringify(data, null, 2)
  fs.writeFileSync(tmpPath, payload, 'utf-8')
  fs.renameSync(tmpPath, filePath)
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf-8')
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export class AtomicProfileStore {
  private readonly baseDir: string
  private readonly profilesDir: string
  private readonly settingsPath: string
  private readonly rulesPath: string
  private readonly statePath: string

  constructor(baseDir: string) {
    this.baseDir = baseDir
    this.profilesDir = path.join(baseDir, 'profiles')
    this.settingsPath = path.join(baseDir, 'appearance.json')
    this.rulesPath = path.join(baseDir, 'rules', 'echo-rules.json')
    this.statePath = path.join(baseDir, 'app-state.json')
    this.ensureInitialized()
  }

  private ensureInitialized(): void {
    fs.mkdirSync(this.profilesDir, { recursive: true })
    fs.mkdirSync(path.dirname(this.rulesPath), { recursive: true })

    // 自动清理旧版残留的演示档案，保持真实用户环境绝对干净
    for (const p of this.listProfiles()) {
      if (p.isDemo) {
        this.deleteProfile(p.uid)
      }
    }

    if (!fs.existsSync(this.settingsPath)) {
      writeJsonAtomic(this.settingsPath, DEFAULT_APPEARANCE)
    }
    if (!fs.existsSync(this.rulesPath)) {
      writeJsonAtomic(this.rulesPath, DEFAULT_HOT_RULES)
    }
  }

  seedDemoProfiles(): void {
    const demos = createDemoProfiles()
    for (const demo of demos) {
      this.saveProfile(demo, { createSnapshot: false })
    }
    this.setActiveUid(demos[0].uid)
  }

  private getProfileDir(uid: string): string {
    const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '')
    if (!safeUid) {
      throw new Error('无效的 UID（为空或包含非法字符）')
    }
    return path.join(this.profilesDir, safeUid)
  }

  private getProfileFile(uid: string): string {
    return path.join(this.getProfileDir(uid), 'profile.json')
  }

  private getSnapshotsDir(uid: string): string {
    return path.join(this.getProfileDir(uid), 'snapshots')
  }

  getActiveUid(): string {
    const state = readJsonSafe<{ activeUid?: string }>(this.statePath)
    const profiles = this.listProfiles()
    if (state?.activeUid && profiles.some((p) => p.uid === state.activeUid)) {
      return state.activeUid
    }
    return profiles[0]?.uid ?? ''
  }

  setActiveUid(uid: string): void {
    const prev = readJsonSafe<{ activeUid?: string; demoDismissed?: boolean }>(this.statePath) ?? {}
    writeJsonAtomic(this.statePath, { ...prev, activeUid: uid })
  }

  markDemoDismissed(): void {
    const prev = readJsonSafe<{ activeUid?: string; demoDismissed?: boolean }>(this.statePath) ?? {}
    writeJsonAtomic(this.statePath, { ...prev, demoDismissed: true })
  }

  clearDemoProfiles(): number {
    this.markDemoDismissed()
    let removed = 0
    for (const p of this.listProfiles()) {
      if (p.isDemo) {
        if (this.deleteProfile(p.uid)) removed += 1
      }
    }
    return removed
  }

  listProfiles(): ProfileSummary[] {
    if (!fs.existsSync(this.profilesDir)) return []
    const dirs = fs
      .readdirSync(this.profilesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())

    const summaries: ProfileSummary[] = []
    for (const d of dirs) {
      const profile = readJsonSafe<UidProfile>(path.join(this.profilesDir, d.name, 'profile.json'))
      if (!profile) continue
      summaries.push({
        uid: profile.uid,
        label: profile.label,
        region: profile.region,
        isDemo: profile.isDemo,
        totalPulls: profile.records.length,
        fiveStarCount: profile.records.filter((r) => r.qualityLevel === 5).length,
        echoCount: profile.echoInventory.length,
        updatedAt: profile.updatedAt
      })
    }

    return summaries.sort((a, b) => b.totalPulls - a.totalPulls)
  }

  getProfile(uid: string): UidProfile | null {
    if (!uid || !uid.replace(/[^a-zA-Z0-9_-]/g, '')) return null
    return readJsonSafe<UidProfile>(this.getProfileFile(uid))
  }

  /**
   * 获取或自动创建指定 UID 的真实档案（若不存在则清除演示档案并初始化空档案）
   */
  ensureProfile(
    uid: string,
    meta?: { label?: string; region?: 'cn' | 'global' }
  ): { profile: UidProfile; created: boolean } {
    const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').trim()
    if (!cleanUid) {
      throw new Error('无效的 UID（为空或包含非法字符）')
    }
    const existing = this.getProfile(cleanUid)
    if (existing) {
      if (meta?.label && existing.label === `漂泊者 ${cleanUid}` && meta.label.trim()) {
        const renamed: UidProfile = { ...existing, label: meta.label.trim() }
        this.saveProfile(renamed, { createSnapshot: false })
        return { profile: renamed, created: false }
      }
      return { profile: existing, created: false }
    }
    this.clearDemoProfiles()
    const now = new Date().toISOString()
    const fresh: UidProfile = {
      uid: cleanUid,
      label: meta?.label?.trim() || `漂泊者 ${cleanUid}`,
      region: meta?.region ?? 'cn',
      isDemo: false,
      createdAt: now,
      updatedAt: now,
      records: [],
      echoInventory: [],
      builds: {}
    }
    this.saveProfile(fresh, { createSnapshot: false })
    this.setActiveUid(cleanUid)
    return { profile: fresh, created: true }
  }

  saveProfile(
    profile: UidProfile,
    options?: { createSnapshot?: boolean; snapshotReason?: string }
  ): SnapshotMeta | null {
    const shouldSnapshot = options?.createSnapshot ?? false
    let snapshotMeta: SnapshotMeta | null = null
    if (shouldSnapshot) {
      snapshotMeta = this.createSnapshot(
        profile.uid,
        options?.snapshotReason ?? '自动保护快照'
      )
    }

    const updated: UidProfile = {
      ...profile,
      updatedAt: new Date().toISOString()
    }
    writeJsonAtomic(this.getProfileFile(profile.uid), updated)
    return snapshotMeta
  }

  /**
   * 合并抽卡记录（高危操作前自动保留快照，最多滚动保留 12 份）
   */
  mergeRecords(
    uid: string,
    incoming: GachaRecord[],
    meta?: { label?: string; region?: 'cn' | 'global'; reason?: string }
  ): { profile: UidProfile; addedCount: number; snapshotId?: string } {
    const existing = this.getProfile(uid)
    let snapshotId: string | undefined

    if (existing) {
      const snap = this.createSnapshot(uid, meta?.reason ?? '导入抽卡记录前自动快照')
      snapshotId = snap?.id
    }

    const baseProfile: UidProfile = existing ?? {
      uid,
      label: meta?.label ?? `漂泊者 ${uid}`,
      region: meta?.region ?? 'cn',
      isDemo: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      records: [],
      echoInventory: [],
      builds: {}
    }

    // 使用多维指纹执行无损去重合并（保留同一时间戳内的多条十连记录）
    const signatureCounts = new Map<string, number>()
    const makeSig = (r: GachaRecord) =>
      `${r.cardPoolType}|${r.time}|${r.name}|${r.qualityLevel}|${r.resourceType}`

    for (const r of baseProfile.records) {
      const sig = makeSig(r)
      signatureCounts.set(sig, (signatureCounts.get(sig) ?? 0) + 1)
    }

    const incomingGrouped = new Map<string, GachaRecord[]>()
    for (const r of incoming) {
      const sig = makeSig(r)
      const list = incomingGrouped.get(sig) ?? []
      list.push(r)
      incomingGrouped.set(sig, list)
    }

    const toAppend: GachaRecord[] = []
    for (const [sig, list] of incomingGrouped.entries()) {
      const alreadyHave = signatureCounts.get(sig) ?? 0
      if (list.length > alreadyHave) {
        toAppend.push(...list.slice(alreadyHave))
      }
    }

    const mergedRecords = [...baseProfile.records, ...toAppend]
    const nextProfile: UidProfile = {
      ...baseProfile,
      records: mergedRecords,
      updatedAt: new Date().toISOString()
    }

    writeJsonAtomic(this.getProfileFile(uid), nextProfile)
    return { profile: nextProfile, addedCount: toAppend.length, snapshotId }
  }

  /**
   * 为指定 UID 创建当前状态快照，并自动淘汰超过 12 份的最旧快照
   */
  createSnapshot(uid: string, reason: string): SnapshotMeta | null {
    const current = this.getProfile(uid)
    if (!current) return null

    const snapDir = this.getSnapshotsDir(uid)
    fs.mkdirSync(snapDir, { recursive: true })

    const now = new Date()
    const id = `snap_${now.getTime()}_${Math.floor(Math.random() * 1000)}`
    const payload = {
      meta: {
        id,
        uid,
        createdAt: now.toISOString(),
        reason,
        recordCount: current.records.length,
        echoCount: current.echoInventory.length
      },
      profile: current
    }

    const filePath = path.join(snapDir, `${id}.json`)
    writeJsonAtomic(filePath, payload)
    const stat = fs.statSync(filePath)

    // 滚动保留最新 12 份
    this.pruneSnapshots(uid)

    return {
      ...payload.meta,
      sizeBytes: stat.size
    }
  }

  private pruneSnapshots(uid: string): void {
    const list = this.listSnapshots(uid)
    if (list.length <= MAX_SNAPSHOTS) return
    const snapDir = this.getSnapshotsDir(uid)
    const toRemove = list.slice(MAX_SNAPSHOTS)
    for (const item of toRemove) {
      const p = path.join(snapDir, `${item.id}.json`)
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p)
      } catch {
        // ignore cleanup race
      }
    }
  }

  listSnapshots(uid: string): SnapshotMeta[] {
    const snapDir = this.getSnapshotsDir(uid)
    if (!fs.existsSync(snapDir)) return []
    const files = fs.readdirSync(snapDir).filter((f) => f.endsWith('.json'))
    const metas: SnapshotMeta[] = []

    for (const file of files) {
      const fullPath = path.join(snapDir, file)
      const parsed = readJsonSafe<{ meta: Omit<SnapshotMeta, 'sizeBytes'> }>(fullPath)
      if (!parsed?.meta) continue
      const stat = fs.statSync(fullPath)
      metas.push({
        ...parsed.meta,
        sizeBytes: stat.size
      })
    }

    return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  restoreSnapshot(uid: string, snapshotId: string): UidProfile | null {
    const snapPath = path.join(this.getSnapshotsDir(uid), `${snapshotId}.json`)
    const parsed = readJsonSafe<{ profile: UidProfile }>(snapPath)
    if (!parsed?.profile) return null

    // 回滚前也先备份当前状态，做到绝对防误操作
    this.createSnapshot(uid, `回滚至 ${snapshotId} 前的自动保护`)
    writeJsonAtomic(this.getProfileFile(uid), {
      ...parsed.profile,
      updatedAt: new Date().toISOString()
    })
    return this.getProfile(uid)
  }

  deleteProfile(uid: string): boolean {
    if (!uid || !uid.replace(/[^a-zA-Z0-9_-]/g, '')) return false
    const existing = this.getProfile(uid)
    if (existing?.isDemo) {
      this.markDemoDismissed()
    }
    const dir = this.getProfileDir(uid)
    if (!fs.existsSync(dir)) return false
    fs.rmSync(dir, { recursive: true, force: true })
    return true
  }

  getAppearance(): AppearanceSettings {
    return {
      ...DEFAULT_APPEARANCE,
      ...(readJsonSafe<Partial<AppearanceSettings>>(this.settingsPath) ?? {})
    }
  }

  saveAppearance(settings: AppearanceSettings): AppearanceSettings {
    writeJsonAtomic(this.settingsPath, settings)
    return settings
  }

  getHotRules(): HotRulesBundle {
    return {
      ...DEFAULT_HOT_RULES,
      ...(readJsonSafe<Partial<HotRulesBundle>>(this.rulesPath) ?? {})
    }
  }

  saveHotRules(bundle: HotRulesBundle): HotRulesBundle {
    const updated: HotRulesBundle = {
      ...bundle,
      updatedAt: new Date().toISOString()
    }
    writeJsonAtomic(this.rulesPath, updated)
    return updated
  }
}
