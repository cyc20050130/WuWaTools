import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { LocalGameConnector } from '../src/main/connectors/localGameConnector'
import { AtomicProfileStore } from '../src/main/storage/profileStore'
import { createDemoProfiles } from '../src/shared/data/demoProfiles'
import {
  RESONATOR_CATALOG,
  SONATA_SETS,
  SUBSTAT_META,
  getResonatorById,
  getResonatorByName,
  getWeaponByName
} from '../src/shared/data/wuwaCatalog'
import { computeExactDPPlanner } from '../src/shared/engines/dpPlanner'
import {
  compareEmbryoTryOn,
  evaluateResonatorBuild,
  rankAccountTopEchoes,
  scoreEchoItem
} from '../src/shared/engines/echoScoring'
import {
  analyzeGachaRecords,
  buildArchiveCollection,
  buildVersionSummaries,
  sortRecordsChronologically
} from '../src/shared/engines/gachaAnalytics'
import type {
  BannerType,
  EchoCost,
  EchoItem,
  GachaRecord,
  MainStatKey,
  PlannerInput,
  ResonatorBuild,
  SubstatKey
} from '../src/shared/types/domain'

const tempDirs: string[] = []
afterAll(() => {
  for (const d of tempDirs) {
    if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true })
  }
})

function makePrng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function measureMedianMs(fn: (round: number) => void, rounds = 9, warmup = 2): number {
  for (let i = 0; i < warmup; i++) fn(-warmup + i)
  const times: number[] = []
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now()
    fn(i)
    times.push(performance.now() - t0)
  }
  times.sort((a, b) => a - b)
  return times[Math.floor(times.length / 2)]
}

function buildSyntheticRecords(count: number, seed = 20261210): GachaRecord[] {
  const rand = makePrng(seed)
  const fiveChars = ['卡提希娅', '椿', '珂莱塔', '今汐', '守岸人', '长离', '赞妮', '维里奈', '安可', '鉴心']
  const fiveWeaps = ['不屈命定之冠', '裁春', '死与舞', '时和岁稔', '星序协响', '千古洑流']
  const fourItems = ['散华', '莫特斐', '丹瑾', '白芷', '奇幻变奏', '行进序曲']
  const threeItems = ['源能迅刀·测肆', '远行者长刃·洞察', '戍关佩枪·平澜']
  const baseEpoch = Date.UTC(2024, 4, 23, 8, 0, 0)
  const out: GachaRecord[] = []
  const pityByBanner: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0 }

  for (let i = 0; i < count; i++) {
    const rBanner = rand()
    const cardPoolType: BannerType = rBanner < 0.55 ? '1' : rBanner < 0.8 ? '2' : rBanner < 0.9 ? '3' : '4'
    const pity = ++pityByBanner[cardPoolType]
    let qualityLevel: 3 | 4 | 5 = 3
    if (pity >= 80 || (pity >= 66 && rand() < 0.25) || rand() < 0.008) {
      qualityLevel = 5
      pityByBanner[cardPoolType] = 0
    } else if (pity % 10 === 0 || rand() < 0.09) {
      qualityLevel = 4
    }
    const isChar = qualityLevel === 5 ? cardPoolType === '1' || cardPoolType === '3' : qualityLevel === 4 ? rand() < 0.6 : false
    const name =
      qualityLevel === 5
        ? isChar ? fiveChars[Math.floor(rand() * fiveChars.length)] : fiveWeaps[Math.floor(rand() * fiveWeaps.length)]
        : qualityLevel === 4 ? fourItems[Math.floor(rand() * fourItems.length)] : threeItems[Math.floor(rand() * threeItems.length)]
    const d = new Date(baseEpoch + i * 2400 * 1000)
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
    const time = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
    out.push({ id: `bench_${i}`, cardPoolType, resourceId: 1000 + (i % 500), qualityLevel, resourceType: isChar ? '角色' : '武器', name, count: 1, time })
  }

  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp
  }
  return out
}

function buildSyntheticEchoes(count: number, seed = 998244353): EchoItem[] {
  const rand = makePrng(seed)
  const subKeys = Object.keys(SUBSTAT_META) as SubstatKey[]
  const costs: EchoCost[] = [4, 3, 3, 1, 1]
  const mainKeys: MainStatKey[] = ['crit_rate', 'crit_dmg', 'aero_dmg', 'atk_pct', 'hp_pct', 'energy_regen']
  const out: EchoItem[] = []
  for (let i = 0; i < count; i++) {
    const cost = costs[i % costs.length]
    const used = new Set<number>()
    const substats = []
    while (substats.length < 5) {
      const idx = Math.floor(rand() * subKeys.length)
      if (used.has(idx)) continue
      used.add(idx)
      const key = subKeys[idx]
      const tiers = SUBSTAT_META[key].tiers
      substats.push({ key, value: tiers[Math.floor(rand() * tiers.length)] })
    }
    out.push({
      id: `echo_bench_${i}`, name: `声骸样本 #${i}`, cost, level: 25,
      sonataSet: SONATA_SETS[i % SONATA_SETS.length], mainStatKey: mainKeys[i % mainKeys.length],
      mainStatValue: cost === 4 ? 22 : cost === 3 ? 30 : 18, substats
    })
  }
  return out
}

const RECORDS_20K_SHUFFLED = buildSyntheticRecords(20_000)
const RECORDS_20K_CHRONO = sortRecordsChronologically(RECORDS_20K_SHUFFLED)
const ECHOES_5K = buildSyntheticEchoes(5_000)

describe('Performance Benchmarks (Heavy Production Workloads)', () => {
  it('benchmarks DP Planner: 50x cold 0%-cache-hit 6+1, 50x varied 6+1 & 200x interactive slider sweeps', () => {
    const base: PlannerInput = {
      astrite: 64000, radiantTide: 80, forgingTide: 20, afterglowCoral: 0, useCoralForPulls: false,
      daysUntilEnd: 0, hasLuniteSub: false, hasPodcast: false, towerPeriods: 0, eventAstrite: 0,
      currentCharPity: 0, isCharGuaranteed: false, currentWeaponPity: 0, targetCharCopies: 6, targetWeaponCopies: 1
    }

    let sink = 0
    // Strictly 0%-cache-hit cold algorithmic benchmark (cycles unique (g, pc, pw) pairs across every round)
    let coldCursor = 0
    const coldMs = measureMedianMs(() => {
      for (let i = 0; i < 50; i++) {
        const s = coldCursor++
        const res = computeExactDPPlanner({
          ...base,
          currentCharPity: 1 + (s % 79),
          currentWeaponPity: 1 + (Math.floor(s / 79) % 79),
          isCharGuaranteed: (Math.floor(s / (79 * 79)) % 2) === 0
        })
        sink += res.targetSuccessProbability
      }
    }, 7, 1)

    const variedMs = measureMedianMs(() => {
      for (let i = 0; i < 50; i++) {
        const res = computeExactDPPlanner({
          ...base,
          currentCharPity: (i * 7) % 80,
          isCharGuaranteed: i % 2 === 0,
          currentWeaponPity: (i * 11) % 80
        })
        sink += res.targetSuccessProbability
      }
    }, 7, 1)

    const sliderMs = measureMedianMs(() => {
      for (let i = 0; i < 200; i++) {
        const res = computeExactDPPlanner({
          ...base,
          astrite: 16000 + i * 320,
          currentCharPity: 35,
          isCharGuaranteed: false,
          currentWeaponPity: 18
        })
        sink += res.targetSuccessProbability
      }
    }, 7, 1)

    console.log(
      `[BENCH] DP Planner: cold50x=${coldMs.toFixed(3)}ms | varied50x=${variedMs.toFixed(3)}ms | slider200x=${sliderMs.toFixed(3)}ms | sink=${sink.toFixed(2)}`
    )
    expect(coldMs).toBeLessThan(15)
    expect(sliderMs).toBeLessThan(5)
  })

  it('benchmarks Gacha Analytics: 20,000 pull records (shuffled & chronological)', () => {
    let sink = 0
    const analyzeShufMs = measureMedianMs(() => { sink += analyzeGachaRecords(RECORDS_20K_SHUFFLED).fiveStarTotal }, 7, 1)
    const analyzeChronoMs = measureMedianMs(() => { sink += analyzeGachaRecords(RECORDS_20K_CHRONO).fiveStarTotal }, 7, 1)
    const versionsShufMs = measureMedianMs(() => { sink += buildVersionSummaries(RECORDS_20K_SHUFFLED).length }, 7, 1)
    const versionsChronoMs = measureMedianMs(() => { sink += buildVersionSummaries(RECORDS_20K_CHRONO).length }, 7, 1)
    const archiveMs = measureMedianMs(() => {
      const a = buildArchiveCollection(RECORDS_20K_SHUFFLED)
      sink += a.characters.size + a.weapons.size
    }, 7, 1)

    console.log(
      `[BENCH] Gacha Analytics (20k): analyzeShuf=${analyzeShufMs.toFixed(3)}ms | analyzeChrono=${analyzeChronoMs.toFixed(3)}ms | versionsShuf=${versionsShufMs.toFixed(3)}ms | versionsChrono=${versionsChronoMs.toFixed(3)}ms | archive=${archiveMs.toFixed(3)}ms | sink=${sink}`
    )
    expect(analyzeShufMs).toBeLessThan(10)
    expect(analyzeChronoMs).toBeLessThan(5)
    expect(versionsChronoMs).toBeLessThan(5)
    expect(archiveMs).toBeLessThan(5)
  })

  it('benchmarks Echo Scoring: 5,000 echoes + Top 20 auto-match + 200x Embryo Try-On + Build Eval', () => {
    const cartWeights = RESONATOR_CATALOG[0].defaultWeights
    const build: ResonatorBuild = {
      resonatorId: 'cartethyia', level: 90, resonanceChain: 2, weaponName: '不屈命定之冠', weaponLevel: 90, weaponRank: 1,
      equippedEchoIds: [ECHOES_5K[0].id, ECHOES_5K[1].id, ECHOES_5K[2].id, ECHOES_5K[3].id, ECHOES_5K[4].id]
    }
    let sink = 0
    const score5kMs = measureMedianMs(() => {
      for (let i = 0; i < ECHOES_5K.length; i++) sink += scoreEchoItem(ECHOES_5K[i], cartWeights).score
    }, 7, 1)
    const top20Ms = measureMedianMs(() => {
      const top = rankAccountTopEchoes(ECHOES_5K, { limit: 20 })
      sink += top[0]?.score ?? 0
    }, 7, 1)
    const tryOnMs = measureMedianMs(() => {
      for (let i = 0; i < 200; i++) sink += compareEmbryoTryOn(build, ECHOES_5K, i % 5, ECHOES_5K[100 + i]).deltaScore
    }, 7, 1)
    const evalBuildMs = measureMedianMs(() => {
      for (let i = 0; i < 200; i++) sink += evaluateResonatorBuild(build, ECHOES_5K).totalScore
    }, 7, 1)

    console.log(
      `[BENCH] Echo Scoring (5k): score5k=${score5kMs.toFixed(3)}ms | top20=${top20Ms.toFixed(3)}ms | tryOn200x=${tryOnMs.toFixed(3)}ms | evalBuild200x=${evalBuildMs.toFixed(3)}ms | sink=${sink.toFixed(1)}`
    )
    expect(top20Ms).toBeLessThan(10)
    expect(tryOnMs).toBeLessThan(10)
  })

  it('benchmarks Catalog Lookups, AtomicProfileStore RAM cache & Client.log 20MB tail scan', () => {
    const ids = ['cartethyia', 'jinhsi', 'baizhi', 'lingyang', 'unknown_id']
    const names = ['卡提希娅', '今汐', '白芷', '凌阳', '未知']
    const weaps = ['不屈命定之冠', '裁春', '华彩乐段', '奇幻变奏', '未知武器']
    let sink = 0
    const lookupMs = measureMedianMs(() => {
      for (let i = 0; i < 50_000; i++) {
        const idx = i % 5
        if (getResonatorById(ids[idx])) sink++
        if (getResonatorByName(names[idx])) sink++
        if (getWeaponByName(weaps[idx])) sink++
      }
    }, 7, 1)

    // AtomicProfileStore: 100x getProfile on 1,280-record profile (RAM cache vs raw disk JSON.parse)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuwa-bench-'))
    tempDirs.push(tmp)
    const store = new AtomicProfileStore(tmp)
    const [cn] = createDemoProfiles()
    const realProfile = { ...cn, uid: '109900001', isDemo: false }
    store.saveProfile(realProfile, { createSnapshot: false })
    const profileFile = path.join(tmp, 'profiles', '109900001', 'profile.json')

    const diskRead100xMs = measureMedianMs(() => {
      for (let i = 0; i < 100; i++) {
        const p = JSON.parse(fs.readFileSync(profileFile, 'utf-8')) as typeof realProfile
        sink += p.records.length
      }
    }, 5, 1)

    const cacheRead100xMs = measureMedianMs(() => {
      for (let i = 0; i < 100; i++) {
        const p = store.getProfile('109900001')
        sink += p?.records.length ?? 0
      }
    }, 7, 1)

    // LocalGameConnector: 20MB Client.log tail-chunk scan vs naive full-file readFileSync
    const logDir = path.join(tmp, 'Client', 'Saved', 'Logs')
    fs.mkdirSync(logDir, { recursive: true })
    const logPath = path.join(logDir, 'Client.log')
    const fillerLine = '[2026-12-10 12:00:00][LogTemp] Normal frame tick diagnostic payload 0123456789abcdef\n'
    const chunk = Buffer.from(fillerLine.repeat(12_000)) // ~1MB
    const fd = fs.openSync(logPath, 'w')
    for (let i = 0; i < 20; i++) fs.writeSync(fd, chunk)
    const validUrl =
      'https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=108429301&lang=zh-Hans&record_id=benchrec99&resources_id=res1'
    fs.writeSync(fd, Buffer.from(`[2026-12-10 15:00:00] open: "${validUrl}"\n`))
    fs.closeSync(fd)

    const fullLogScanMs = measureMedianMs(() => {
      const full = fs.readFileSync(logPath, 'utf-8')
      sink += full.includes('record_id=benchrec99') ? 1 : 0
    }, 5, 1)

    const connector = new LocalGameConnector()
    const tailLogScanMs = measureMedianMs(() => {
      const info = connector.inspectDirectory(tmp, 'cn', 'manual')
      sink += info.detectedGachaUrl ? 1 : 0
    }, 5, 1)

    console.log(
      `[BENCH] Catalog (150k): ${lookupMs.toFixed(3)}ms | ProfileStore 100x: disk=${diskRead100xMs.toFixed(3)}ms vs cache=${cacheRead100xMs.toFixed(3)}ms (${(diskRead100xMs / Math.max(cacheRead100xMs, 0.001)).toFixed(1)}x) | Client.log 20MB: full=${fullLogScanMs.toFixed(3)}ms vs tail=${tailLogScanMs.toFixed(3)}ms (${(fullLogScanMs / Math.max(tailLogScanMs, 0.001)).toFixed(1)}x) | sink=${sink}`
    )
    expect(cacheRead100xMs).toBeLessThan(diskRead100xMs / 20)
    expect(tailLogScanMs).toBeLessThan(fullLogScanMs)
  })
})
