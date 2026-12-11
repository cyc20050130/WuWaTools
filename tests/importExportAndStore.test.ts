import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VERSION_WINDOWS,
  RESONATOR_CATALOG,
  STANDARD_FIVE_STAR_CHARS,
  WEAPON_CATALOG,
  getResonatorById,
  getResonatorByName,
  getWeaponByName
} from '../src/shared/data/wuwaCatalog'
import { computeExactDPPlanner } from '../src/shared/engines/dpPlanner'
import {
  compareEmbryoTryOn,
  evaluateResonatorBuild,
  rankAccountTopEchoes
} from '../src/shared/engines/echoScoring'
import {
  analyzeGachaRecords,
  buildArchiveCollection,
  buildVersionSummaries
} from '../src/shared/engines/gachaAnalytics'
import { createDemoProfiles } from './fixtures/demoProfiles'

describe('Shared Domain Integration & Tauri v2 Bridge Contract', () => {
  it('runs complete cross-engine analysis cleanly on CN & Global fixture profiles', () => {
    const [cn, global] = createDemoProfiles()
    const cnSummary = analyzeGachaRecords(cn.records)
    expect(cnSummary.totalPulls).toBe(1280)
    expect(cnSummary.fiveStarTotal).toBe(24)

    const cnVersions = buildVersionSummaries(cn.records, DEFAULT_VERSION_WINDOWS)
    expect(cnVersions.reduce((s, v) => s + v.totalPulls, 0)).toBe(1280)
    expect(cnVersions.reduce((s, v) => s + v.fiveStars.length, 0)).toBe(24)

    const archive = buildArchiveCollection(cn.records)
    expect(archive.characters.get('卡提希娅')?.count).toBe(2)
    expect(archive.weapons.get('不屈命定之冠')?.count).toBe(1)

    const dp = computeExactDPPlanner({
      astrite: cn.plannerDraft!.astrite!,
      radiantTide: cn.plannerDraft!.radiantTide!,
      forgingTide: cn.plannerDraft!.forgingTide!,
      afterglowCoral: cn.plannerDraft!.afterglowCoral!,
      useCoralForPulls: cn.plannerDraft!.useCoralForPulls!,
      daysUntilEnd: cn.plannerDraft!.daysUntilEnd!,
      hasLuniteSub: cn.plannerDraft!.hasLuniteSub!,
      hasPodcast: cn.plannerDraft!.hasPodcast!,
      towerPeriods: cn.plannerDraft!.towerPeriods!,
      eventAstrite: cn.plannerDraft!.eventAstrite!,
      currentCharPity: cnSummary.currentLimitedCharPity,
      isCharGuaranteed: cnSummary.nextLimitedCharGuaranteed,
      currentWeaponPity: cnSummary.currentLimitedWeaponPity,
      targetCharCopies: 1,
      targetWeaponCopies: 1
    })
    expect(dp.targetSuccessProbability).toBeGreaterThan(0.5)
    expect(dp.targetSuccessProbability).toBeLessThanOrEqual(1)

    const cartBuild = evaluateResonatorBuild(cn.builds.cartethyia, cn.echoInventory)
    expect(cartBuild.grade).toBe('ACE')
    const tryOn = compareEmbryoTryOn(cn.builds.cartethyia, cn.echoInventory, 0, cn.echoInventory.find((e) => e.id === 'echo_bag_1')!)
    expect(tryOn.deltaScore).toBeGreaterThan(0)
    expect(rankAccountTopEchoes(cn.echoInventory, { limit: 20 }).length).toBeGreaterThan(10)

    const glSummary = analyzeGachaRecords(global.records)
    expect(glSummary.fiveStarTotal).toBe(11)
  })

  it('maintains O(1) catalog bijections & multilingual standard 5★ coverage', () => {
    for (const r of RESONATOR_CATALOG) {
      expect(getResonatorById(r.id)).toBe(r)
      expect(getResonatorByName(r.name)).toBe(r)
    }
    for (const w of WEAPON_CATALOG) {
      expect(getWeaponByName(w.name)).toBe(w)
    }
    for (const std of ['维里奈', 'Verina', '維里奈', 'ヴェリーナ', '安可', 'Encore', 'Calcharo', 'カカロ']) {
      expect(STANDARD_FIVE_STAR_CHARS.has(std)).toBe(true)
    }
  })

  it('verifies tauriSolisApi.ts exposes all 54 invoke commands, 3 window calls & 3 events cleanly', () => {
    const bridgePath = path.resolve(__dirname, '../src/renderer/src/bridge/tauriSolisApi.ts')
    const src = fs.readFileSync(bridgePath, 'utf-8')
    const invokes = [...src.matchAll(/invoke(?:<[^>]+>)?\('([a-z0-9_]+)'/g)].map((m) => m[1])
    expect(invokes).toHaveLength(54)
    expect(new Set(invokes).size).toBe(54)
    for (const cmd of [
      'get_catalog_override', 'sync_remote_catalog', 'ocr_echo_screenshot',
      'export_encrypted_backup', 'import_encrypted_backup', 'get_webdav_status',
      'save_webdav_config', 'sync_webdav', 'test_waveplate_notification',
      'send_kuro_sms_code', 'login_kuro_sms_code'
    ]) {
      expect(invokes).toContain(cmd)
    }
    expect(src).toContain("subscribeEvent('import:progress'")
    expect(src).toContain("subscribeEvent('clipboard:urlDetected'")
    expect(src).toContain("subscribeEvent('updater:progress'")
    expect(src).toContain('getCurrentWindow().minimize()')
    expect(src).toContain('getCurrentWindow().close()')
  })
})
