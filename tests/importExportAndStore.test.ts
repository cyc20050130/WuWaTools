import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

    // 回归验证 2：库街区同步遇到图鉴外角色不得污染卡提希娅，但保留在 syncedResonators 中
    const kuroParsed = kuro.parseKuroPayload({
      roleList: [
        { roleName: '未知新角色XYZ', level: 90, echoes: [] },
        { roleName: '长 离', level: 90, echoes: [] }
      ]
    })
    expect(kuroParsed.importedBuilds.cartethyia).toBeUndefined()
    expect(kuroParsed.importedBuilds.changli).toBeDefined()
    expect(kuroParsed.syncedResonators?.some((r) => r.name === '未知新角色XYZ')).toBe(true)
  })

  it('handles real KuroBBS stringified widget/roleDetail payloads, null echo slots, and auto-UID persistence', async () => {
    const kuro = new KuroBbsConnector({
      getKuroCredentials: () => ({ kuroBbsToken: 'mock-valid-token-1234567890' }),
      saveKuroCredentials: () => undefined,
      markSynced: () => undefined,
      clearKuroCredentials: () => undefined
    } as never)

    // 1. Stringified widget payload + 0 waveplates + 10-digit vs 13-digit refreshTimeStamp
    const widgetSec = kuro.parseWidgetPayload(
      JSON.stringify({
        roleId: '101234567',
        roleName: '鸣潮测试漂泊者',
        serverName: '鸣潮官服',
        level: 80,
        dataBankLevel: 24,
        energyData: { cur: 0, total: 240, refreshTimeStamp: 1800000000 },
        storeEnergyData: { cur: 120, total: 480 },
        livenessData: { cur: 80, total: 100 },
        towerData: { cur: 30, total: 30 }
      }),
      ''
    )
    expect(widgetSec.uid).toBe('101234567')
    expect(widgetSec.waveplatesCurrent).toBe(0)
    expect(widgetSec.waveplatesRefreshAt).toBe(new Date(1800000000 * 1000).toISOString())

    const widgetMs = kuro.parseWidgetPayload(
      {
        data: JSON.stringify({
          roleId: '101234567',
          energyData: { cur: 200, total: 240, refreshTimeStamp: 1800000000000 }
        })
      },
      ''
    )
    expect(widgetMs.waveplatesRefreshAt).toBe(new Date(1800000000000).toISOString())

    // 2. Real getRoleDetail payload with null slots in equipPhantomList & string/number subProps
    const detailParsed = kuro.parseKuroPayload({
      roleList: [
        {
          role: { roleName: '今汐', level: 90, chainUnlockNum: 2 },
          weaponData: { weapon: { weaponName: '时和岁稔' }, level: 90, resonLevel: 1 },
          phantomData: {
            equipPhantomList: [
              {
                phantomProp: { name: '角', cost: 4 },
                level: 25,
                fetterDetail: { name: '浮星祛暗' },
                mainProps: [{ attributeName: '暴击', attributeValue: '22%' }],
                subProps: [
                  { attributeName: '暴击', attributeValue: '8.7%' },
                  { attributeName: '暴击伤害', attributeValue: '17.4%' },
                  { attributeName: '攻击', attributeValue: '9.4%' },
                  { attributeName: '攻击', attributeValue: '50' }
                ]
              },
              null,
              null,
              null,
              null
            ]
          }
        }
      ]
    })
    expect(detailParsed.success).toBe(true)
    expect(detailParsed.importedEchoes).toHaveLength(1)
    expect(detailParsed.importedEchoes[0].substats).toEqual([
      { key: 'crit_rate', value: 8.7 },
      { key: 'crit_dmg', value: 17.4 },
      { key: 'atk_pct', value: 9.4 },
      { key: 'atk_flat', value: 50 }
    ])
    expect(detailParsed.importedBuilds.jinhsi?.resonanceChain).toBe(2)
    expect(detailParsed.syncedResonators?.[0]?.id).toBe('jinhsi')

    // 3. Auto-discover UID via /user/role/findRoleList + fetchWidgetSummary with mocked fetch
    // Also verify non-JSON HTML 200 response on h5 falls back cleanly to android without crashing
    let widgetAttempt = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/user/role/findRoleList')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: [{ gameId: 3, roleId: '109988776', serverId: '76402e5b20be2c39f095a152090afddc', roleName: '星声漂泊者' }]
          }),
          { status: 200 }
        )
      }
      if (url.includes('/gamer/widget/game3/getData')) {
        widgetAttempt += 1
        if (widgetAttempt === 1) {
          return new Response('<html><body>WAF Challenge</body></html>', { status: 200 })
        }
        return new Response(
          JSON.stringify({
            code: 200,
            data: JSON.stringify({
              roleId: '109988776',
              roleName: '星声漂泊者',
              level: 75,
              energyData: { cur: 160, total: 240 }
            })
          }),
          { status: 200 }
        )
      }
      return new Response(JSON.stringify({ code: 404 }), { status: 404 })
    })

    try {
      const liveWidget = await kuro.fetchWidgetSummary(undefined)
      expect(widgetAttempt).toBe(2)
      expect(liveWidget.success).toBe(true)
      expect(liveWidget.uid).toBe('109988776')
      expect(liveWidget.widget?.waveplatesCurrent).toBe(160)

      // 4. AtomicProfileStore.ensureProfile persists kuroWidget & syncedResonators across reloads
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wuwa-kuro-persist-'))
      tempDirs.push(tmp)
      const store = new AtomicProfileStore(tmp)
      const { profile, created } = store.ensureProfile('109988776', { label: '星声漂泊者', region: 'cn' })
      expect(created).toBe(true)
      store.saveProfile(
        { ...profile, kuroWidget: liveWidget.widget, syncedResonators: detailParsed.syncedResonators },
        { createSnapshot: false }
      )
      const reloaded = new AtomicProfileStore(tmp).getProfile('109988776')
      expect(reloaded?.kuroWidget?.waveplatesCurrent).toBe(160)
      expect(reloaded?.syncedResonators?.[0]?.id).toBe('jinhsi')
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('falls back to akiBox/baseData on 10901 and builds clean headers without SOLIS devCode or mobile Origin', async () => {
    const kuro = new KuroBbsConnector({
      getKuroCredentials: () => ({
        kuroBbsToken: 'mock-web-token-1234567890abcdef',
        kuroBbsDevCode: 'SOLIS-LEGACY-DEVCODE'
      }),
      saveKuroCredentials: () => undefined,
      markSynced: () => undefined,
      clearKuroCredentials: () => undefined
    } as never)

    const iosHeaders = kuro.buildHeaders('tok1234567890123456', 'SOLIS-TERMINAL-WIN', undefined, 'ios')
    expect(iosHeaders.devCode).not.toContain('SOLIS')
    expect(iosHeaders.devCode).toMatch(/^[0-9a-f]{40}$/)
    expect(iosHeaders.did).toBe(iosHeaders.devCode)
    expect(iosHeaders.Origin).toBeUndefined()
    expect(iosHeaders.Referer).toBeUndefined()

    const androidHeaders = kuro.buildHeaders('tok1234567890123456', undefined, undefined, 'android')
    expect(androidHeaders.Origin).toBeUndefined()
    expect(androidHeaders.devCode).not.toContain('SOLIS')

    const h5Headers = kuro.buildHeaders('tok1234567890123456', undefined, 'bat-xyz', 'h5')
    expect(h5Headers.Origin).toBe('https://www.kurobbs.com')
    expect(h5Headers['b-at']).toBe('bat-xyz')

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/user/role/findRoleList')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: [{ gameId: 3, roleId: '108877665', serverId: '76402e5b20be2c39f095a152090afddc', roleName: '今州漂泊者' }]
          }),
          { status: 200 }
        )
      }
      if (url.includes('/gamer/widget/game3/getData')) {
        return new Response(JSON.stringify({ code: 10901, msg: '禁止访问' }), { status: 200 })
      }
      if (url.includes('/aki/roleBox/requestToken')) {
        return new Response(JSON.stringify({ code: 200, data: { accessToken: 'bat-fresh-token' } }), { status: 200 })
      }
      if (url.includes('/aki/roleBox/akiBox/baseData')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: JSON.stringify({
              name: '今州漂泊者',
              level: 78,
              worldLevel: 8,
              energy: 145,
              maxEnergy: 240,
              storeEnergy: 210,
              storeEnergyLimit: 480,
              liveness: 100,
              livenessMaxCount: 100
            })
          }),
          { status: 200 }
        )
      }
      return new Response(JSON.stringify({ code: 404 }), { status: 404 })
    })

    try {
      const res = await kuro.fetchWidgetSummary(undefined)
      expect(res.success).toBe(true)
      expect(res.uid).toBe('108877665')
      expect(res.widget?.roleName).toBe('今州漂泊者')
      expect(res.widget?.unionLevel).toBe(78)
      expect(res.widget?.waveplatesCurrent).toBe(145)
      expect(res.widget?.crystalSolventCurrent).toBe(210)
    } finally {
      fetchSpy.mockRestore()
    }
  })
})
