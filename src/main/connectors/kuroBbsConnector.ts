import crypto from 'crypto'
import { RESONATOR_CATALOG, getResonatorByName } from '../../shared/data/wuwaCatalog'
import type {
  EchoCost,
  EchoItem,
  EchoSubstat,
  KuroBbsStatus,
  KuroWidgetSummary,
  MainStatKey,
  ResonatorBuild,
  SubstatKey,
  SyncedResonatorSummary
} from '../../shared/types/domain'
import type { CredentialVault } from '../storage/credentialVault'
import type { ConnectorDescriptor, DataConnector } from './types'

const KURO_API_BASE = 'https://api.kurobbs.com'
const DEFAULT_CN_SERVER_ID = '76402e5b20be2c39f095a152090afddc'

function parseJsonField<T = unknown>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string') {
    const clean = raw.replace(/^\uFEFF/, '').trim()
    if (!clean) return null
    try {
      return JSON.parse(clean) as T
    } catch {
      return null
    }
  }
  return raw as T
}

function normalizeRoleNameForMatch(name: string): string {
  return name.replace(/[\s·・•()（）\-_]/g, '').toLowerCase()
}

function matchResonatorByName(roleName: string) {
  const direct = getResonatorByName(roleName)
  if (direct) return direct
  const norm = normalizeRoleNameForMatch(roleName)
  if (!norm) return undefined
  return RESONATOR_CATALOG.find(
    (r) =>
      normalizeRoleNameForMatch(r.name) === norm ||
      normalizeRoleNameForMatch(r.id) === norm
  )
}

function toFiniteNumber(raw: unknown, fallback: number): number {
  if (raw === null || raw === undefined || raw === '') return fallback
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[%,+]/g, ''))
  return Number.isFinite(n) ? n : fallback
}

function classifyKuroApiError(code?: number, msg?: string, httpStatus?: number): string {
  if (httpStatus === 401 || httpStatus === 403 || code === 220 || code === 221 || code === 401) {
    return '库街区登录凭证已过期，请点击「网页一键登录」重新获取 Token。'
  }
  if (httpStatus === 429 || code === 429 || /频繁|限流|rate/i.test(msg ?? '')) {
    return '库街区请求过于频繁，请等待片刻后再重试。'
  }
  if (msg && /登录|token|失效|过期|未认证/i.test(msg)) {
    return '库街区登录状态已失效，请重新登录后再试。'
  }
  if (msg && /风控|验证|安全|captcha/i.test(msg)) {
    return '触发库街区安全校验，建议稍后重试或使用离线 JSON 导入。'
  }
  if (httpStatus && httpStatus >= 500) {
    return `库街区服务器暂时不可用 (HTTP ${httpStatus})，请稍后重试。`
  }
  if (httpStatus && httpStatus >= 400) {
    return `库街区接口返回 HTTP ${httpStatus}，请检查网络或重新登录。`
  }
  return msg
    ? `库街区返回 (${code ?? 'ERR'})：${msg}`
    : `库街区接口返回异常 (${code ?? 'ERR'})，请重新登录后重试。`
}

function classifyKuroFetchError(err: unknown, context: string): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message)) {
      return `${context}超时，请检查网络连接或关闭异常代理后重试。`
    }
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i.test(err.message)) {
      return `无法连接库街区服务器，请检查网络连接后重试。`
    }
  }
  return `${context}失败，请稍后重试或使用离线 JSON 导入。`
}

const STAT_LABEL_TO_SUBSTAT: Record<string, SubstatKey> = {
  暴击: 'crit_rate',
  暴击率: 'crit_rate',
  暴击伤害: 'crit_dmg',
  攻击百分比: 'atk_pct',
  '攻击%': 'atk_pct',
  攻击: 'atk_flat',
  生命百分比: 'hp_pct',
  '生命%': 'hp_pct',
  生命: 'hp_flat',
  防御百分比: 'def_pct',
  '防御%': 'def_pct',
  防御: 'def_flat',
  共鸣效率: 'energy_regen',
  普攻伤害加成: 'basic_dmg',
  重击伤害加成: 'heavy_dmg',
  共鸣技能伤害加成: 'skill_dmg',
  共鸣解放伤害加成: 'liberation_dmg'
}

const STAT_LABEL_TO_MAINSTAT: Record<string, MainStatKey> = {
  暴击: 'crit_rate',
  暴击率: 'crit_rate',
  暴击伤害: 'crit_dmg',
  攻击: 'atk_pct',
  生命: 'hp_pct',
  防御: 'def_pct',
  共鸣效率: 'energy_regen',
  治疗效果加成: 'healing_bonus',
  气动伤害加成: 'aero_dmg',
  衍射伤害加成: 'spectro_dmg',
  湮灭伤害加成: 'havoc_dmg',
  热熔伤害加成: 'fusion_dmg',
  冷凝伤害加成: 'glacio_dmg',
  导电伤害加成: 'electro_dmg'
}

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

/**
 * 库街区 (KuroBBS) 同步适配器
 * - 凭据通过 Electron safeStorage (DPAPI) 加密托管，永不明文落盘
 * - 支持在线拉取角色与声骸面板 + 离线 JSON 原始载荷导入双轨运行
 */
export class KuroBbsConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'kuro-bbs-sync',
    kind: 'kuro-bbs',
    name: '库街区面板同步适配器',
    description: '支持通过加密托管 Token 同步库街区角色练度与声骸配置，支持离线原始 JSON 降级导入',
    regions: ['cn'],
    readOnly: true,
    capabilities: [
      'token-vault-auth',
      'webview-token-capture',
      'widget-waveplate-sync',
      'role-build-sync',
      'echo-panel-parse',
      'offline-json-fallback'
    ]
  }

  private fallbackDevCode?: string

  constructor(private readonly vault: CredentialVault) {}

  private resolveDevCode(devCode?: string): string {
    const clean = devCode?.trim()
    if (clean && !clean.toUpperCase().startsWith('SOLIS')) {
      return clean
    }
    if (!this.fallbackDevCode) {
      this.fallbackDevCode = crypto.randomBytes(20).toString('hex')
    }
    return this.fallbackDevCode
  }

  getStatus(): KuroBbsStatus {
    const creds = this.vault.getKuroCredentials()
    return {
      hasToken: Boolean(creds.kuroBbsToken),
      boundUid: creds.kuroBbsUid,
      lastSyncAt: creds.lastSyncAt,
      endpoint: KURO_API_BASE,
      note: creds.kuroBbsToken
        ? 'Token 已通过 Windows DPAPI (safeStorage) 加密保存于本地。'
        : '尚未绑定库街区 Token；可随时配置同步，或直接使用纯本地声骸录入与 JSON 导入。'
    }
  }

  saveToken(params: { token: string; devCode?: string; uid?: string }): KuroBbsStatus {
    this.vault.saveKuroCredentials(params)
    return this.getStatus()
  }

  clearToken(): KuroBbsStatus {
    this.vault.clearKuroCredentials()
    return this.getStatus()
  }

  buildHeaders(
    token: string,
    devCode?: string,
    bat?: string,
    source: 'h5' | 'ios' | 'android' = 'h5'
  ): Record<string, string> {
    const resolvedDevCode = this.resolveDevCode(devCode)
    const base: Record<string, string> = {
      source,
      token,
      devCode: resolvedDevCode,
      did: resolvedDevCode,
      ...(bat ? { 'b-at': bat } : {}),
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
    }

    if (source === 'ios') {
      return {
        ...base,
        version: '2.2.0',
        'User-Agent': 'KuroGameBox/2.2.0 (iPhone; iOS 17.5; Scale/3.00)'
      }
    }

    if (source === 'android') {
      return {
        ...base,
        version: '2.2.0',
        'User-Agent': 'okhttp/3.11.0'
      }
    }

    return {
      ...base,
      Origin: 'https://www.kurobbs.com',
      Referer: 'https://www.kurobbs.com/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    }
  }

  /**
   * 自动兼容 H5 / iOS / Android Token 的表单 POST 请求
   */
  private async postKuroApi<T = unknown>(
    endpointPath: string,
    form: URLSearchParams,
    token: string,
    devCode?: string,
    bat?: string,
    timeoutMs = 15000,
    sources: ('h5' | 'ios' | 'android')[] = ['h5', 'ios', 'android']
  ): Promise<{ ok: boolean; httpStatus: number; code?: number; msg?: string; data?: T }> {
    let lastResult: { ok: boolean; httpStatus: number; code?: number; msg?: string; data?: T } = {
      ok: false,
      httpStatus: 0
    }

    for (const src of sources) {
      const resp = await fetch(`${KURO_API_BASE}${endpointPath}`, {
        method: 'POST',
        headers: this.buildHeaders(token, devCode, bat, src),
        body: form.toString(),
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (!resp.ok) {
        lastResult = { ok: false, httpStatus: resp.status }
        if (resp.status >= 500) continue
        return lastResult
      }
      const rawText = await resp.text()
      const cleanText = rawText.replace(/^\uFEFF/, '').trim()
      let json: { code?: number; msg?: string; data?: T } | null = null
      try {
        json = JSON.parse(cleanText) as { code?: number; msg?: string; data?: T }
      } catch {
        lastResult = {
          ok: false,
          httpStatus: resp.status,
          msg: '库街区返回非 JSON 响应（可能触发网关拦截或网络劫持）'
        }
        continue
      }
      lastResult = { ok: true, httpStatus: resp.status, code: json.code, msg: json.msg, data: json.data }
      if (json.code === 200) {
        return lastResult
      }
    }
    return lastResult
  }

  /**
   * 通过 /user/role/findRoleList 自动解析账号绑定的鸣潮角色 roleId、roleName 与真实 serverId（兼容官服与 B 服）
   */
  private async resolveBoundRole(
    token: string,
    devCode: string | undefined,
    preferredUid?: string
  ): Promise<{
    role?: { roleId: string; serverId: string; roleName?: string; serverName?: string }
    error?: string
  }> {
    try {
      const form = new URLSearchParams({ gameId: '3' })
      const res = await this.postKuroApi<unknown>('/user/role/findRoleList', form, token, devCode, undefined, 12000)
      if (!res.ok) {
        if (preferredUid) {
          return { role: { roleId: preferredUid, serverId: DEFAULT_CN_SERVER_ID } }
        }
        return { error: classifyKuroApiError(undefined, undefined, res.httpStatus) }
      }
      if (res.code === 200 && res.data !== undefined) {
        const list = parseJsonField<
          { gameId?: number | string; roleId?: string; serverId?: string; roleName?: string; serverName?: string }[]
        >(res.data)
        if (Array.isArray(list) && list.length > 0) {
          const wuwaRoles = list.filter((r) => r && (r.gameId === undefined || String(r.gameId) === '3'))
          const pool = wuwaRoles.length > 0 ? wuwaRoles : list
          const matched = preferredUid
            ? pool.find((r) => String(r.roleId) === preferredUid) ?? pool[0]
            : pool[0]
          if (matched?.roleId) {
            return {
              role: {
                roleId: String(matched.roleId),
                serverId: String(matched.serverId || DEFAULT_CN_SERVER_ID),
                roleName: matched.roleName ? String(matched.roleName) : undefined,
                serverName: matched.serverName ? String(matched.serverName) : undefined
              }
            }
          }
        }
      } else if (res.code !== undefined && res.code !== 200) {
        // 明确鉴权失效时不要静默吞掉错误
        if (!preferredUid || res.code === 220 || res.code === 221 || res.code === 401) {
          return { error: classifyKuroApiError(res.code, res.msg) }
        }
      }
    } catch (err) {
      if (!preferredUid) {
        return { error: classifyKuroFetchError(err, '获取库街区绑定角色') }
      }
    }

    if (preferredUid) {
      return { role: { roleId: preferredUid, serverId: DEFAULT_CN_SERVER_ID } }
    }
    return {
      error: '未在库街区账号下检测到绑定的《鸣潮》角色，请先在库街区 App / 网页绑定游戏角色后重试。'
    }
  }

  /**
   * 申请 RoleBox 专用的 b-at 临时访问令牌
   */
  private async requestBoxAccessToken(
    token: string,
    devCode: string | undefined,
    uid: string,
    serverId: string
  ): Promise<string | undefined> {
    try {
      const formBody = new URLSearchParams({
        serverId,
        roleId: uid
      })
      const res = await this.postKuroApi<unknown>(
        '/aki/roleBox/requestToken',
        formBody,
        token,
        devCode,
        undefined,
        12000
      )
      if (!res.ok || res.code !== 200) return undefined
      const parsed = parseJsonField<{ accessToken?: string }>(res.data)
      return parsed?.accessToken
    } catch {
      return undefined
    }
  }

  /**
   * 完整调用库街区真实接口链：findRoleList -> requestToken -> refreshData -> roleData -> getRoleDetail（获取角色及全部 5 槽位声骸）
   */
  async syncResonators(targetUid?: string): Promise<KuroSyncResult> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) {
      return {
        success: false,
        message: '未配置库街区 Token。请点击「网页一键登录」自动提取并加密保存。',
        importedEchoes: [],
        importedBuilds: {}
      }
    }

    const resolvedRes = await this.resolveBoundRole(
      creds.kuroBbsToken,
      creds.kuroBbsDevCode,
      targetUid || creds.kuroBbsUid
    )
    if (!resolvedRes.role) {
      return {
        success: false,
        message:
          resolvedRes.error || '未能获取库街区绑定的鸣潮角色，请重新登录库街区或先添加 UID。',
        importedEchoes: [],
        importedBuilds: {}
      }
    }
    const { roleId: uid, serverId, roleName } = resolvedRes.role

    try {
      // 1. 尝试换取 b-at (accessToken)
      const bat = await this.requestBoxAccessToken(
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        uid,
        serverId
      )
      const baseForm = new URLSearchParams({
        gameId: '3',
        serverId,
        roleId: uid
      })

      // 2. 触发服务端最新数据刷新（忽略偶发冷却提示）
      await this.postKuroApi(
        '/aki/roleBox/akiBox/refreshData',
        baseForm,
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        bat,
        10000
      ).catch(() => undefined)

      // 3. 拉取共鸣者列表
      const listRes = await this.postKuroApi<unknown>(
        '/aki/roleBox/akiBox/roleData',
        baseForm,
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        bat,
        15000
      )

      if (!listRes.ok) {
        return {
          success: false,
          uid,
          roleName,
          message: classifyKuroApiError(undefined, undefined, listRes.httpStatus),
          importedEchoes: [],
          importedBuilds: {}
        }
      }

      if (listRes.code !== 200 || !listRes.data) {
        return {
          success: false,
          uid,
          roleName,
          message: classifyKuroApiError(listRes.code, listRes.msg),
          importedEchoes: [],
          importedBuilds: {}
        }
      }

      const dataObj = parseJsonField<{ roleList?: Record<string, unknown>[] }>(listRes.data)
      const rawRoles = Array.isArray(dataObj?.roleList) ? dataObj.roleList : []

      // 4. 对已拥有且练度较高的前 12 位共鸣者拉取 getRoleDetail 获取完整 5 枚声骸副词条
      const sortedRoles = [...rawRoles]
        .sort((a, b) => Number(b.level ?? 0) - Number(a.level ?? 0))
        .slice(0, 12)

      const enrichedRoles: Record<string, unknown>[] = []
      for (const role of sortedRoles) {
        const charId = String(role.roleId ?? role.id ?? '')
        if (!charId) {
          enrichedRoles.push(role)
          continue
        }
        try {
          const detailForm = new URLSearchParams({
            gameId: '3',
            serverId,
            roleId: uid,
            id: charId
          })
          const detailRes = await this.postKuroApi<unknown>(
            '/aki/roleBox/akiBox/getRoleDetail',
            detailForm,
            creds.kuroBbsToken,
            creds.kuroBbsDevCode,
            bat,
            12000
          )
          if (detailRes.ok && detailRes.code === 200 && detailRes.data) {
            const detailObj = parseJsonField<Record<string, unknown>>(detailRes.data)
            if (detailObj) {
              const nestedRole = detailObj.role as {
                roleName?: string
                level?: number
                chainUnlockNum?: number
              } | undefined
              enrichedRoles.push({
                ...role,
                ...detailObj,
                roleName: nestedRole?.roleName ?? role.roleName,
                level: nestedRole?.level ?? role.level,
                chainUnlockNum: nestedRole?.chainUnlockNum ?? role.chainUnlockNum
              })
              continue
            }
          }
        } catch {
          // fallback to summary role item
        }
        enrichedRoles.push(role)
      }

      // 保留超出前 12 位的已拥有角色基础信息（用于图鉴点亮）
      const remainingRoles = [...rawRoles]
        .sort((a, b) => Number(b.level ?? 0) - Number(a.level ?? 0))
        .slice(12)
      const parsed = this.parseKuroPayload({ roleList: [...enrichedRoles, ...remainingRoles] })
      this.vault.markSynced(uid)
      return {
        ...parsed,
        uid,
        roleName
      }
    } catch (err) {
      return {
        success: false,
        uid,
        roleName,
        message: classifyKuroFetchError(err, '库街区面板同步'),
        importedEchoes: [],
        importedBuilds: {}
      }
    }
  }

  /**
   * 通用解析器：将库街区 roleData / roleDetail JSON 或兼容的第三方声骸 JSON 转换为本地 EchoItem + ResonatorBuild
   */
  parseKuroPayload(payload: unknown): KuroSyncResult {
    const importedEchoes: EchoItem[] = []
    const importedBuilds: Record<string, ResonatorBuild> = {}
    const syncedResonators: SyncedResonatorSummary[] = []

    const parsedPayload = parseJsonField<unknown>(payload) ?? payload
    const root = (parsedPayload && typeof parsedPayload === 'object' ? parsedPayload : {}) as Record<
      string,
      unknown
    >
    const unwrappedData = parseJsonField<Record<string, unknown>>(root.data)
    const effectiveRoot =
      unwrappedData && (Array.isArray(unwrappedData.roleList) || Array.isArray(unwrappedData.roles))
        ? unwrappedData
        : root

    const roleList = Array.isArray(effectiveRoot?.roleList)
      ? (effectiveRoot.roleList as Record<string, unknown>[])
      : Array.isArray(effectiveRoot?.roles)
        ? (effectiveRoot.roles as Record<string, unknown>[])
        : Array.isArray(parsedPayload)
          ? (parsedPayload as Record<string, unknown>[])
          : effectiveRoot?.roleName || (effectiveRoot?.role as { roleName?: string } | undefined)?.roleName
            ? [effectiveRoot]
            : []

    if (roleList.length === 0) {
      return {
        success: false,
        message: '未在 JSON 中检测到有效的角色面板列表（需要 roleList / roles 或单角色结构）。',
        importedEchoes: [],
        importedBuilds: {},
        syncedResonators: []
      }
    }

    let seq = 1
    for (const role of roleList) {
      if (!role || typeof role !== 'object') continue
      const nestedRole = (role.role && typeof role.role === 'object'
        ? role.role
        : undefined) as Record<string, unknown> | undefined
      const roleName = String(nestedRole?.roleName ?? role.roleName ?? role.name ?? '').trim()
      if (!roleName) continue
      const level = toFiniteNumber(nestedRole?.level ?? role.level, 90)
      const chain = toFiniteNumber(nestedRole?.chainUnlockNum ?? role.chainUnlockNum ?? role.resonanceChain, 0)
      const meta = matchResonatorByName(roleName)
      // 未收录角色不污染图鉴首位角色（卡提希娅），但保留在 syncedResonators 中避免静默丢失
      if (!meta) {
        syncedResonators.push({
          id: `kuro_unknown_${normalizeRoleNameForMatch(roleName) || seq++}`,
          name: roleName,
          level,
          chain,
          element: 'spectro'
        })
        continue
      }

      const phantomData = parseJsonField<Record<string, unknown>>(role.phantomData)
      const rawPhantom = phantomData?.equipPhantomList ?? role.echoes ?? []
      const echoArr = Array.isArray(rawPhantom) ? rawPhantom : []

      const slotIds: (string | null)[] = [null, null, null, null, null]

      echoArr.slice(0, 5).forEach((rawEchoUnknown, idx) => {
        if (!rawEchoUnknown || typeof rawEchoUnknown !== 'object') return
        const rawEcho = rawEchoUnknown as Record<string, unknown>
        const phantomProp =
          (rawEcho.phantomProp && typeof rawEcho.phantomProp === 'object'
            ? (rawEcho.phantomProp as Record<string, unknown>)
            : rawEcho)
        const costRaw = toFiniteNumber(phantomProp.cost ?? rawEcho.cost, idx === 0 ? 4 : idx <= 2 ? 3 : 1)
        const cost: EchoCost = costRaw === 4 ? 4 : costRaw === 3 ? 3 : 1

        const mainProps = Array.isArray(rawEcho.mainProps)
          ? (rawEcho.mainProps as { attributeName?: string; attributeValue?: string | number }[])
          : []
        const firstMain = mainProps[0]
        const mainName = String(firstMain?.attributeName ?? rawEcho.mainStatName ?? '暴击').trim()
        const mainValNum = toFiniteNumber(firstMain?.attributeValue ?? rawEcho.mainStatValue, 22)
        const mainStatKey: MainStatKey = STAT_LABEL_TO_MAINSTAT[mainName] ?? 'crit_rate'

        const rawSubs = Array.isArray(rawEcho.subProps)
          ? (rawEcho.subProps as { attributeName?: string; attributeValue?: string | number }[])
          : Array.isArray(rawEcho.substats)
            ? (rawEcho.substats as {
                key?: string
                attributeName?: string
                value?: number | string
                attributeValue?: string | number
              }[])
            : []

        const substats: EchoSubstat[] = []
        for (const s of rawSubs) {
          if (!s || typeof s !== 'object') continue
          const valRaw = String(
            (s as { attributeValue?: string | number }).attributeValue ??
              (s as { value?: number | string }).value ??
              '0'
          ).trim()
          const isPercent = valRaw.includes('%')
          const num = toFiniteNumber(valRaw, 0)
          if (!Number.isFinite(num) || num <= 0) continue

          let key = (s as { key?: SubstatKey }).key
          if (!key) {
            const label = String((s as { attributeName?: string }).attributeName ?? '').trim()
            if (label === '攻击' && isPercent) key = 'atk_pct'
            else if (label === '生命' && isPercent) key = 'hp_pct'
            else if (label === '防御' && isPercent) key = 'def_pct'
            else key = STAT_LABEL_TO_SUBSTAT[label]
          }
          if (key) {
            substats.push({ key, value: num })
          }
        }

        const fetterDetail = rawEcho.fetterDetail as { name?: string } | undefined
        const echoId = `kuro_${meta.id}_${Date.now()}_${seq++}`
        importedEchoes.push({
          id: echoId,
          name: String(phantomProp.name ?? rawEcho.name ?? `声骸 #${idx + 1}`).trim(),
          cost,
          level: toFiniteNumber(rawEcho.level, 25),
          sonataSet: String(
            fetterDetail?.name ?? rawEcho.sonataSet ?? meta.recommendedSets[0] ?? '愿戴荣光之旅'
          ).trim(),
          mainStatKey,
          mainStatValue: mainValNum,
          substats: substats.slice(0, 5),
          equippedBy: meta.id,
          slotIndex: idx
        })
        slotIds[idx] = echoId
      })

      const weaponData = parseJsonField<Record<string, unknown>>(role.weaponData)
      const weaponObj = weaponData?.weapon as { weaponName?: string } | undefined

      importedBuilds[meta.id] = {
        resonatorId: meta.id,
        level,
        resonanceChain: chain,
        weaponName: String(weaponObj?.weaponName ?? role.weaponName ?? meta.signatureWeapon ?? '千古洑流'),
        weaponLevel: toFiniteNumber(weaponData?.level, 90),
        weaponRank: toFiniteNumber(weaponData?.resonLevel, 1),
        equippedEchoIds: slotIds
      }

      syncedResonators.push({
        id: meta.id,
        name: meta.name,
        level,
        chain,
        element: meta.element
      })
    }

    return {
      success: true,
      message: `成功同步 ${Object.keys(importedBuilds).length} 位共鸣者与 ${importedEchoes.length} 枚声骸数据。`,
      importedEchoes,
      importedBuilds,
      syncedResonators,
      rawRoleCount: roleList.length
    }
  }

  /**
   * 同步库街区实时游戏数据小组件（结晶波片/联觉等级/活跃度/深塔进度）
   */
  async fetchWidgetSummary(targetUid?: string): Promise<{
    success: boolean
    message: string
    uid?: string
    widget?: KuroWidgetSummary
  }> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) {
      return {
        success: false,
        message: '尚未绑定库街区 Token。请点击「网页一键登录」自动提取并加密保存。'
      }
    }

    const resolvedRes = await this.resolveBoundRole(
      creds.kuroBbsToken,
      creds.kuroBbsDevCode,
      targetUid || creds.kuroBbsUid
    )
    if (!resolvedRes.role) {
      return {
        success: false,
        message: resolvedRes.error || '未获取到库街区绑定的鸣潮角色，请重新登录后重试。'
      }
    }
    const { roleId: uid, serverId } = resolvedRes.role

    try {
      const formBody = new URLSearchParams({
        gameId: '3',
        serverId,
        roleId: uid
      })
      // 1. 优先尝试小组件接口（移动端 ios/android 优先）
      const res = await this.postKuroApi<unknown>(
        '/gamer/widget/game3/getData',
        formBody,
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        undefined,
        15000,
        ['ios', 'android', 'h5']
      )

      if (res.ok && res.code === 200 && res.data) {
        const widget = this.parseWidgetPayload(res.data, uid, 'kuro-live')
        this.vault.markSynced(widget.uid || uid)
        return { success: true, uid: widget.uid || uid, message: '已同步库街区实时波片与账号总览', widget }
      }

      // 2. 小组件接口返回 10901（常见于网页端 Token）或其他非 200 时，自动降级到 roleBox/akiBox/baseData
      const bat = await this.requestBoxAccessToken(
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        uid,
        serverId
      )
      const baseRes = await this.postKuroApi<unknown>(
        '/aki/roleBox/akiBox/baseData',
        formBody,
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        bat,
        15000,
        ['h5', 'ios', 'android']
      )

      if (baseRes.ok && baseRes.code === 200 && baseRes.data) {
        const widget = this.parseWidgetPayload(baseRes.data, uid, 'kuro-live')
        this.vault.markSynced(widget.uid || uid)
        return { success: true, uid: widget.uid || uid, message: '已通过战绩通道同步账号总览与波片', widget }
      }

      if (!res.ok) {
        return { success: false, uid, message: classifyKuroApiError(undefined, undefined, res.httpStatus) }
      }
      return {
        success: false,
        uid,
        message: classifyKuroApiError(res.code, res.msg)
      }
    } catch (err) {
      return {
        success: false,
        uid,
        message: classifyKuroFetchError(err, '库街区总览同步')
      }
    }
  }

  parseWidgetPayload(
    payload: unknown,
    fallbackUid: string,
    source: KuroWidgetSummary['source'] = 'kuro-json'
  ): KuroWidgetSummary {
    const parsedTop = parseJsonField<Record<string, unknown>>(payload)
    if (!parsedTop || typeof parsedTop !== 'object') {
      throw new Error('无效的库街区总览 JSON 结构')
    }
    const unwrapped =
      parsedTop.data !== undefined ? parseJsonField<Record<string, unknown>>(parsedTop.data) : null
    const data = (unwrapped && typeof unwrapped === 'object' ? unwrapped : parsedTop) as Record<
      string,
      unknown
    >

    const energy = (data.energyData as { cur?: number; total?: number; refreshTimeStamp?: number } | null | undefined) ?? {}
    const storeEnergy = (data.storeEnergyData as { cur?: number; total?: number } | null | undefined) ?? {}
    const liveness = (data.livenessData as { cur?: number; total?: number } | null | undefined) ?? {}
    const tower = (data.towerData as { cur?: number; total?: number } | null | undefined) ?? {}

    const waveplatesCurrent = toFiniteNumber(
      energy.cur ?? data.energy ?? data.waveplatesCurrent,
      0
    )
    const waveplatesMax = toFiniteNumber(
      energy.total ?? data.maxEnergy ?? data.waveplatesMax,
      240
    )
    const missing = Math.max(0, waveplatesMax - waveplatesCurrent)

    let refreshAt: string
    const rawTs = toFiniteNumber(
      energy.refreshTimeStamp ?? data.energyRefreshTimeStamp ?? data.refreshTimeStamp,
      0
    )
    if (rawTs > 0) {
      const tsMs = rawTs > 1e12 ? rawTs : rawTs * 1000
      refreshAt = new Date(tsMs).toISOString()
    } else {
      refreshAt = new Date(Date.now() + missing * 6 * 60 * 1000).toISOString()
    }

    return {
      uid: String(data.roleId ?? data.uid ?? fallbackUid),
      roleName: String(data.roleName ?? data.name ?? '漂泊者'),
      serverName: String(data.serverName ?? '鸣潮国服'),
      unionLevel: toFiniteNumber(data.level ?? data.unionLevel, 0),
      dataBankLevel: toFiniteNumber(data.dataBankLevel ?? data.worldLevel, 0),
      waveplatesCurrent,
      waveplatesMax,
      waveplatesRefreshAt: refreshAt,
      crystalSolventCurrent: toFiniteNumber(
        storeEnergy.cur ?? data.storeEnergy ?? data.crystalSolventCurrent,
        0
      ),
      crystalSolventMax: toFiniteNumber(
        storeEnergy.total ?? data.storeEnergyLimit ?? data.crystalSolventMax,
        480
      ),
      dailyActivity: toFiniteNumber(
        liveness.cur ?? data.liveness ?? data.dailyActivity,
        0
      ),
      dailyActivityMax: toFiniteNumber(
        liveness.total ?? data.livenessMaxCount ?? data.dailyActivityMax,
        100
      ),
      towerStars: toFiniteNumber(tower.cur ?? data.towerStars, 0),
      towerStarsMax: toFiniteNumber(tower.total ?? data.towerStarsMax, 30),
      source,
      syncedAt: new Date().toISOString()
    }
  }
}
