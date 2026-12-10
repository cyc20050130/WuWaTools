import fs from 'fs'
import path from 'path'
import { DEFAULT_VERSION_WINDOWS } from '../../shared/data/wuwaCatalog'
import type { AppearanceSettings, GachaRecord, HotRulesBundle, ProfileSummary, SnapshotMeta, UidProfile } from '../../shared/types/domain'

const MAX_SNAPSHOTS = 12
let tmpSeq = 0

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  themeId: 'solis-obsidian', syncSystemTheme: false, cornerStyle: 'rounded', customAccent: null,
  wallpaperDataUrl: null, glassOpacity: 0.44, glassBlur: 24, motionQuality: 'ultra', maskUidByDefault: false, useWebGLShader: true
}

export const DEFAULT_HOT_RULES: HotRulesBundle = {
  rulesVersion: '2026.12.01', updatedAt: new Date().toISOString(), versions: DEFAULT_VERSION_WINDOWS, customWeightsOverride: {}
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${++tmpSeq}.tmp`
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8')
  fs.renameSync(tmpPath, filePath)
}

function readJsonSafe<T>(filePath: string): T | null {
  try { return fs.existsSync(filePath) ? (JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T) : null }
  catch { return null }
}

const sanitizeUid = (uid: string): string => uid.replace(/[^a-zA-Z0-9_-]/g, '').trim()

const toSummary = (p: UidProfile): ProfileSummary => ({
  uid: p.uid, label: p.label, region: p.region, isDemo: p.isDemo,
  totalPulls: p.records.length, fiveStarCount: p.records.reduce((n, r) => n + (r.qualityLevel === 5 ? 1 : 0), 0),
  echoCount: p.echoInventory.length, updatedAt: p.updatedAt
})

export class AtomicProfileStore {
  private readonly profilesDir: string
  private readonly settingsPath: string
  private readonly rulesPath: string
  private readonly statePath: string
  private readonly profileCache = new Map<string, UidProfile>()
  private summariesLoaded = false
  private activeUidCache: string | null = null
  private appearanceCache: AppearanceSettings | null = null
  private rulesCache: HotRulesBundle | null = null

  constructor(baseDir: string) {
    this.profilesDir = path.join(baseDir, 'profiles')
    this.settingsPath = path.join(baseDir, 'appearance.json')
    this.rulesPath = path.join(baseDir, 'rules', 'echo-rules.json')
    this.statePath = path.join(baseDir, 'app-state.json')
    fs.mkdirSync(this.profilesDir, { recursive: true })
    fs.mkdirSync(path.dirname(this.rulesPath), { recursive: true })
    for (const p of this.listProfiles()) if (p.isDemo) this.deleteProfile(p.uid)
    if (!fs.existsSync(this.settingsPath)) writeJsonAtomic(this.settingsPath, DEFAULT_APPEARANCE)
    if (!fs.existsSync(this.rulesPath)) writeJsonAtomic(this.rulesPath, DEFAULT_HOT_RULES)
  }

  /** @internal Used only by regression tests to verify demo-purge on restart */
  seedDemoProfiles(): void {
    const now = new Date().toISOString()
    const demo: UidProfile = {
      uid: '999000001', label: '演示档案', region: 'cn', isDemo: true, createdAt: now, updatedAt: now,
      records: [{ id: 'demo_1', cardPoolType: '1', resourceId: 1, qualityLevel: 5, resourceType: '角色', name: '今汐', count: 1, time: '2026-01-01 12:00:00' }],
      echoInventory: [], builds: {}
    }
    this.saveProfile(demo, { createSnapshot: false })
    this.setActiveUid(demo.uid)
  }

  private getProfileDir(uid: string): string {
    const safeUid = sanitizeUid(uid)
    if (!safeUid) throw new Error('无效的 UID（为空或包含非法字符）')
    return path.join(this.profilesDir, safeUid)
  }

  private getProfileFile = (uid: string) => path.join(this.getProfileDir(uid), 'profile.json')
  private getSnapshotsDir = (uid: string) => path.join(this.getProfileDir(uid), 'snapshots')

  getActiveUid(): string {
    const profiles = this.listProfiles()
    if (this.activeUidCache && profiles.some((p) => p.uid === this.activeUidCache)) return this.activeUidCache
    const state = readJsonSafe<{ activeUid?: string }>(this.statePath)
    return (this.activeUidCache = state?.activeUid && profiles.some((p) => p.uid === state.activeUid) ? state.activeUid : (profiles[0]?.uid ?? ''))
  }

  setActiveUid(uid: string): void {
    const prev = readJsonSafe<{ activeUid?: string; demoDismissed?: boolean }>(this.statePath) ?? {}
    writeJsonAtomic(this.statePath, { ...prev, activeUid: uid })
    this.activeUidCache = uid
  }

  markDemoDismissed(): void {
    const prev = readJsonSafe<{ activeUid?: string; demoDismissed?: boolean }>(this.statePath) ?? {}
    writeJsonAtomic(this.statePath, { ...prev, demoDismissed: true })
  }

  clearDemoProfiles(): number {
    this.markDemoDismissed()
    let removed = 0
    for (const p of this.listProfiles()) if (p.isDemo && this.deleteProfile(p.uid)) removed += 1
    return removed
  }

  listProfiles(): ProfileSummary[] {
    if (!this.summariesLoaded && fs.existsSync(this.profilesDir)) {
      for (const d of fs.readdirSync(this.profilesDir, { withFileTypes: true })) {
        if (!d.isDirectory()) continue
        const p = readJsonSafe<UidProfile>(path.join(this.profilesDir, d.name, 'profile.json'))
        if (p?.uid) this.profileCache.set(p.uid, p)
      }
      this.summariesLoaded = true
    }
    return Array.from(this.profileCache.values()).map(toSummary).sort((a, b) => b.totalPulls - a.totalPulls)
  }

  getProfile(uid: string): UidProfile | null {
    const safeUid = sanitizeUid(uid)
    if (!safeUid) return null
    const cached = this.profileCache.get(safeUid)
    if (cached) return cached
    const loaded = readJsonSafe<UidProfile>(this.getProfileFile(safeUid))
    if (loaded) this.profileCache.set(safeUid, loaded)
    return loaded
  }

  ensureProfile(uid: string, meta?: { label?: string; region?: 'cn' | 'global' }): { profile: UidProfile; created: boolean } {
    const cleanUid = sanitizeUid(uid)
    if (!cleanUid) throw new Error('无效的 UID（为空或包含非法字符）')
    const existing = this.getProfile(cleanUid)
    if (existing) {
      if (meta?.label?.trim() && existing.label === `漂泊者 ${cleanUid}`) {
        const renamed: UidProfile = { ...existing, label: meta.label.trim() }
        this.saveProfile(renamed, { createSnapshot: false })
        return { profile: renamed, created: false }
      }
      return { profile: existing, created: false }
    }
    this.clearDemoProfiles()
    const now = new Date().toISOString()
    const fresh: UidProfile = {
      uid: cleanUid, label: meta?.label?.trim() || `漂泊者 ${cleanUid}`, region: meta?.region ?? 'cn',
      isDemo: false, createdAt: now, updatedAt: now, records: [], echoInventory: [], builds: {}
    }
    this.saveProfile(fresh, { createSnapshot: false })
    this.setActiveUid(cleanUid)
    return { profile: fresh, created: true }
  }

  saveProfile(profile: UidProfile, options?: { createSnapshot?: boolean; snapshotReason?: string }): SnapshotMeta | null {
    const snapshotMeta = options?.createSnapshot ? this.createSnapshot(profile.uid, options.snapshotReason ?? '自动保护快照') : null
    const updated: UidProfile = { ...profile, updatedAt: new Date().toISOString() }
    writeJsonAtomic(this.getProfileFile(profile.uid), updated)
    this.profileCache.set(sanitizeUid(profile.uid), updated)
    return snapshotMeta
  }

  mergeRecords(
    uid: string, incoming: GachaRecord[], meta?: { label?: string; region?: 'cn' | 'global'; reason?: string }
  ): { profile: UidProfile; addedCount: number; snapshotId?: string } {
    const cleanUid = sanitizeUid(uid)
    if (!cleanUid) throw new Error('无效的 UID（为空或包含非法字符）')
    const existing = this.getProfile(cleanUid)
    const snapshotId = existing ? this.createSnapshot(cleanUid, meta?.reason ?? '导入抽卡记录前自动快照')?.id : undefined
    const now = new Date().toISOString()
    const base: UidProfile = existing ?? {
      uid: cleanUid, label: meta?.label ?? `漂泊者 ${cleanUid}`, region: meta?.region ?? 'cn',
      isDemo: false, createdAt: now, updatedAt: now, records: [], echoInventory: [], builds: {}
    }
    const sigCounts = new Map<string, number>()
    const sigOf = (r: GachaRecord) => `${r.cardPoolType}|${r.time}|${r.name}|${r.qualityLevel}|${r.resourceType}`
    for (const r of base.records) { const s = sigOf(r); sigCounts.set(s, (sigCounts.get(s) ?? 0) + 1) }

    const seenInBatch = new Map<string, number>()
    const toAppend: GachaRecord[] = []
    for (const r of incoming) {
      const s = sigOf(r)
      const nextCount = (seenInBatch.get(s) ?? 0) + 1
      seenInBatch.set(s, nextCount)
      if (nextCount > (sigCounts.get(s) ?? 0)) toAppend.push(r)
    }

    const nextProfile: UidProfile = {
      ...base,
      records: toAppend.length > 0 ? [...base.records, ...toAppend] : base.records,
      updatedAt: new Date().toISOString()
    }
    writeJsonAtomic(this.getProfileFile(cleanUid), nextProfile)
    this.profileCache.set(cleanUid, nextProfile)
    return { profile: nextProfile, addedCount: toAppend.length, snapshotId }
  }

  createSnapshot(uid: string, reason: string): SnapshotMeta | null {
    const current = this.getProfile(uid)
    if (!current) return null
    const snapDir = this.getSnapshotsDir(uid)
    fs.mkdirSync(snapDir, { recursive: true })
    const now = new Date()
    const id = `snap_${now.getTime()}_${Math.floor(Math.random() * 1000)}`
    const payload = { meta: { id, uid, createdAt: now.toISOString(), reason, recordCount: current.records.length, echoCount: current.echoInventory.length }, profile: current }
    const filePath = path.join(snapDir, `${id}.json`)
    writeJsonAtomic(filePath, payload)
    const sizeBytes = fs.statSync(filePath).size
    for (const old of this.listSnapshots(uid).slice(MAX_SNAPSHOTS)) {
      try { fs.rmSync(path.join(snapDir, `${old.id}.json`), { force: true }) } catch { /* ignore */ }
    }
    return { ...payload.meta, sizeBytes }
  }

  listSnapshots(uid: string): SnapshotMeta[] {
    const snapDir = this.getSnapshotsDir(uid)
    if (!fs.existsSync(snapDir)) return []
    const metas: SnapshotMeta[] = []
    for (const file of fs.readdirSync(snapDir)) {
      if (!file.endsWith('.json')) continue
      const fullPath = path.join(snapDir, file)
      const parsed = readJsonSafe<{ meta: Omit<SnapshotMeta, 'sizeBytes'> }>(fullPath)
      if (parsed?.meta) metas.push({ ...parsed.meta, sizeBytes: fs.statSync(fullPath).size })
    }
    return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  restoreSnapshot(uid: string, snapshotId: string): UidProfile | null {
    const cleanUid = sanitizeUid(uid)
    const cleanSnap = sanitizeUid(snapshotId)
    if (!cleanUid || !cleanSnap || cleanSnap !== snapshotId.trim()) return null
    const parsed = readJsonSafe<{ profile: UidProfile }>(path.join(this.getSnapshotsDir(cleanUid), `${cleanSnap}.json`))
    if (!parsed?.profile) return null
    this.createSnapshot(cleanUid, `回滚至 ${cleanSnap} 前的自动保护`)
    const restored: UidProfile = { ...parsed.profile, uid: cleanUid, updatedAt: new Date().toISOString() }
    writeJsonAtomic(this.getProfileFile(cleanUid), restored)
    this.profileCache.set(cleanUid, restored)
    return restored
  }

  deleteProfile(uid: string): boolean {
    const safeUid = sanitizeUid(uid)
    if (!safeUid) return false
    if (this.getProfile(safeUid)?.isDemo) this.markDemoDismissed()
    const dir = this.getProfileDir(safeUid)
    if (!fs.existsSync(dir)) return false
    fs.rmSync(dir, { recursive: true, force: true })
    this.profileCache.delete(safeUid)
    if (this.activeUidCache === safeUid) this.activeUidCache = null
    return true
  }

  getAppearance(): AppearanceSettings {
    return (this.appearanceCache ??= { ...DEFAULT_APPEARANCE, ...(readJsonSafe<Partial<AppearanceSettings>>(this.settingsPath) ?? {}) })
  }
  saveAppearance(settings: AppearanceSettings): AppearanceSettings { writeJsonAtomic(this.settingsPath, settings); return (this.appearanceCache = settings) }
  getHotRules(): HotRulesBundle {
    return (this.rulesCache ??= { ...DEFAULT_HOT_RULES, ...(readJsonSafe<Partial<HotRulesBundle>>(this.rulesPath) ?? {}) })
  }
  saveHotRules(bundle: HotRulesBundle): HotRulesBundle {
    const updated = { ...bundle, updatedAt: new Date().toISOString() }
    writeJsonAtomic(this.rulesPath, updated)
    return (this.rulesCache = updated)
  }
}
