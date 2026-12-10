import crypto from 'crypto'
import { RESONATOR_CATALOG, getResonatorByName } from '../../shared/data/wuwaCatalog'
import type {
  EchoCost, EchoItem, EchoSubstat, KuroBbsStatus, KuroWidgetSummary,
  MainStatKey, ResonatorBuild, SubstatKey, SyncedResonatorSummary
} from '../../shared/types/domain'
import type { CredentialVault } from '../storage/credentialVault'
import { CHROME_UA, isNetworkError, isTimeoutError, parseJsonField, stripBom } from './http'
import type { ConnectorDescriptor, DataConnector } from './types'

const KURO_API_BASE = 'https://api.kurobbs.com'
const DEFAULT_CN_SERVER_ID = '76402e5b20be2c39f095a152090afddc'

const SUBSTAT_MAP: Record<string, SubstatKey> = {
  暴击: 'crit_rate', 暴击率: 'crit_rate', 暴击伤害: 'crit_dmg',
  攻击百分比: 'atk_pct', '攻击%': 'atk_pct', 攻击: 'atk_flat',
  生命百分比: 'hp_pct', '生命%': 'hp_pct', 生命: 'hp_flat',
  防御百分比: 'def_pct', '防御%': 'def_pct', 防御: 'def_flat',
  共鸣效率: 'energy_regen', 普攻伤害加成: 'basic_dmg', 重击伤害加成: 'heavy_dmg',
  共鸣技能伤害加成: 'skill_dmg', 共鸣解放伤害加成: 'liberation_dmg'
}

const MAINSTAT_MAP: Record<string, MainStatKey> = {
  暴击: 'crit_rate', 暴击率: 'crit_rate', 暴击伤害: 'crit_dmg',
  攻击: 'atk_pct', 生命: 'hp_pct', 防御: 'def_pct', 共鸣效率: 'energy_regen',
  治疗效果加成: 'healing_bonus', 气动伤害加成: 'aero_dmg', 衍射伤害加成: 'spectro_dmg',
  湮灭伤害加成: 'havoc_dmg', 热熔伤害加成: 'fusion_dmg', 冷凝伤害加成: 'glacio_dmg', 导电伤害加成: 'electro_dmg'
}

const normName = (s: string): string => s.replace(/[\s·・•()（）\-_]/g, '').toLowerCase()
const matchResonator = (roleName: string) =>
  getResonatorByName(roleName) ?? RESONATOR_CATALOG.find((r) => { const n = normName(roleName); return Boolean(n) && (normName(r.name) === n || normName(r.id) === n) })

function toNum(raw: unknown, fallback: number): number {
  if (raw == null || raw === '') return fallback
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[%,+]/g, ''))
  return Number.isFinite(n) ? n : fallback
}

function classifyApiError(code?: number, msg?: string, httpStatus?: number): string {
  if (httpStatus === 401 || httpStatus === 403 || code === 220 || code === 221 || code === 401) return '库街区登录凭证已过期，请点击「网页一键登录」重新获取 Token。'
  if (httpStatus === 429 || code === 429 || /频繁|限流|rate/i.test(msg ?? '')) return '库街区请求过于频繁，请等待片刻后再重试。'
  if (msg && /登录|token|失效|过期|未认证/i.test(msg)) return '库街区登录状态已失效，请重新登录后再试。'
  if (msg && /风控|验证|安全|captcha/i.test(msg)) return '触发库街区安全校验，建议稍后重试或使用离线 JSON 导入。'
  if (httpStatus && httpStatus >= 500) return `库街区服务器暂时不可用 (HTTP ${httpStatus})，请稍后重试。`
  if (httpStatus && httpStatus >= 400) return `库街区接口返回 HTTP ${httpStatus}，请检查网络或重新登录。`
  return msg ? `库街区返回 (${code ?? 'ERR'})：${msg}` : `库街区接口返回异常 (${code ?? 'ERR'})，请重新登录后重试。`
}

const classifyFetchErr = (err: unknown, ctx: string): string =>
  isTimeoutError(err) ? `${ctx}超时，请检查网络连接或关闭异常代理后重试。`
    : isNetworkError(err) ? '无法连接库街区服务器，请检查网络连接后重试。'
      : `${ctx}失败，请稍后重试或使用离线 JSON 导入。`

export interface KuroSyncResult {
  success: boolean
  message: string
  uid?: string
  roleName?: string
  importedEchoes: EchoItem[]
  importedBuilds: Record<string, ResonatorBuild>
  syncedResonators?: SyncedResonatorSummary[]
  rawRoleCount?: number
}

type KuroSource = 'h5' | 'ios' | 'android'
type ApiRes<T = unknown> = { ok: boolean; httpStatus: number; code?: number; msg?: string; data?: T }

export class KuroBbsConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'kuro-bbs-sync', kind: 'kuro-bbs', name: '库街区面板同步适配器',
    description: '支持加密托管 Token 同步库街区角色练度与声骸配置及离线 JSON 导入',
    regions: ['cn'], readOnly: true,
    capabilities: ['token-vault-auth', 'webview-token-capture', 'widget-waveplate-sync', 'role-build-sync', 'echo-panel-parse', 'offline-json-fallback']
  }

  private fallbackDevCode?: string
  constructor(private readonly vault: CredentialVault) {}

  private resolveDevCode(devCode?: string): string {
    const clean = devCode?.trim()
    return clean && !clean.toUpperCase().startsWith('SOLIS') ? clean : (this.fallbackDevCode ??= crypto.randomBytes(20).toString('hex'))
  }

  getStatus(): KuroBbsStatus {
    const c = this.vault.getKuroCredentials()
    return {
      hasToken: Boolean(c.kuroBbsToken), boundUid: c.kuroBbsUid, lastSyncAt: c.lastSyncAt, endpoint: KURO_API_BASE,
      note: c.kuroBbsToken ? 'Token 已通过 Windows DPAPI (safeStorage) 加密保存于本地。' : '尚未绑定库街区 Token；可随时配置同步或使用本地声骸录入。'
    }
  }

  saveToken(params: { token: string; devCode?: string; uid?: string }): KuroBbsStatus { this.vault.saveKuroCredentials(params); return this.getStatus() }
  clearToken(): KuroBbsStatus { this.vault.clearKuroCredentials(); return this.getStatus() }

  buildHeaders(token: string, devCode?: string, bat?: string, source: KuroSource = 'h5'): Record<string, string> {
    const dc = this.resolveDevCode(devCode)
    const base: Record<string, string> = {
      source, token, devCode: dc, did: dc, ...(bat ? { 'b-at': bat } : {}),
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
    }
    if (source === 'ios') return { ...base, version: '2.2.0', 'User-Agent': 'KuroGameBox/2.2.0 (iPhone; iOS 17.5; Scale/3.00)' }
    if (source === 'android') return { ...base, version: '2.2.0', 'User-Agent': 'okhttp/3.11.0' }
    return { ...base, Origin: 'https://www.kurobbs.com', Referer: 'https://www.kurobbs.com/', 'User-Agent': CHROME_UA }
  }

  private async postApi<T = unknown>(
    endpoint: string, form: URLSearchParams, token: string, devCode?: string, bat?: string,
    timeoutMs = 15000, sources: KuroSource[] = ['h5', 'ios', 'android']
  ): Promise<ApiRes<T>> {
    let last: ApiRes<T> = { ok: false, httpStatus: 0 }
    for (const src of sources) {
      const resp = await fetch(`${KURO_API_BASE}${endpoint}`, {
        method: 'POST', headers: this.buildHeaders(token, devCode, bat, src), body: form.toString(), signal: AbortSignal.timeout(timeoutMs)
      })
      if (!resp.ok) { last = { ok: false, httpStatus: resp.status }; if (resp.status >= 500) continue; return last }
      try {
        const json = JSON.parse(stripBom(await resp.text()).trim()) as { code?: number; msg?: string; data?: T }
        last = { ok: true, httpStatus: resp.status, code: json.code, msg: json.msg, data: json.data }
        if (json.code === 200) return last
      } catch {
        last = { ok: false, httpStatus: resp.status, msg: '库街区返回非 JSON 响应（可能触发网关拦截或网络劫持）' }
      }
    }
    return last
  }

  private async resolveBoundRole(token: string, devCode: string | undefined, preferredUid?: string) {
    try {
      const res = await this.postApi('/user/role/findRoleList', new URLSearchParams({ gameId: '3' }), token, devCode, undefined, 12000)
      if (!res.ok) return preferredUid ? { role: { roleId: preferredUid, serverId: DEFAULT_CN_SERVER_ID } } : { error: classifyApiError(undefined, undefined, res.httpStatus) }
      if (res.code === 200 && res.data !== undefined) {
        const list = parseJsonField<{ gameId?: number | string; roleId?: string; serverId?: string; roleName?: string }[]>(res.data)
        if (Array.isArray(list) && list.length > 0) {
          const wuwa = list.filter((r) => r && (r.gameId === undefined || String(r.gameId) === '3'))
          const pool = wuwa.length > 0 ? wuwa : list
          const matched = preferredUid ? pool.find((r) => String(r.roleId) === preferredUid) ?? pool[0] : pool[0]
          if (matched?.roleId) {
            return { role: { roleId: String(matched.roleId), serverId: String(matched.serverId || DEFAULT_CN_SERVER_ID), roleName: matched.roleName ? String(matched.roleName) : undefined } }
          }
        }
      } else if (res.code !== undefined && res.code !== 200 && (!preferredUid || res.code === 220 || res.code === 221 || res.code === 401)) {
        return { error: classifyApiError(res.code, res.msg) }
      }
    } catch (err) {
      if (!preferredUid) return { error: classifyFetchErr(err, '获取库街区绑定角色') }
    }
    return preferredUid
      ? { role: { roleId: preferredUid, serverId: DEFAULT_CN_SERVER_ID } }
      : { error: '未在库街区账号下检测到绑定的《鸣潮》角色，请先在库街区 App / 网页绑定游戏角色后重试。' }
  }

  private async requestBoxToken(token: string, devCode: string | undefined, uid: string, serverId: string): Promise<string | undefined> {
    try {
      const res = await this.postApi('/aki/roleBox/requestToken', new URLSearchParams({ serverId, roleId: uid }), token, devCode, undefined, 12000)
      return res.ok && res.code === 200 ? parseJsonField<{ accessToken?: string }>(res.data)?.accessToken : undefined
    } catch { return undefined }
  }

  async syncResonators(targetUid?: string): Promise<KuroSyncResult> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) return { success: false, message: '未配置库街区 Token。请点击「网页一键登录」自动提取并加密保存。', importedEchoes: [], importedBuilds: {} }
    const { role, error } = await this.resolveBoundRole(creds.kuroBbsToken, creds.kuroBbsDevCode, targetUid || creds.kuroBbsUid)
    if (!role) return { success: false, message: error || '未能获取库街区绑定的鸣潮角色，请重新登录或先添加 UID。', importedEchoes: [], importedBuilds: {} }
    const { roleId: uid, serverId, roleName } = role
    try {
      const bat = await this.requestBoxToken(creds.kuroBbsToken, creds.kuroBbsDevCode, uid, serverId)
      const form = new URLSearchParams({ gameId: '3', serverId, roleId: uid })
      await this.postApi('/aki/roleBox/akiBox/refreshData', form, creds.kuroBbsToken, creds.kuroBbsDevCode, bat, 10000).catch(() => undefined)
      const listRes = await this.postApi('/aki/roleBox/akiBox/roleData', form, creds.kuroBbsToken, creds.kuroBbsDevCode, bat, 15000)
      if (!listRes.ok || listRes.code !== 200 || !listRes.data) {
        return { success: false, uid, roleName, message: !listRes.ok ? classifyApiError(undefined, undefined, listRes.httpStatus) : classifyApiError(listRes.code, listRes.msg), importedEchoes: [], importedBuilds: {} }
      }
      const sorted = [...(parseJsonField<{ roleList?: Record<string, unknown>[] }>(listRes.data)?.roleList ?? [])].sort((a, b) => Number(b.level ?? 0) - Number(a.level ?? 0))
      const enriched: Record<string, unknown>[] = []
      for (const item of sorted.slice(0, 12)) {
        const charId = String(item.roleId ?? item.id ?? '')
        if (!charId) { enriched.push(item); continue }
        try {
          const dRes = await this.postApi('/aki/roleBox/akiBox/getRoleDetail', new URLSearchParams({ gameId: '3', serverId, roleId: uid, id: charId }), creds.kuroBbsToken, creds.kuroBbsDevCode, bat, 12000)
          const dObj = dRes.ok && dRes.code === 200 ? parseJsonField<Record<string, unknown>>(dRes.data) : null
          if (dObj) {
            const nr = dObj.role as { roleName?: string; level?: number; chainUnlockNum?: number } | undefined
            enriched.push({ ...item, ...dObj, roleName: nr?.roleName ?? item.roleName, level: nr?.level ?? item.level, chainUnlockNum: nr?.chainUnlockNum ?? item.chainUnlockNum })
            continue
          }
        } catch { /* fallback */ }
        enriched.push(item)
      }
      const parsed = this.parseKuroPayload({ roleList: [...enriched, ...sorted.slice(12)] })
      this.vault.markSynced(uid)
      return { ...parsed, uid, roleName }
    } catch (err) {
      return { success: false, uid, roleName, message: classifyFetchErr(err, '库街区面板同步'), importedEchoes: [], importedBuilds: {} }
    }
  }

  parseKuroPayload(payload: unknown): KuroSyncResult {
    const importedEchoes: EchoItem[] = []
    const importedBuilds: Record<string, ResonatorBuild> = {}
    const syncedResonators: SyncedResonatorSummary[] = []
    const parsed = parseJsonField<unknown>(payload) ?? payload
    const root = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>
    const unwrapped = parseJsonField<Record<string, unknown>>(root.data)
    const eff = unwrapped && (Array.isArray(unwrapped.roleList) || Array.isArray(unwrapped.roles)) ? unwrapped : root
    const roleList = (Array.isArray(eff.roleList) ? eff.roleList : Array.isArray(eff.roles) ? eff.roles : Array.isArray(parsed) ? parsed : eff.roleName || (eff.role as { roleName?: string } | undefined)?.roleName ? [eff] : []) as Record<string, unknown>[]
    if (roleList.length === 0) return { success: false, message: '未在 JSON 中检测到有效的角色面板列表（需要 roleList / roles 或单角色结构）。', importedEchoes, importedBuilds, syncedResonators }

    let seq = 1
    for (const role of roleList) {
      if (!role || typeof role !== 'object') continue
      const nr = role.role && typeof role.role === 'object' ? (role.role as Record<string, unknown>) : undefined
      const roleName = String(nr?.roleName ?? role.roleName ?? role.name ?? '').trim()
      if (!roleName) continue
      const level = toNum(nr?.level ?? role.level, 90)
      const chain = toNum(nr?.chainUnlockNum ?? role.chainUnlockNum ?? role.resonanceChain, 0)
      const meta = matchResonator(roleName)
      if (!meta) { syncedResonators.push({ id: `kuro_unknown_${normName(roleName) || seq++}`, name: roleName, level, chain, element: 'spectro' }); continue }

      const pd = parseJsonField<Record<string, unknown>>(role.phantomData)
      const echoArr = Array.isArray(pd?.equipPhantomList) ? pd!.equipPhantomList : Array.isArray(role.echoes) ? role.echoes : []
      const slotIds: (string | null)[] = [null, null, null, null, null]

      echoArr.slice(0, 5).forEach((rawUnknown, idx) => {
        if (!rawUnknown || typeof rawUnknown !== 'object') return
        const raw = rawUnknown as Record<string, unknown>
        const pp = raw.phantomProp && typeof raw.phantomProp === 'object' ? (raw.phantomProp as Record<string, unknown>) : raw
        const costRaw = toNum(pp.cost ?? raw.cost, idx === 0 ? 4 : idx <= 2 ? 3 : 1)
        const firstMain = (Array.isArray(raw.mainProps) ? raw.mainProps[0] : undefined) as { attributeName?: string; attributeValue?: string | number } | undefined
        const substats: EchoSubstat[] = []
        for (const s of (Array.isArray(raw.subProps) ? raw.subProps : Array.isArray(raw.substats) ? raw.substats : []) as Record<string, unknown>[]) {
          if (!s || typeof s !== 'object') continue
          const valRaw = String(s.attributeValue ?? s.value ?? '0').trim()
          const num = toNum(valRaw, 0)
          if (num <= 0) continue
          const label = String(s.attributeName ?? '').trim()
          const key = (s.key as SubstatKey | undefined) ?? (valRaw.includes('%') && (label === '攻击' || label === '生命' || label === '防御') ? (label === '攻击' ? 'atk_pct' : label === '生命' ? 'hp_pct' : 'def_pct') : SUBSTAT_MAP[label])
          if (key) substats.push({ key, value: num })
        }
        const echoId = `kuro_${meta.id}_${Date.now()}_${seq++}`
        importedEchoes.push({
          id: echoId, name: String(pp.name ?? raw.name ?? `声骸 #${idx + 1}`).trim(),
          cost: (costRaw === 4 ? 4 : costRaw === 3 ? 3 : 1) as EchoCost, level: toNum(raw.level, 25),
          sonataSet: String((raw.fetterDetail as { name?: string } | undefined)?.name ?? raw.sonataSet ?? meta.recommendedSets[0] ?? '愿戴荣光之旅').trim(),
          mainStatKey: MAINSTAT_MAP[String(firstMain?.attributeName ?? raw.mainStatName ?? '暴击').trim()] ?? 'crit_rate',
          mainStatValue: toNum(firstMain?.attributeValue ?? raw.mainStatValue, 22),
          substats: substats.slice(0, 5), equippedBy: meta.id, slotIndex: idx
        })
        slotIds[idx] = echoId
      })

      const wd = parseJsonField<Record<string, unknown>>(role.weaponData)
      importedBuilds[meta.id] = {
        resonatorId: meta.id, level, resonanceChain: chain,
        weaponName: String((wd?.weapon as { weaponName?: string } | undefined)?.weaponName ?? role.weaponName ?? meta.signatureWeapon ?? '千古洑流'),
        weaponLevel: toNum(wd?.level, 90), weaponRank: toNum(wd?.resonLevel, 1), equippedEchoIds: slotIds
      }
      syncedResonators.push({ id: meta.id, name: meta.name, level, chain, element: meta.element })
    }
    return { success: true, message: `成功同步 ${Object.keys(importedBuilds).length} 位共鸣者与 ${importedEchoes.length} 枚声骸数据。`, importedEchoes, importedBuilds, syncedResonators, rawRoleCount: roleList.length }
  }

  async fetchWidgetSummary(targetUid?: string): Promise<{ success: boolean; message: string; uid?: string; widget?: KuroWidgetSummary }> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) return { success: false, message: '尚未绑定库街区 Token。请点击「网页一键登录」自动提取并加密保存。' }
    const { role, error } = await this.resolveBoundRole(creds.kuroBbsToken, creds.kuroBbsDevCode, targetUid || creds.kuroBbsUid)
    if (!role) return { success: false, message: error || '未获取到库街区绑定的鸣潮角色，请重新登录后重试。' }
    const { roleId: uid, serverId } = role
    try {
      const form = new URLSearchParams({ gameId: '3', serverId, roleId: uid })
      const res = await this.postApi('/gamer/widget/game3/getData', form, creds.kuroBbsToken, creds.kuroBbsDevCode, undefined, 15000, ['ios', 'android', 'h5'])
      if (res.ok && res.code === 200 && res.data) {
        const widget = this.parseWidgetPayload(res.data, uid, 'kuro-live')
        this.vault.markSynced(widget.uid || uid)
        return { success: true, uid: widget.uid || uid, message: '已同步库街区实时波片与账号总览', widget }
      }
      const bat = await this.requestBoxToken(creds.kuroBbsToken, creds.kuroBbsDevCode, uid, serverId)
      const baseRes = await this.postApi('/aki/roleBox/akiBox/baseData', form, creds.kuroBbsToken, creds.kuroBbsDevCode, bat, 15000, ['h5', 'ios', 'android'])
      if (baseRes.ok && baseRes.code === 200 && baseRes.data) {
        const widget = this.parseWidgetPayload(baseRes.data, uid, 'kuro-live')
        this.vault.markSynced(widget.uid || uid)
        return { success: true, uid: widget.uid || uid, message: '已通过战绩通道同步账号总览与波片', widget }
      }
      return { success: false, uid, message: !res.ok ? classifyApiError(undefined, undefined, res.httpStatus) : classifyApiError(res.code, res.msg) }
    } catch (err) {
      return { success: false, uid, message: classifyFetchErr(err, '库街区总览同步') }
    }
  }

  parseWidgetPayload(payload: unknown, fallbackUid: string, source: KuroWidgetSummary['source'] = 'kuro-json'): KuroWidgetSummary {
    const top = parseJsonField<Record<string, unknown>>(payload)
    if (!top || typeof top !== 'object') throw new Error('无效的库街区总览 JSON 结构')
    const unwrapped = top.data !== undefined ? parseJsonField<Record<string, unknown>>(top.data) : null
    const d = (unwrapped && typeof unwrapped === 'object' ? unwrapped : top) as Record<string, unknown>
    const e = (d.energyData as { cur?: number; total?: number; refreshTimeStamp?: number } | null | undefined) ?? {}
    const se = (d.storeEnergyData as { cur?: number; total?: number } | null | undefined) ?? {}
    const lv = (d.livenessData as { cur?: number; total?: number } | null | undefined) ?? {}
    const tw = (d.towerData as { cur?: number; total?: number } | null | undefined) ?? {}

    const waveplatesCurrent = toNum(e.cur ?? d.energy ?? d.waveplatesCurrent, 0)
    const waveplatesMax = toNum(e.total ?? d.maxEnergy ?? d.waveplatesMax, 240)
    const rawTs = toNum(e.refreshTimeStamp ?? d.energyRefreshTimeStamp ?? d.refreshTimeStamp, 0)
    const tsMs = rawTs > 0 ? (rawTs > 1e12 ? rawTs : rawTs * 1000) : 0
    const refreshAt = tsMs > 0 && Number.isFinite(tsMs) && Math.abs(tsMs) <= 8.64e15
      ? new Date(tsMs).toISOString()
      : new Date(Date.now() + Math.max(0, waveplatesMax - waveplatesCurrent) * 6 * 60 * 1000).toISOString()

    return {
      uid: String(d.roleId ?? d.uid ?? fallbackUid),
      roleName: String(d.roleName ?? d.name ?? '漂泊者'),
      serverName: String(d.serverName ?? '鸣潮国服'),
      unionLevel: toNum(d.level ?? d.unionLevel, 0),
      dataBankLevel: toNum(d.dataBankLevel ?? d.worldLevel, 0),
      waveplatesCurrent, waveplatesMax, waveplatesRefreshAt: refreshAt,
      crystalSolventCurrent: toNum(se.cur ?? d.storeEnergy ?? d.crystalSolventCurrent, 0),
      crystalSolventMax: toNum(se.total ?? d.storeEnergyLimit ?? d.crystalSolventMax, 480),
      dailyActivity: toNum(lv.cur ?? d.liveness ?? d.dailyActivity, 0),
      dailyActivityMax: toNum(lv.total ?? d.livenessMaxCount ?? d.dailyActivityMax, 100),
      towerStars: toNum(tw.cur ?? d.towerStars, 0),
      towerStarsMax: toNum(tw.total ?? d.towerStarsMax, 30),
      source, syncedAt: new Date().toISOString()
    }
  }
}
