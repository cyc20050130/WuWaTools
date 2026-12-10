import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { GachaApiConnector } from '../src/main/connectors/gachaApiConnector'
import { KuroBbsConnector } from '../src/main/connectors/kuroBbsConnector'
import { UniversalIOConnector } from '../src/main/connectors/universalIOConnector'
import { GitHubUpdateConnector, isNewerVersion } from '../src/main/connectors/updateConnector'
import { AtomicProfileStore } from '../src/main/storage/profileStore'
import {
  DEFAULT_VERSION_WINDOWS,
  RESONATOR_CATALOG,
  SONATA_SETS,
  STANDARD_FIVE_STAR_CHARS,
  SUBSTAT_META,
  makeWeights
} from '../src/shared/data/wuwaCatalog'
import { computeExactDPPlanner } from '../src/shared/engines/dpPlanner'
import {
  compareEmbryoTryOn,
  evaluateResonatorBuild,
  evaluateSubstat,
  rankAccountTopEchoes,
  scoreEchoItem
} from '../src/shared/engines/echoScoring'
import {
  analyzeGachaRecords,
  buildArchiveCollection,
  buildVersionSummaries,
  getTheoreticalFiveStarPmf,
  getWuWaFiveStarRateAtPull,
  sortRecordsChronologically
} from '../src/shared/engines/gachaAnalytics'
import type {
  BannerType,
  EchoCost,
  EchoItem,
  EchoWeightConfig,
  GachaRecord,
  MainStatKey,
  PlannerInput,
  ResonatorBuild,
  SubstatKey
} from '../src/shared/types/domain'

// ============================================================================
// Zero-Dependency Deterministic Seeded Property-Based Testing Harness
// ============================================================================
class SeededRng {
  private state: number
  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9
  }
  next(): number {
    // Mulberry32 deterministic PRNG
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  bool(p = 0.5): boolean {
    return this.next() < p
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]
  }
  float(min: number, max: number): number {
    return min + this.next() * (max - min)
  }
  string(alphabet: string, minLen: number, maxLen: number): string {
    const len = this.int(minLen, maxLen)
    let out = ''
    for (let i = 0; i < len; i++) out += alphabet[Math.floor(this.next() * alphabet.length)]
    return out
  }
}

function forAll<T>(
  name: string,
  trials: number,
  seed: number,
  gen: (rng: SeededRng, trial: number) => T,
  prop: (val: T, trial: number) => void,
  shrink?: (val: T) => T[]
): void {
  const rng = new SeededRng(seed)
  for (let i = 0; i < trials; i++) {
    const sample = gen(rng, i)
    try {
      prop(sample, i)
    } catch (err) {
      let minimal = sample
      let minErr = err
      if (shrink) {
        let improved = true
        for (let step = 0; step < 30 && improved; step++) {
          improved = false
          for (const cand of shrink(minimal)) {
            try {
              prop(cand, i)
            } catch (e2) {
              minimal = cand
              minErr = e2
              improved = true
              break
            }
          }
        }
      }
      const msg = minErr instanceof Error ? minErr.message : String(minErr)
      throw new Error(
        `[Property "${name}" failed on trial ${i}/${trials} (seed=${seed})]\nMinimal counterexample: ${JSON.stringify(minimal)}\nReason: ${msg}`
      )
    }
  }
}

async function forAllAsync<T>(
  name: string,
  trials: number,
  seed: number,
  gen: (rng: SeededRng, trial: number) => T,
  prop: (val: T, trial: number) => Promise<void>
): Promise<void> {
  const rng = new SeededRng(seed)
  for (let i = 0; i < trials; i++) {
    const sample = gen(rng, i)
    try {
      await prop(sample, i)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(
        `[Async Property "${name}" failed on trial ${i}/${trials} (seed=${seed})]\nCounterexample: ${JSON.stringify(sample)}\nReason: ${msg}`
      )
    }
  }
}

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}
afterAll(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!
    if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true })
  }
})

// Brute-force naive reference DP convolution (for differential proof of O(L) engine)
function refConvolve(a: number[], b: number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0)
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 0) continue
    for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]
  }
  return out
}
function refCharCopyPmf(startPity: number, guaranteed: boolean): number[] {
  const first = getTheoreticalFiveStarPmf(startPity)
  if (guaranteed) return first
  const loseWin = refConvolve(first, getTheoreticalFiveStarPmf(0))
  const out = new Array<number>(loseWin.length).fill(0)
  for (let i = 0; i < first.length; i++) out[i] += first[i] * 0.5
  for (let i = 0; i < loseWin.length; i++) out[i] += loseWin[i] * 0.5
  return out
}
function refComputeProb(c: number, w: number, g: boolean, pc: number, pw: number, budget: number) {
  if (c === 0 && w === 0) return { p: 1, exp: 0, p50: 0, p80: 0, p95: 0 }
  let pmf = [1]
  const freshChar = refCharCopyPmf(0, false)
  for (let i = 0; i < c; i++) pmf = refConvolve(pmf, i === 0 ? refCharCopyPmf(pc, g) : freshChar)
  const freshW = getTheoreticalFiveStarPmf(0)
  for (let i = 0; i < w; i++) pmf = refConvolve(pmf, i === 0 ? getTheoreticalFiveStarPmf(pw) : freshW)
  let acc = 0, exp = 0, p50 = pmf.length - 1, p80 = pmf.length - 1, p95 = pmf.length - 1
  let f50 = false, f80 = false, f95 = false
  const cdf = new Array<number>(pmf.length)
  for (let n = 0; n < pmf.length; n++) {
    acc += pmf[n]
    const v = Math.min(1, acc)
    cdf[n] = v
    exp += n * pmf[n]
    if (!f50 && v >= 0.5) { p50 = n; f50 = true }
    if (!f80 && v >= 0.8) { p80 = n; f80 = true }
    if (!f95 && v >= 0.95) { p95 = n; f95 = true }
  }
  const raw = budget >= cdf.length - 1 ? 1 : (cdf[budget] ?? 0)
  return { p: Number(raw.toFixed(4)), exp: Number(exp.toFixed(1)), p50, p80, p95 }
}

const SUBSTAT_KEYS = Object.keys(SUBSTAT_META) as SubstatKey[]
const MAIN_KEYS: MainStatKey[] = ['crit_rate', 'crit_dmg', 'atk_pct', 'hp_pct', 'aero_dmg', 'energy_regen']
const BANNERS: BannerType[] = ['1', '2', '3', '4', '5', '6', '7']

function genGachaRecord(rng: SeededRng, idx: number, fixedTime?: string): GachaRecord {
  const banner = rng.pick(BANNERS)
  const q = rng.pick([3, 3, 3, 3, 4, 5] as const)
  const isChar = q === 5 ? (banner === '1' || banner === '3') : q === 4 ? rng.bool() : false
  const names5C = ['卡提希娅', '今汐', '椿', '维里奈', '安可', 'Verina', 'Encore', 'Calcharo', 'ヴェリーナ', '維里奈']
  const names5W = ['不屈命定之冠', '裁春', '时和岁稔', '千古洑流']
  const names4 = ['散华', '莫特斐', '奇幻变奏', '丹瑾']
  const names3 = ['源能迅刀·测肆', '远行者长刃·洞察']
  const y = rng.int(2024, 2026), m = rng.int(1, 12), d = rng.int(1, 28)
  const h = rng.int(0, 23), mn = rng.int(0, 59), s = rng.int(0, 59)
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  const time = fixedTime ?? `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(mn)}:${pad(s)}`
  return {
    id: `prop_${idx}_${rng.int(1, 99999)}`,
    cardPoolType: banner,
    resourceId: rng.int(1000, 99999),
    qualityLevel: q,
    resourceType: isChar ? '角色' : '武器',
    name: q === 5 ? (isChar ? rng.pick(names5C) : rng.pick(names5W)) : q === 4 ? rng.pick(names4) : rng.pick(names3),
    count: 1,
    time
  }
}

function genEchoItem(rng: SeededRng, id: string): EchoItem {
  const count = rng.int(0, 5)
  const substats = []
  const used = new Set<number>()
  for (let i = 0; i < count; i++) {
    let kIdx = rng.int(0, SUBSTAT_KEYS.length - 1)
    while (used.has(kIdx)) kIdx = (kIdx + 1) % SUBSTAT_KEYS.length
    used.add(kIdx)
    const key = SUBSTAT_KEYS[kIdx]
    const tiers = SUBSTAT_META[key].tiers
    substats.push({ key, value: rng.bool(0.85) ? rng.pick(tiers) : rng.float(0, tiers[tiers.length - 1] * 1.2) })
  }
  return {
    id,
    name: `Echo_${id}`,
    cost: rng.pick([4, 3, 1] as EchoCost[]),
    level: rng.int(0, 25),
    sonataSet: rng.pick(SONATA_SETS),
    mainStatKey: rng.pick(MAIN_KEYS),
    mainStatValue: rng.pick([18, 22, 30, 32, 44]),
    substats
  }
}

function genPlannerBase(rng: SeededRng): PlannerInput {
  return {
    astrite: rng.int(0, 120000),
    radiantTide: rng.int(0, 200),
    forgingTide: rng.int(0, 100),
    afterglowCoral: rng.int(0, 800),
    useCoralForPulls: rng.bool(),
    daysUntilEnd: rng.int(0, 90),
    hasLuniteSub: rng.bool(),
    hasPodcast: rng.bool(),
    towerPeriods: rng.int(0, 6),
    eventAstrite: rng.int(0, 12000),
    currentCharPity: rng.int(0, 79),
    isCharGuaranteed: rng.bool(),
    currentWeaponPity: rng.int(0, 79),
    targetCharCopies: rng.int(0, 7),
    targetWeaponCopies: rng.int(0, 5)
  }
}

// ============================================================================
// 1. AtomicProfileStore: Path-Traversal, Idempotent Create & Demo Purge
// ============================================================================
describe('Property Suite 1: AtomicProfileStore Safety & Idempotency', () => {
  it('never touches profiles/ root or escapes sandbox on empty/path-traversal UIDs & snapshotIds (200 trials)', () => {
    const tmp = makeTempDir('wuwa-prop-store-')
    const store = new AtomicProfileStore(tmp)
    const { profile: safeProfile } = store.ensureProfile('108001234', { label: 'SafeUser', region: 'cn' })
    store.saveProfile({ ...safeProfile, records: [genGachaRecord(new SeededRng(1), 1)] }, { createSnapshot: true, snapshotReason: 'init' })
    const profilesRoot = path.join(tmp, 'profiles')

    const maliciousSeeds = [
      '', '   ', '..', '../..', '../../etc/passwd', '..\\..\\profiles', '/', '\\',
      '///', '....', '.:*?<>|', '\0\n\t', '   ...///   ', '../108001234/../../'
    ]
    forAll(
      'store path-traversal & empty UID safety',
      200,
      1001,
      (rng, t) =>
        t < maliciousSeeds.length
          ? maliciousSeeds[t]
          : rng.string(' ./\\:*?"<>|!@#$%^&*()~`\0', 0, 20),
      (badUid) => {
        const sanitized = badUid.replace(/[^a-zA-Z0-9_-]/g, '')
        if (!sanitized) {
          expect(store.deleteProfile(badUid)).toBe(false)
          expect(store.getProfile(badUid)).toBeNull()
          expect(() => store.ensureProfile(badUid)).toThrow()
        }
        // Snapshot traversal must NEVER read outside snapshots/
        const badSnap = `../../${badUid || '108001234'}/profile`
        expect(store.restoreSnapshot('108001234', badSnap)).toBeNull()
        // Safe profile & profiles root MUST remain completely intact
        expect(fs.existsSync(profilesRoot)).toBe(true)
        expect(store.getProfile('108001234')?.records).toHaveLength(1)
      }
    )
  })

  it('ensureProfile is non-destructively idempotent on existing UIDs and purges isDemo profiles cleanly (150 trials)', () => {
    const tmp = makeTempDir('wuwa-prop-idem-')
    const store = new AtomicProfileStore(tmp)
    forAll(
      'ensureProfile non-destructive idempotency & zero demo leaks',
      150,
      1002,
      (rng) => ({
        uid: String(rng.int(100000000, 999999999)),
        recCount: rng.int(1, 5),
        newLabel: rng.string('abcXYZ测试', 1, 8)
      }),
      ({ uid, recCount, newLabel }, trial) => {
        const rng = new SeededRng(5000 + trial)
        const recs = Array.from({ length: recCount }, (_, i) => genGachaRecord(rng, i))
        // Inject a demo profile to ensure creating real UID purges it
        if (trial % 15 === 0) {
          store.saveProfile({
            uid: `demo_${trial}`, label: '演示', region: 'cn', isDemo: true,
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
            records: [], echoInventory: [], builds: {}
          })
        }
        const first = store.ensureProfile(uid, { region: 'cn' })
        store.saveProfile({ ...first.profile, records: recs }, { createSnapshot: false })

        // Re-ensuring the same existing UID must NEVER overwrite records
        const second = store.ensureProfile(uid, { label: newLabel, region: 'global' })
        expect(second.created).toBe(false)
        expect(second.profile.records).toHaveLength(recCount)
        expect(store.listProfiles().every((p) => !p.isDemo)).toBe(true)
      }
    )
    // Reloading a brand-new AtomicProfileStore instance must auto-purge any disk demo profiles
    store.saveProfile({
      uid: '108429301', label: 'Legacy Demo', region: 'cn', isDemo: true,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      records: [], echoInventory: [], builds: {}
    })
    const reloaded = new AtomicProfileStore(tmp)
    expect(reloaded.listProfiles().some((p) => p.isDemo || p.uid === '108429301')).toBe(false)
  })
})

// ============================================================================
// 2. mergeRecords & UniversalIOConnector (CSV / WWGF / UIGF v4 / JSON)
// ============================================================================
describe('Property Suite 2: mergeRecords & UniversalIOConnector Algebra', () => {
  it('mergeRecords is idempotent, order-invariant (commutative), and sanitizes dirty UIDs (150 trials)', () => {
    const tmp = makeTempDir('wuwa-prop-merge-')
    const store = new AtomicProfileStore(tmp)
    const sigOf = (r: GachaRecord) => `${r.cardPoolType}|${r.time}|${r.name}|${r.qualityLevel}|${r.resourceType}`

    forAll(
      'mergeRecords idempotency & batch commutativity',
      150,
      2001,
      (rng, t) => {
        const shared = Array.from({ length: rng.int(1, 6) }, (_, i) => genGachaRecord(rng, i))
        const onlyA = Array.from({ length: rng.int(0, 6) }, (_, i) => genGachaRecord(rng, 100 + i))
        const onlyB = Array.from({ length: rng.int(0, 6) }, (_, i) => genGachaRecord(rng, 200 + i))
        return { uidA: `../ab_${t}`, uidB: `ba_${t}`, batchA: [...shared, ...onlyA], batchB: [...shared, ...onlyB] }
      },
      ({ uidA, uidB, batchA, batchB }) => {
        // A then B
        const m1 = store.mergeRecords(uidA, batchA)
        expect(m1.profile.uid).toBe(uidA.replace(/[^a-zA-Z0-9_-]/g, ''))
        const m1b = store.mergeRecords(uidA, batchB)
        // Idempotency: merging batchA again adds 0
        const idem = store.mergeRecords(uidA, batchA)
        expect(idem.addedCount).toBe(0)
        expect(idem.profile.records).toHaveLength(m1b.profile.records.length)

        // B then A
        store.mergeRecords(uidB, batchB)
        const m2a = store.mergeRecords(uidB, batchA)

        // Exact multiset commutativity
        const sigsAB = m1b.profile.records.map(sigOf).sort()
        const sigsBA = m2a.profile.records.map(sigOf).sort()
        expect(sigsAB).toEqual(sigsBA)
      }
    )
  })

  it('UniversalIOConnector round-trips JSON/WWGF/UIGF v4/CSV with BOM, RFC-4180 quotes, commas & JP/TC types (200 trials)', () => {
    const io = new UniversalIOConnector()
    forAll(
      'UniversalIO multi-format round-trip',
      200,
      2002,
      (rng) => {
        const trickyNames = ['忌炎', '卡提希娅,限定', '武器"特殊"版', 'Verina, 5★', '共鸣者·测试']
        const count = rng.int(1, 12)
        const records: GachaRecord[] = Array.from({ length: count }, (_, i) => ({
          ...genGachaRecord(rng, i),
          id: rng.bool(0.3) ? `id,${i},"q"` : `rec_${i}_${rng.int(1, 999)}`,
          name: rng.pick(trickyNames)
        }))
        const fmt = rng.pick(['json', 'wwgf', 'uigf_v4', 'csv'] as const)
        const addExtraBom = rng.bool()
        return { records, fmt, addExtraBom }
      },
      ({ records, fmt, addExtraBom }) => {
        const profile = {
          uid: '108888888', label: 'PropTest', region: 'cn' as const,
          createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
          records, echoInventory: [], builds: {}
        }
        const { content, extension } = io.serializeExport(profile, fmt)
        const input = addExtraBom ? '\uFEFF' + content : content
        const parsed = io.parseImportText(input, `prop.${extension}`)
        expect(parsed.records).toHaveLength(records.length)
        for (let i = 0; i < records.length; i++) {
          expect(parsed.records[i].name).toBe(records[i].name)
          expect(parsed.records[i].cardPoolType).toBe(records[i].cardPoolType)
          expect(parsed.records[i].qualityLevel).toBe(records[i].qualityLevel)
          expect(parsed.records[i].resourceType).toBe(records[i].resourceType)
          expect(parsed.records[i].time).toBe(records[i].time)
        }
      }
    )

    // Explicit JP/TC 共鳴者 / 共鸣者 CSV classification property (Counterexample #16 regression)
    forAll(
      'CSV multilingual resourceType classification',
      150,
      2003,
      (rng) => {
        const isChar = rng.bool()
        const rawType = isChar
          ? rng.pick(['角色', 'Resonator', 'Character', 'resonator', '共鳴者', '共鸣者'])
          : rng.pick(['武器', 'Weapon', 'weapon', 'Sword', ''])
        return { isChar, rawType }
      },
      ({ isChar, rawType }) => {
        const csv = `\uFEFFid,cardPoolType,name,resourceType,qualityLevel,count,time\nr1,1,"今汐",${rawType},5,1,"2025-06-01 12:00:00"`
        const parsed = io.parseImportText(csv, 'jp.csv')
        expect(parsed.records[0].resourceType).toBe(isChar ? '角色' : '武器')
      }
    )
  })
})

// ============================================================================
// 3. GachaApiConnector: CN / EN / JP resourceType & Chronological Reversal
// ============================================================================
describe('Property Suite 3: GachaApiConnector Classification Across All 7 Banners', () => {
  it('classifies CN/EN/JP resourceTypes and reverses API newest-first order across all 7 banners (30 trials)', async () => {
    const api = new GachaApiConnector()
    // Stub setTimeout so 200ms banner throttling runs instantaneously in tests
    const origSetTimeout = globalThis.setTimeout
    const stSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((cb: () => void) => origSetTimeout(cb, 0)) as typeof setTimeout)

    try {
      await forAllAsync(
        'GachaApiConnector multilingual resourceType & banner ordering',
        30,
        3001,
        (rng) => {
          const perBanner = BANNERS.map(() =>
            Array.from({ length: rng.int(0, 4) }, (_, idx) => {
              const isChar = rng.bool()
              return {
                isChar,
                rawType: isChar
                  ? rng.pick(['角色', 'Resonator', 'Character', '共鳴者', '共鸣者'])
                  : rng.pick(['武器', 'Weapon', 'Armament']),
                qualityLevel: rng.pick([3, 4, 5, 99]),
                name: `Item_${idx}_${rng.int(1, 999)}`,
                time: `2025-06-${String(20 - idx).padStart(2, '0')} 12:00:00`
              }
            })
          )
          return { perBanner, isGlobal: rng.bool() }
        },
        async ({ perBanner, isGlobal }) => {
          const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
            const body = JSON.parse(String(init?.body ?? '{}')) as { cardPoolType: number }
            const items = perBanner[body.cardPoolType - 1] ?? []
            return new Response(
              JSON.stringify({
                code: 0,
                data: items.map((it, i) => ({
                  cardPoolType: String(body.cardPoolType),
                  resourceId: 100 + i,
                  qualityLevel: it.qualityLevel,
                  resourceType: it.rawType,
                  name: it.name,
                  count: 1,
                  time: it.time
                }))
              }),
              { status: 200 }
            )
          })
          try {
            const url = isGlobal
              ? 'https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?svr_id=10cd7254&player_id=701234567&lang=en&record_id=rec1&resources_id=res1'
              : 'https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=101234567&lang=zh-Hans&record_id=rec1&resources_id=res1'
            const res = await api.fetchByUrl(url)
            expect(res.region).toBe(isGlobal ? 'global' : 'cn')
            let offset = 0
            for (let b = 0; b < 7; b++) {
              const expected = [...perBanner[b]].reverse()
              for (let i = 0; i < expected.length; i++) {
                const got = res.records[offset++]
                expect(got.cardPoolType).toBe(String(b + 1))
                expect(got.resourceType).toBe(expected[i].isChar ? '角色' : '武器')
                expect([3, 4, 5]).toContain(got.qualityLevel)
                expect(got.name).toBe(expected[i].name)
              }
            }
          } finally {
            fetchSpy.mockRestore()
          }
        }
      )
    } finally {
      stSpy.mockRestore()
    }
  })
})

// ============================================================================
// 4. KuroBbsConnector: Headers, Fallbacks, Parsing, Uncataloged Preservation & Token Validation
// ============================================================================
describe('Property Suite 4: KuroBbsConnector Headers, Fallbacks & Parsing Invariants', () => {
  const makeKuro = () =>
    new KuroBbsConnector({
      getKuroCredentials: () => ({ kuroBbsToken: 'valid-kuro-jwt-token-1234567890' }),
      saveKuroCredentials: () => undefined,
      markSynced: () => undefined,
      clearKuroCredentials: () => undefined
    } as never)

  it('builds clean ios/android/h5 headers: never SOLIS devCode, never mobile Origin/Referer (200 trials)', () => {
    const kuro = makeKuro()
    forAll(
      'KuroBbs buildHeaders invariants',
      200,
      4001,
      (rng) => ({
        token: rng.string('abcdef0123456789', 16, 40),
        devCode: rng.pick([undefined, '', 'SOLIS-WIN', 'solis-legacy-123', 'Solis_Old', rng.string('0123456789abcdef', 32, 40)]),
        bat: rng.bool() ? rng.string('xyz0123456789', 10, 24) : undefined,
        source: rng.pick(['ios', 'android', 'h5'] as const)
      }),
      ({ token, devCode, bat, source }) => {
        const hdrs = kuro.buildHeaders(token, devCode, bat, source)
        expect(hdrs.devCode.length).toBeGreaterThan(0)
        expect(hdrs.devCode.toUpperCase().startsWith('SOLIS')).toBe(false)
        expect(hdrs.did).toBe(hdrs.devCode)
        expect(hdrs.token).toBe(token)
        if (bat) expect(hdrs['b-at']).toBe(bat)
        else expect(hdrs['b-at']).toBeUndefined()
        if (source === 'ios' || source === 'android') {
          expect(hdrs.Origin).toBeUndefined()
          expect(hdrs.Referer).toBeUndefined()
        } else {
          expect(hdrs.Origin).toBe('https://www.kurobbs.com')
          expect(hdrs.Referer).toBe('https://www.kurobbs.com/')
        }
      }
    )
  })

  it('parses stringified payloads, null echo slots, punctuation names, preserves uncataloged & never pollutes cartethyia (200 trials)', () => {
    const kuro = makeKuro()
    forAll(
      'parseKuroPayload invariants',
      200,
      4002,
      (rng) => {
        const known = rng.pick(RESONATOR_CATALOG.filter((r) => r.id !== 'cartethyia'))
        const sep = rng.pick([' ', '·', '・', '  ', ''])
        const noisyKnownName = known.name.split('').join(sep)
        const unknownName = `未知角色_${rng.string('XYZ0123456789', 4, 8)}`
        const nullMask = Array.from({ length: 5 }, () => rng.bool(0.45))
        const stringifyMode = rng.pick(['obj', 'rootStr', 'dataStr'] as const)
        return { known, noisyKnownName, unknownName, nullMask, stringifyMode }
      },
      ({ known, noisyKnownName, unknownName, nullMask, stringifyMode }) => {
        const equipPhantomList = nullMask.map((isNull, idx) =>
          isNull
            ? null
            : {
                phantomProp: { name: `Echo_${idx}`, cost: idx === 0 ? 4 : 3 },
                level: 25,
                fetterDetail: { name: '浮星祛暗' },
                mainProps: [{ attributeName: '暴击', attributeValue: '22%' }],
                subProps: [
                  { attributeName: '暴击', attributeValue: '8.7%' },
                  { attributeName: '攻击', attributeValue: '9.4%' },
                  { attributeName: '攻击', attributeValue: '50' }
                ]
              }
        )
        const raw = {
          roleList: [
            { roleName: unknownName, level: 80, echoes: [] },
            {
              role: { roleName: noisyKnownName, level: 90, chainUnlockNum: 3 },
              phantomData: { equipPhantomList }
            }
          ]
        }
        const payload =
          stringifyMode === 'rootStr'
            ? JSON.stringify(raw)
            : stringifyMode === 'dataStr'
              ? { data: JSON.stringify(raw) }
              : raw
        const parsed = kuro.parseKuroPayload(payload)
        expect(parsed.success).toBe(true)
        // Uncataloged resonator must NEVER pollute cartethyia
        expect(parsed.importedBuilds.cartethyia).toBeUndefined()
        // Known resonator with noisy punctuation must match cleanly
        const build = parsed.importedBuilds[known.id]
        expect(build).toBeDefined()
        const nonNullCount = nullMask.filter((x) => !x).length
        expect(parsed.importedEchoes).toHaveLength(nonNullCount)
        for (let slot = 0; slot < 5; slot++) {
          if (nullMask[slot]) expect(build.equippedEchoIds[slot]).toBeNull()
          else expect(build.equippedEchoIds[slot]?.startsWith(`kuro_${known.id}_`)).toBe(true)
        }
        // Uncataloged resonator MUST be preserved in syncedResonators
        expect(parsed.syncedResonators?.some((r) => r.name === unknownName && r.id.startsWith('kuro_unknown_'))).toBe(true)
      }
    )
  })

  it('handles 10901 -> akiBox/baseData fallback, HTML/WAF non-JSON fallback, extreme refreshTimeStamp & idempotent kuro_* replacement (40 trials)', async () => {
    const kuro = makeKuro()
    await forAllAsync(
      'KuroBBS 10901 & HTML/WAF fallback + safe timestamp parsing',
      40,
      4003,
      (rng) => ({
        uid: String(rng.int(100000000, 199999999)),
        energy: rng.int(0, 240),
        level: rng.int(1, 80),
        mode: rng.pick(['10901_fallback', 'waf_html_fallback'] as const),
        rawTs: rng.pick([0, -100, 1800000000, 1800000000000, 9e16, Number.NaN])
      }),
      async ({ uid, energy, level, mode, rawTs }) => {
        let widgetHits = 0
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
          const url = String(input)
          if (url.includes('/user/role/findRoleList')) {
            return new Response(JSON.stringify({ code: 200, data: [{ gameId: 3, roleId: uid, serverId: '76402e5b20be2c39f095a152090afddc', roleName: '测试' }] }), { status: 200 })
          }
          if (url.includes('/gamer/widget/game3/getData')) {
            widgetHits++
            if (mode === '10901_fallback') return new Response(JSON.stringify({ code: 10901, msg: '禁止访问' }), { status: 200 })
            if (widgetHits === 1) return new Response('<html>WAF Block</html>', { status: 200 })
            return new Response(JSON.stringify({ code: 200, data: JSON.stringify({ roleId: uid, level, energyData: { cur: energy, total: 240, refreshTimeStamp: rawTs } }) }), { status: 200 })
          }
          if (url.includes('/aki/roleBox/requestToken')) {
            return new Response(JSON.stringify({ code: 200, data: { accessToken: 'bat-ok' } }), { status: 200 })
          }
          if (url.includes('/aki/roleBox/akiBox/baseData')) {
            return new Response(JSON.stringify({ code: 200, data: JSON.stringify({ roleId: uid, name: '测试', level, energy, maxEnergy: 240, energyRefreshTimeStamp: rawTs }) }), { status: 200 })
          }
          return new Response('{}', { status: 404 })
        })
        try {
          const res = await kuro.fetchWidgetSummary(undefined)
          expect(res.success).toBe(true)
          expect(res.uid).toBe(uid)
          expect(res.widget?.waveplatesCurrent).toBe(energy)
          expect(res.widget?.unionLevel).toBe(level)
          expect(Number.isNaN(Date.parse(res.widget?.waveplatesRefreshAt ?? ''))).toBe(false)
        } finally {
          fetchSpy.mockRestore()
        }
      }
    )

    // Idempotent kuro_* echo replacement invariant (mirrors persistKuroSync in src/main/index.ts)
    forAll(
      'idempotent kuro_* echo replacement preserves manual echoes',
      150,
      4004,
      (rng) => ({
        manualCount: rng.int(0, 6),
        kuroCount: rng.int(1, 5)
      }),
      ({ manualCount, kuroCount }) => {
        const rng = new SeededRng(manualCount * 31 + kuroCount)
        const manual = Array.from({ length: manualCount }, (_, i) => ({ ...genEchoItem(rng, `manual_${i}`), equippedBy: 'jinhsi' }))
        const applySync = (inv: EchoItem[], incoming: EchoItem[], syncedIds: Set<string>) => [
          ...incoming,
          ...inv.filter((e) => !(e.id.startsWith('kuro_') && e.equippedBy && syncedIds.has(e.equippedBy)))
        ]
        const synced = new Set(['jinhsi'])
        const batch1 = Array.from({ length: kuroCount }, (_, i) => ({ ...genEchoItem(rng, `kuro_jinhsi_1_${i}`), equippedBy: 'jinhsi' }))
        const batch2 = Array.from({ length: kuroCount }, (_, i) => ({ ...genEchoItem(rng, `kuro_jinhsi_2_${i}`), equippedBy: 'jinhsi' }))
        const after1 = applySync(manual, batch1, synced)
        const after2 = applySync(after1, batch2, synced)
        expect(after1).toHaveLength(manualCount + kuroCount)
        expect(after2).toHaveLength(manualCount + kuroCount)
        expect(after2.filter((e) => e.id.startsWith('manual_'))).toHaveLength(manualCount)
      }
    )

    // Token validation invariant (mirrors isValidCapturedToken in src/main/index.ts)
    const isValidCapturedToken = (val: unknown): val is string => {
      if (typeof val !== 'string') return false
      const clean = val.trim()
      if (clean.length < 16) return false
      const lower = clean.toLowerCase()
      return lower !== 'null' && lower !== 'undefined' && !lower.startsWith('bearer null') && !lower.startsWith('bearer undefined')
    }
    forAll(
      'captured token validation rejects sentinel & short tokens',
      200,
      4005,
      (rng) =>
        rng.pick([
          null, undefined, 12345, '', '   ', 'null', 'undefined', 'NULL',
          'Bearer null 0000000000', 'bearer undefined token',
          rng.string('abc123', 0, 15),
          `   ${rng.string('abc', 1, 10)}   `,
          rng.string('abcdefghijklmnopqrstuvwxyz0123456789._-', 16, 48)
        ]),
      (raw) => {
        const ok = isValidCapturedToken(raw)
        if (typeof raw !== 'string') { expect(ok).toBe(false); return }
        const t = raw.trim(), l = t.toLowerCase()
        if (t.length < 16 || l === 'null' || l === 'undefined' || l.startsWith('bearer null') || l.startsWith('bearer undefined')) {
          expect(ok).toBe(false)
        } else {
          expect(ok).toBe(true)
        }
      }
    )
  })
})

// ============================================================================
// 5. dpPlanner: Differential Exactness, Axioms, Monotonicity & Boundaries
// ============================================================================
describe('Property Suite 5: DP Planner Mathematical Axioms & Reference Proof', () => {
  it('matches brute-force reference convolution exactly and satisfies probability axioms (250 trials)', () => {
    forAll(
      'DP Planner exact equivalence + axioms',
      250,
      5001,
      (rng) => ({
        c: rng.int(0, 7),
        w: rng.int(0, 5),
        g: rng.bool(),
        pc: rng.int(0, 79),
        pw: rng.int(0, 79),
        budget: rng.int(0, 1500)
      }),
      ({ c, w, g, pc, pw, budget }) => {
        const input: PlannerInput = {
          astrite: 0, radiantTide: budget, forgingTide: 0, afterglowCoral: 0, useCoralForPulls: false,
          daysUntilEnd: 0, hasLuniteSub: false, hasPodcast: false, towerPeriods: 0, eventAstrite: 0,
          currentCharPity: pc, isCharGuaranteed: g, currentWeaponPity: pw, targetCharCopies: c, targetWeaponCopies: w
        }
        const fast = computeExactDPPlanner(input)
        const ref = refComputeProb(c, w, g, pc, pw, budget)

        expect(Number.isFinite(fast.targetSuccessProbability)).toBe(true)
        expect(fast.targetSuccessProbability).toBeGreaterThanOrEqual(0)
        expect(fast.targetSuccessProbability).toBeLessThanOrEqual(1)
        expect(Math.abs(fast.targetSuccessProbability - ref.p)).toBeLessThanOrEqual(1e-4)
        expect(Math.abs(fast.expectedPulls - ref.exp)).toBeLessThanOrEqual(0.11)
        expect(fast.p50Pulls).toBe(ref.p50)
        expect(fast.p80Pulls).toBe(ref.p80)
        expect(fast.p95Pulls).toBe(ref.p95)
        expect(fast.p50Pulls).toBeLessThanOrEqual(fast.p80Pulls)
        expect(fast.p80Pulls).toBeLessThanOrEqual(fast.p95Pulls)

        for (let i = 1; i < fast.cdfCurve.length; i++) {
          expect(fast.cdfCurve[i].pulls).toBeGreaterThan(fast.cdfCurve[i - 1].pulls)
          expect(fast.cdfCurve[i].probability).toBeGreaterThanOrEqual(fast.cdfCurve[i - 1].probability - 1e-12)
        }
      }
    )
  })

  it('satisfies monotonicity in budget (incl. fractional tides), pity (IFR), guarantee, target copies & NaN/Infinity safety (250 trials)', () => {
    forAll(
      'DP Planner monotonicity & edge safety',
      250,
      5002,
      (rng) => ({
        base: genPlannerBase(rng),
        extraBudget: rng.float(0, 60),
        pityDelta: rng.int(0, 30)
      }),
      ({ base, extraBudget, pityDelta }) => {
        const r1 = computeExactDPPlanner(base)
        // 1. Budget monotonicity (including fractional radiantTide — Counterexample #2 regression)
        const rMoreBudget = computeExactDPPlanner({ ...base, radiantTide: base.radiantTide + extraBudget })
        expect(rMoreBudget.targetSuccessProbability).toBeGreaterThanOrEqual(r1.targetSuccessProbability)

        // 2. Pity monotonicity (IFR stochastic dominance)
        const rMorePity = computeExactDPPlanner({
          ...base,
          currentCharPity: Math.min(79, base.currentCharPity + pityDelta),
          currentWeaponPity: Math.min(79, base.currentWeaponPity + pityDelta)
        })
        expect(rMorePity.targetSuccessProbability).toBeGreaterThanOrEqual(r1.targetSuccessProbability)
        expect(rMorePity.expectedPulls).toBeLessThanOrEqual(r1.expectedPulls + 0.1)

        // 3. Guarantee monotonicity
        const rNotGuar = computeExactDPPlanner({ ...base, isCharGuaranteed: false })
        const rGuar = computeExactDPPlanner({ ...base, isCharGuaranteed: true })
        expect(rGuar.targetSuccessProbability).toBeGreaterThanOrEqual(rNotGuar.targetSuccessProbability)

        // 4. Target copy anti-monotonicity
        if (base.targetCharCopies < 7) {
          const rMoreCopies = computeExactDPPlanner({ ...base, targetCharCopies: base.targetCharCopies + 1 })
          expect(rMoreCopies.targetSuccessProbability).toBeLessThanOrEqual(r1.targetSuccessProbability)
        }
      }
    )

    // Exact boundary checks + NaN/Infinity/negative resilience (Counterexamples #1, #2, #3)
    const zeroBase: PlannerInput = {
      astrite: 0, radiantTide: 0, forgingTide: 0, afterglowCoral: 0, useCoralForPulls: false,
      daysUntilEnd: 0, hasLuniteSub: false, hasPodcast: false, towerPeriods: 0, eventAstrite: 0,
      currentCharPity: 79, isCharGuaranteed: true, currentWeaponPity: 0, targetCharCopies: 1, targetWeaponCopies: 0
    }
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 1 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 0 }).targetSuccessProbability).toBe(0)
    expect(computeExactDPPlanner({ ...zeroBase, targetCharCopies: 0, targetWeaponCopies: 0 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, currentCharPity: 99, radiantTide: 1 }).targetSuccessProbability).toBe(1)
    expect(computeExactDPPlanner({ ...zeroBase, radiantTide: 159.5, currentCharPity: 0, isCharGuaranteed: false }).targetSuccessProbability).toBeGreaterThan(0.999)

    // Adversarial NaN / Infinity / negative inputs must NEVER throw, hang, or return NaN
    const wild = computeExactDPPlanner({
      astrite: Number.NaN, radiantTide: Number.POSITIVE_INFINITY, forgingTide: -50, afterglowCoral: Number.NaN,
      useCoralForPulls: true, daysUntilEnd: Number.NEGATIVE_INFINITY, hasLuniteSub: true, hasPodcast: false,
      towerPeriods: Number.NaN, eventAstrite: Number.POSITIVE_INFINITY, currentCharPity: Number.NaN,
      isCharGuaranteed: false, currentWeaponPity: -10, targetCharCopies: 1, targetWeaponCopies: 0
    })
    expect(Number.isFinite(wild.targetSuccessProbability)).toBe(true)
    expect(Number.isFinite(wild.totalBudgetPulls)).toBe(true)

    // getTheoreticalFiveStarPmf edge sanitization (Counterexample #1)
    for (const badPity of [-20, -1, 10.5, 79.9, 80, 120, Number.NaN, Number.POSITIVE_INFINITY]) {
      const pmf = getTheoreticalFiveStarPmf(badPity)
      const sum = pmf.reduce((a, b) => a + b, 0)
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9)
      expect(pmf.length).toBeGreaterThanOrEqual(2)
      expect(pmf.length).toBeLessThanOrEqual(81)
    }
    expect(getWuWaFiveStarRateAtPull(Number.NaN)).toBe(0)
  })
})

// ============================================================================
// 6. gachaAnalytics: Conservation, Stability, Global 50/50 & Version Windows
// ============================================================================
describe('Property Suite 6: Gacha Analytics Conservation & Stability', () => {
  it('enforces exact record/pity/distribution conservation, Global 50/50 & zero NaN (200 trials)', () => {
    forAll(
      'analyzeGachaRecords conservation & invariants',
      200,
      6001,
      (rng) => {
        const len = rng.int(0, 160)
        // Occasionally inject >80-pull gap before a 5★ to test Counterexample #4 conservation
        const records = Array.from({ length: len }, (_, i) => genGachaRecord(rng, i))
        if (rng.bool(0.15) && len >= 90) {
          for (let i = 0; i < 85; i++) {
            records[i] = { ...records[i], cardPoolType: '1', qualityLevel: 3, time: `2025-01-01 00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` }
          }
          records[85] = { ...records[85], cardPoolType: '1', qualityLevel: 5, name: 'Verina', resourceType: '角色', time: '2025-01-01 00:02:00' }
        }
        return records
      },
      (records) => {
        const summary = analyzeGachaRecords(records)
        expect(summary.totalPulls).toBe(records.length)

        let sumBannerPulls = 0
        let sumBannerFives = 0
        for (const b of BANNERS) {
          const ba = summary.banners[b]
          sumBannerPulls += ba.totalPulls
          sumBannerFives += ba.fiveStarCount
          expect(ba.fiveStarCount).toBe(ba.fiveStars.length)
          // Exact per-banner pity conservation theorem
          const pitySum = ba.fiveStars.reduce((s, f) => s + f.pity, 0)
          expect(pitySum + ba.currentPity).toBe(ba.totalPulls)
          // 50/50 null-safety & bounds
          if (ba.win5050Count + ba.lose5050Count === 0) expect(ba.win5050Rate).toBeNull()
          else {
            expect(ba.win5050Rate!).toBeGreaterThanOrEqual(0)
            expect(ba.win5050Rate!).toBeLessThanOrEqual(1)
          }
          expect(Number.isFinite(ba.avgFiveStarPity)).toBe(true)
        }
        expect(sumBannerPulls).toBe(records.length)
        expect(sumBannerFives).toBe(summary.fiveStarTotal)
        expect(summary.fiveStarCharCount + summary.fiveStarWeaponCount).toBe(summary.fiveStarTotal)
        expect(Number.isFinite(summary.avgFiveStarPity)).toBe(true)

        // Distribution curve mass conservation (even with pity > 80)
        const distSum = summary.distributionCurve.reduce((s, d) => s + d.actualCount, 0)
        expect(distSum).toBe(summary.fiveStarTotal)
        const rateSum = summary.distributionCurve.reduce((s, d) => s + d.actualRate, 0)
        if (summary.fiveStarTotal > 0) expect(Math.abs(rateSum - 1)).toBeLessThan(1e-9)
        else expect(rateSum).toBe(0)
      }
    )

    // Global standard 5★ characters (EN/TC/JP) must trigger 50/50 loss & guarantee (Counterexample #5)
    for (const stdName of STANDARD_FIVE_STAR_CHARS) {
      const res = analyzeGachaRecords([
        { id: '1', cardPoolType: '1', resourceId: 1, qualityLevel: 5, resourceType: '角色', name: stdName, count: 1, time: '2025-05-01 12:00:00' }
      ])
      expect(res.banners['1'].lose5050Count).toBe(1)
      expect(res.banners['1'].win5050Count).toBe(0)
      expect(res.nextLimitedCharGuaranteed).toBe(true)
    }
  })

  it('preserves exact input order on timestamp ties and matches brute-force version/archive summaries (200 trials)', () => {
    forAll(
      'sort stability & version/archive exactness',
      200,
      6002,
      (rng) => {
        const tsPool = ['2024-06-27 23:59:59', '2024-06-28 00:00:00', '2025-01-01 12:00:00', '2025-06-12 00:00:00']
        const n = rng.int(1, 50)
        return Array.from({ length: n }, (_, i) => genGachaRecord(rng, i, rng.bool(0.6) ? rng.pick(tsPool) : undefined))
      },
      (records) => {
        const sorted = sortRecordsChronologically(records)
        expect(sorted).toHaveLength(records.length)
        const inputPos = new Map(records.map((r, i) => [r, i]))
        for (let i = 1; i < sorted.length; i++) {
          const prev = sorted[i - 1], cur = sorted[i]
          expect(prev.time <= cur.time).toBe(true)
          if (prev.time === cur.time) {
            expect(inputPos.get(prev)!).toBeLessThan(inputPos.get(cur)!)
          }
        }

        // Version summaries match naive date-window filter
        const versions = buildVersionSummaries(records, DEFAULT_VERSION_WINDOWS)
        for (const vs of versions) {
          const win = DEFAULT_VERSION_WINDOWS.find((w) => w.version === vs.version)!
          const expectedCount = records.filter((r) => { const d = r.time.slice(0, 10); return d >= win.start && d <= win.end }).length
          expect(vs.totalPulls).toBe(expectedCount)
        }

        // Archive collection matches chronological min/max timestamps & exact counts
        const archive = buildArchiveCollection(records)
        let archivedCount = 0
        for (const item of [...archive.characters.values(), ...archive.weapons.values()]) {
          archivedCount += item.count
          expect(item.firstObtainedAt! <= item.lastObtainedAt!).toBe(true)
        }
        expect(archivedCount).toBe(records.filter((r) => r.qualityLevel >= 4).length)
      }
    )
  })
})

// ============================================================================
// 7. echoScoring: Monotonicity, Non-Negativity, Try-On Exactness & Top-K Parity
// ============================================================================
describe('Property Suite 7: Echo Scoring Monotonicity, Bounds & Top-K Parity', () => {
  it('enforces roll/weight monotonicity, non-negativity, maxTheoretical bound & adversarial input safety (250 trials)', () => {
    forAll(
      'echoScoring monotonicity & bounds',
      250,
      7001,
      (rng) => {
        const key = rng.pick(SUBSTAT_KEYS)
        const v1 = rng.float(-20, 40)
        const v2 = v1 + rng.float(0, 30)
        const w1 = rng.float(-1, 2.5)
        const w2 = w1 + rng.float(0, 1.5)
        const echo = genEchoItem(rng, `e_${rng.int(1, 9999)}`)
        const weights = makeWeights({ [key]: w1 })
        return { key, v1, v2, w1, w2, echo, weights }
      },
      ({ key, v1, v2, w1, w2, echo, weights }) => {
        const e1 = evaluateSubstat({ key, value: v1 }, weights)
        const e2 = evaluateSubstat({ key, value: v2 }, weights)
        expect(Number.isFinite(e1.score)).toBe(true)
        expect(e1.score).toBeGreaterThanOrEqual(0)
        expect(e2.score).toBeGreaterThanOrEqual(e1.score)

        const ew1 = evaluateSubstat({ key, value: Math.max(0, v2) }, makeWeights({ [key]: w1 }))
        const ew2 = evaluateSubstat({ key, value: Math.max(0, v2) }, makeWeights({ [key]: w2 }))
        expect(ew2.score).toBeGreaterThanOrEqual(ew1.score)

        const scored = scoreEchoItem(echo, weights)
        expect(Number.isFinite(scored.score)).toBe(true)
        expect(scored.score).toBeGreaterThanOrEqual(0)
        expect(scored.maxTheoretical).toBeGreaterThanOrEqual(0)
        expect(scored.percent).toBeGreaterThanOrEqual(0)
      }
    )

    // Unknown substat key & NaN weights/values (Counterexamples #7, #8, #10)
    const badWeights = Object.fromEntries(SUBSTAT_KEYS.map((k) => [k, Number.NaN])) as EchoWeightConfig
    const badRes = evaluateSubstat({ key: 'unknown_stat' as SubstatKey, value: Number.NaN }, badWeights)
    expect(badRes.score).toBe(0)
    const negRes = evaluateSubstat({ key: 'crit_rate', value: -10 }, makeWeights({ crit_rate: 1.5 }))
    expect(negRes.score).toBe(0)
    const overWeightScore = scoreEchoItem(genEchoItem(new SeededRng(7), 'w'), makeWeights({ crit_rate: 99, crit_dmg: -5 }))
    expect(overWeightScore.maxTheoretical).toBeLessThanOrEqual(5 * 1.5 * 12.2 + 0.1)
  })

  it('guarantees Try-On delta exactness (even when updating same echo ID) and bit-for-bit Top-K parity (200 trials)', () => {
    forAll(
      'Try-On delta exactness & Top-K parity',
      200,
      7002,
      (rng) => {
        const inv = Array.from({ length: rng.int(6, 35) }, (_, i) => genEchoItem(rng, `inv_${i}`))
        const meta = rng.pick(RESONATOR_CATALOG)
        const build: ResonatorBuild = {
          resonatorId: meta.id, level: 90, resonanceChain: 0, weaponName: meta.signatureWeapon ?? '千古洑流',
          weaponLevel: 90, weaponRank: 1,
          equippedEchoIds: [inv[0].id, inv[1].id, inv[2].id, inv[3].id, inv[4].id]
        }
        const slot = rng.int(0, 4)
        // Half the time reuse the SAME ID with upgraded substats (Counterexample #9 regression!)
        const candidate: EchoItem = rng.bool()
          ? { ...genEchoItem(rng, inv[slot].id) }
          : genEchoItem(rng, 'brand_new_candidate')
        return { inv, build, slot, candidate, limit: rng.pick([-3, 0, 1, 5, 20]) }
      },
      ({ inv, build, slot, candidate, limit }) => {
        const diff = compareEmbryoTryOn(build, inv, slot, candidate)
        const round1 = (x: number) => { const r = Math.round(x * 10) / 10; return r === 0 ? 0 : r }
        expect(diff.deltaScore).toBe(round1(diff.candidateReport.totalScore - diff.currentReport.totalScore))
        expect(diff.deltaCritRate).toBe(round1(diff.candidateReport.totalCritRate - diff.currentReport.totalCritRate))
        expect(diff.deltaCritDmg).toBe(round1(diff.candidateReport.totalCritDmg - diff.currentReport.totalCritDmg))
        expect(diff.deltaEnergyRegen).toBe(round1(diff.candidateReport.totalEnergyRegen - diff.currentReport.totalEnergyRegen))
        expect(diff.deltaGraduationPercent).toBe(round1(diff.candidateReport.graduationPercent - diff.currentReport.graduationPercent))

        // Verify candidateReport matches full evaluateResonatorBuild with candidate substituted
        const replacedInv = inv.map((e) => (e.id === candidate.id ? candidate : e))
        if (!replacedInv.some((e) => e.id === candidate.id)) replacedInv.push(candidate)
        const nextIds = [...build.equippedEchoIds]
        nextIds[slot] = candidate.id
        const fullEval = evaluateResonatorBuild({ ...build, equippedEchoIds: nextIds }, replacedInv)
        expect(diff.candidateReport.totalScore).toBe(fullEval.totalScore)

        // Verify Top-K ordering, non-positive limit safety & exact parity with brute-force
        const top = rankAccountTopEchoes(inv, { limit })
        if (limit <= 0) {
          expect(top).toHaveLength(0)
        } else {
          expect(top.length).toBeLessThanOrEqual(Math.min(limit, inv.length))
          for (let i = 1; i < top.length; i++) {
            expect(top[i - 1].score).toBeGreaterThanOrEqual(top[i].score)
          }
          // Brute-force check top-1 score
          const fiveStars = RESONATOR_CATALOG.filter((r) => r.rarity >= 5)
          let bruteBest = -1
          for (const e of inv) {
            for (const r of fiveStars) {
              const s = scoreEchoItem(e, r.defaultWeights).score
              if (s > bruteBest) bruteBest = s
            }
          }
          expect(top[0].score).toBe(bruteBest)
        }
      }
    )
  })
})

// ============================================================================
// 8. updateConnector: SemVer Strict Weak Ordering & HTTPS/.exe Sanitization
// ============================================================================
describe('Property Suite 8: UpdateConnector SemVer Ordering & Security', () => {
  it('enforces strict weak ordering (irreflexive, asymmetric, transitive) & pre-release ordering (250 trials)', () => {
    const genSemver = (rng: SeededRng): string => {
      const prefix = rng.bool(0.3) ? 'v' : ''
      const core = `${rng.int(0, 3)}.${rng.int(0, 9)}.${rng.int(0, 9)}`
      const pre = rng.bool(0.45) ? `-${rng.pick(['alpha', 'beta', 'rc'])}.${rng.int(1, 5)}` : ''
      const build = rng.bool(0.25) ? `+build-${rng.int(1, 99)}` : ''
      return `${prefix}${core}${pre}${build}`
    }

    forAll(
      'isNewerVersion strict weak ordering',
      250,
      8001,
      (rng) => ({ a: genSemver(rng), b: genSemver(rng), c: genSemver(rng) }),
      ({ a, b, c }) => {
        // Irreflexivity
        expect(isNewerVersion(a, a)).toBe(false)
        // Asymmetry
        const ab = isNewerVersion(a, b)
        const ba = isNewerVersion(b, a)
        expect(ab && ba).toBe(false)
        // Transitivity
        const bc = isNewerVersion(b, c)
        if (ab && bc) expect(isNewerVersion(a, c)).toBe(true)
      }
    )

    // Explicit pre-release & +build metadata properties (Counterexamples #13 & #14)
    expect(isNewerVersion('0.8.6-beta.2', '0.8.6-beta.1')).toBe(true)
    expect(isNewerVersion('0.8.6-rc.1', '0.8.6-beta.9')).toBe(true)
    expect(isNewerVersion('0.8.6', '0.8.6-beta.2')).toBe(true)
    expect(isNewerVersion('1.0.0', '1.0.0+build-1')).toBe(false)
    expect(isNewerVersion('1.0.0+build-1', '1.0.0')).toBe(false)
  })

  it('rejects non-HTTPS download URLs and non-.exe asset filenames safely (150 trials)', async () => {
    const updater = new GitHubUpdateConnector('0.8.6-beta', 'cyc20050130/WuWaTools')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('should never fetch invalid url/ext'))
    try {
      await forAllAsync(
        'downloadAndInstallUpdate HTTPS & .exe enforcement',
        150,
        8002,
        (rng) => {
          const badUrl = rng.bool()
          const url = badUrl
            ? rng.pick(['http://github.com/a.exe', 'file:///C:/evil.exe', 'javascript:alert(1)', 'ftp://host/a.exe', ''])
            : 'https://github.com/cyc20050130/WuWaTools/releases/download/v1.0.0/setup.exe'
          const asset = badUrl
            ? 'WuWaTools.exe'
            : rng.pick(['../../evil.bat', 'setup.msi', 'script.ps1', 'readme.txt', 'archive.zip', 'payload.cmd'])
          return { url, asset }
        },
        async ({ url, asset }) => {
          const res = await updater.downloadAndInstallUpdate(url, asset)
          expect(res.success).toBe(false)
          expect(fetchSpy).not.toHaveBeenCalled()
        }
      )
    } finally {
      fetchSpy.mockRestore()
    }
  })
})

// ============================================================================
// 9. Static Architectural Invariants (CSS @layer, Shader, Electron Security)
// ============================================================================
describe('Property Suite 9: Static Architectural & Security Invariants', () => {
  it('verifies .solis-card and .solis-btn are strictly inside @layer components in themes.css', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/styles/themes.css'), 'utf-8')
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
    // Brace-depth parser to find the exact @layer components { ... } spans
    const layerSpans: [number, number][] = []
    const re = /@layer\s+components\s*\{/g
    let m: RegExpExecArray | null
    while ((m = re.exec(stripped)) !== null) {
      let depth = 1
      let pos = m.index + m[0].length
      while (pos < stripped.length && depth > 0) {
        if (stripped[pos] === '{') depth++
        else if (stripped[pos] === '}') depth--
        pos++
      }
      layerSpans.push([m.index, pos])
    }
    expect(layerSpans.length).toBeGreaterThan(0)

    const insideLayer = (idx: number) => layerSpans.some(([s, e]) => idx >= s && idx < e)
    for (const sel of ['.solis-card', '.solis-btn']) {
      // Check standalone selector declarations (ignoring [data-motion="reduced"] override if any)
      const selRe = new RegExp(`(^|[\\n\\r}\\s])${sel.replace('.', '\\.')}(\\s*\\{|\\s*:\\w|\\s*,)`, 'g')
      let matchCount = 0
      let sm: RegExpExecArray | null
      while ((sm = selRe.exec(stripped)) !== null) {
        const lineStart = stripped.lastIndexOf('\n', sm.index) + 1
        const lineText = stripped.slice(lineStart, sm.index + sm[0].length)
        if (lineText.includes('[data-motion="reduced"]')) continue
        matchCount++
        expect(insideLayer(sm.index)).toBe(true)
      }
      expect(matchCount).toBeGreaterThan(0)
    }
  })

  it('verifies ResonanceShaderCanvas has zero concentric cursor rings, caps DPR, and pauses when hidden', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/renderer/src/components/effects/ResonanceShaderCanvas.tsx'),
      'utf-8'
    )
    // No sin(md * ...) concentric ripple rings around cursor
    expect(src).not.toMatch(/sin\s*\(\s*md\s*\*/)
    expect(src).not.toMatch(/concentric|cursorRing|rippleRing/i)
    // DPR capped <= 1.5 and visibility pause active
    expect(src).toMatch(/Math\.min\([^)]*1\.5\)/)
    expect(src).toContain('document.hidden')
  })

  it('verifies every setWindowOpenHandler in src/main/index.ts strictly validates https?://', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf-8')
    const blocks: string[] = []
    let pos = 0
    while (true) {
      const idx = src.indexOf('setWindowOpenHandler(', pos)
      if (idx < 0) break
      let depth = 0, i = idx + 'setWindowOpenHandler'.length
      for (; i < src.length; i++) {
        if (src[i] === '(') depth++
        else if (src[i] === ')') { depth--; if (depth === 0) break }
      }
      blocks.push(src.slice(idx, i + 1))
      pos = i + 1
    }
    expect(blocks.length).toBeGreaterThanOrEqual(2)
    for (const block of blocks) {
      expect(block).toMatch(/\^https\?:\\\/\\\//)
      expect(block).toContain("action: 'deny'")
    }
  })
})
