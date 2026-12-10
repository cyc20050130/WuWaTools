import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LocalGameConnector,
  extractLatestGachaUrlFromLog,
  parseGachaRecordUrl
} from '../src/main/connectors/localGameConnector'
import { KuroBbsConnector } from '../src/main/connectors/kuroBbsConnector'
import { UniversalIOConnector } from '../src/main/connectors/universalIOConnector'
import { LocalArtCache, parsePixivInput } from '../src/main/storage/artCache'
import { AtomicProfileStore } from '../src/main/storage/profileStore'
import { createDemoProfiles } from '../src/shared/data/demoProfiles'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('Connectors & AtomicProfileStore', () => {
  it('extracts and parses CN and Global gacha URLs from Client.log', () => {
    const cnUrl =
      'https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=76402e5b20be2c39f095a152090afddc&player_id=108429301&lang=zh-Hans&gacha_id=1&gacha_type=1&svr_area=cn&record_id=abc123&resources_id=res99'
    const globalUrl =
      'https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?svr_id=10cd7254d57e58ae560b15d51e34b4c8&player_id=702918442&lang=en&record_id=xyz789&resources_id=res88'

    const fakeLog = `[2026-12-01] open webview: "${cnUrl}"\n[2026-12-02] open webview: "${globalUrl}"`
    const latest = extractLatestGachaUrlFromLog(fakeLog)
    expect(latest).toBe(globalUrl)

    const parsedCn = parseGachaRecordUrl(cnUrl)
    expect(parsedCn?.region).toBe('cn')
    expect(parsedCn?.playerId).toBe('108429301')

    const parsedGlobal = parseGachaRecordUrl(globalUrl)
    expect(parsedGlobal?.region).toBe('global')
    expect(parsedGlobal?.playerId).toBe('702918442')
  })

  it('round-trips WWGF, UIGF v4, JSON, and CSV formats losslessly', () => {
    const [cn] = createDemoProfiles()
    const subset = { ...cn, records: cn.records.slice(0, 35) }
    const io = new UniversalIOConnector()

    for (const fmt of ['wwgf', 'uigf_v4', 'json', 'csv'] as const) {
      const { content, extension } = io.serializeExport(subset, fmt)
      const parsed = io.parseImportText(content, `test.${extension}`)
      expect(parsed.records).toHaveLength(35)
      expect(parsed.records[0].name).toBe(subset.records[0].name)
    }
  })

  it('maintains at most 12 rolling snapshots and restores cleanly', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuwa-store-test-'))
    tempDirs.push(tmp)

    const store = new AtomicProfileStore(tmp)
    store.seedDemoProfiles()
    const activeUid = store.getActiveUid()
    const initial = store.getProfile(activeUid)!
    const initialCount = initial.records.length

    // 连续创建 15 份快照，应自动淘汰至仅保留最新 12 份
    for (let i = 1; i <= 15; i++) {
      store.createSnapshot(activeUid, `快照 #${i}`)
    }
    const snaps = store.listSnapshots(activeUid)
    expect(snaps).toHaveLength(12)

    // 修改档案并验证回滚
    const targetSnap = snaps[0]
    store.saveProfile({ ...initial, records: [] }, { createSnapshot: false })
    expect(store.getProfile(activeUid)?.records).toHaveLength(0)

    const restored = store.restoreSnapshot(activeUid, targetSnap.id)
    expect(restored?.records).toHaveLength(initialCount)
  })

  it('parses GameUserSettings.ini, KuroBBS widget JSON, and Pixiv inputs cleanly', () => {
    const localGame = new LocalGameConnector()
    const ini = `
[/Script/Engine.GameUserSettings]
ResolutionSizeX=2560
ResolutionSizeY=1440
FullscreenMode=1
FrameRateLimit=120.000000
bUseVSync=False
sg.ShadowQuality=3
`
    const gfx = localGame.parseGameUserSettingsIni(ini)
    expect(gfx.resolutionX).toBe(2560)
    expect(gfx.resolutionY).toBe(1440)
    expect(gfx.frameRateLimit).toBe(120)
    expect(gfx.fullscreenMode).toBe('无边框窗口全屏')
    expect(gfx.vsync).toBe(false)
    expect(gfx.shadowQuality).toBe('高')

    const kuro = new KuroBbsConnector({
      getKuroCredentials: () => ({}),
      saveKuroCredentials: () => undefined,
      markSynced: () => undefined,
      clearKuroCredentials: () => undefined
    } as never)
    const widget = kuro.parseWidgetPayload(
      {
        roleName: '测试漂泊者',
        level: 78,
        energyData: { cur: 185, total: 240 },
        towerData: { cur: 27, total: 30 }
      },
      '108429301'
    )
    expect(widget.unionLevel).toBe(78)
    expect(widget.waveplatesCurrent).toBe(185)
    expect(widget.towerStars).toBe(27)

    expect(parsePixivInput('https://www.pixiv.net/artworks/125432198').pixivId).toBe('125432198')
    expect(parsePixivInput('125432198').pixivId).toBe('125432198')
    expect(parsePixivInput('https://example.com/art.png').directUrl).toBe('https://example.com/art.png')

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuwa-art-test-'))
    tempDirs.push(tmp)
    const sampleImg = path.join(tmp, 'sample.png')
    fs.writeFileSync(sampleImg, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))

    const artCache = new LocalArtCache(tmp)
    const saved = artCache.saveLocalFile({
      resonatorId: 'cartethyia',
      slot: 'splash',
      sourceFilePath: sampleImg
    })
    expect(saved.splashDataUrl?.startsWith('data:image/png;base64,')).toBe(true)
    expect(artCache.getAllArt().cartethyia?.splashDataUrl).toBe(saved.splashDataUrl)

    const afterClear = artCache.clearArt('cartethyia', 'splash')
    expect(afterClear.cartethyia).toBeUndefined()

    // 回归验证 1：默认干净启动不含演示数据，空 UID 不得误删 profiles 目录，旧演示数据重启自动清理
    const storeTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuwa-audit-test-'))
    tempDirs.push(storeTmp)
    const auditStore = new AtomicProfileStore(storeTmp)
    expect(auditStore.listProfiles()).toHaveLength(0)
    expect(auditStore.getActiveUid()).toBe('')
    expect(auditStore.deleteProfile('')).toBe(false)
    // 写入旧版演示档案后模拟重启，应自动清除
    auditStore.seedDemoProfiles()
    expect(auditStore.listProfiles().length).toBeGreaterThan(0)
    const reloadedStore = new AtomicProfileStore(storeTmp)
    expect(reloadedStore.listProfiles()).toHaveLength(0)

    // 回归验证 2：库街区同步遇到图鉴外角色不得污染卡提希娅
    const kuroParsed = kuro.parseKuroPayload({
      roleList: [
        { roleName: '未知新角色XYZ', level: 90, echoes: [] },
        { roleName: '长离', level: 90, echoes: [] }
      ]
    })
    expect(kuroParsed.importedBuilds.cartethyia).toBeUndefined()
    expect(kuroParsed.importedBuilds.changli).toBeDefined()
  })
})
