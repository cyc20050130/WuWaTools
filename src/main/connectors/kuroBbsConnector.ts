import { getResonatorByName } from '../../shared/data/wuwaCatalog'
import type {
  EchoCost,
  EchoItem,
  EchoSubstat,
  KuroBbsStatus,
  KuroWidgetSummary,
  MainStatKey,
  ResonatorBuild,
  SubstatKey
} from '../../shared/types/domain'
import type { CredentialVault } from '../storage/credentialVault'
import type { ConnectorDescriptor, DataConnector } from './types'

const KURO_API_BASE = 'https://api.kurobbs.com'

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
  importedEchoes: EchoItem[]
  importedBuilds: Record<string, ResonatorBuild>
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

  constructor(private readonly vault: CredentialVault) {}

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

  private buildHeaders(token: string, devCode?: string, bat?: string): Record<string, string> {
    return {
      source: 'android',
      token,
      devCode: devCode || 'SOLIS-TERMINAL-WIN',
      ...(bat ? { 'b-at': bat } : {}),
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'User-Agent': 'okhttp/3.11.0'
    }
  }

  /**
   * 通过 /user/role/findRoleList 自动解析账号绑定的鸣潮角色 roleId 与真实 serverId（兼容官服与 B 服）
   */
  private async resolveBoundRole(
    token: string,
    devCode: string | undefined,
    preferredUid?: string
  ): Promise<{ roleId: string; serverId: string } | null> {
    const defaultServerId = '76402e5b20be2c39f095a152090afddc'
    try {
      const form = new URLSearchParams({ gameId: '3' })
      const resp = await fetch(`${KURO_API_BASE}/user/role/findRoleList`, {
        method: 'POST',
        headers: this.buildHeaders(token, devCode),
        body: form.toString(),
        signal: AbortSignal.timeout(12000)
      })
      if (resp.ok) {
        const json = (await resp.json()) as {
          code?: number
          data?: { roleId?: string; serverId?: string }[]
        }
        if (json.code === 200 && Array.isArray(json.data) && json.data.length > 0) {
          const matched = preferredUid
            ? json.data.find((r) => String(r.roleId) === preferredUid) ?? json.data[0]
            : json.data[0]
          if (matched?.roleId) {
            return {
              roleId: String(matched.roleId),
              serverId: String(matched.serverId || defaultServerId)
            }
          }
        }
      }
    } catch {
      // fallback below
    }
    if (preferredUid) {
      return { roleId: preferredUid, serverId: defaultServerId }
    }
    return null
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
      const resp = await fetch(`${KURO_API_BASE}/aki/roleBox/requestToken`, {
        method: 'POST',
        headers: this.buildHeaders(token, devCode),
        body: formBody.toString(),
        signal: AbortSignal.timeout(12000)
      })
      if (!resp.ok) return undefined
      const json = (await resp.json()) as { code?: number; data?: { accessToken?: string } }
      return json.code === 200 ? json.data?.accessToken : undefined
    } catch {
      return undefined
    }
  }

  /**
   * 完整调用库街区真实接口链：requestToken -> refreshData -> roleData -> getRoleDetail（获取角色及全部 5 槽位声骸）
   */
  async syncResonators(targetUid?: string): Promise<KuroSyncResult> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) {
      return {
        success: false,
        message: '未配置库街区 Token。请点击「盘古联动 → 内嵌网页一键登录提取 Token」。',
        importedEchoes: [],
        importedBuilds: {}
      }
    }

    const resolved = await this.resolveBoundRole(
      creds.kuroBbsToken,
      creds.kuroBbsDevCode,
      targetUid || creds.kuroBbsUid
    )
    if (!resolved) {
      return {
        success: false,
        message: '请先在左上角添加你的真实 UID，或确保库街区账号已绑定鸣潮角色。',
        importedEchoes: [],
        importedBuilds: {}
      }
    }
    const { roleId: uid, serverId } = resolved

    try {
      // 1. 尝试换取 b-at (accessToken)
      const bat = await this.requestBoxAccessToken(
        creds.kuroBbsToken,
        creds.kuroBbsDevCode,
        uid,
        serverId
      )
      const headers = this.buildHeaders(creds.kuroBbsToken, creds.kuroBbsDevCode, bat)
      const baseForm = new URLSearchParams({
        gameId: '3',
        serverId,
        roleId: uid
      })

      // 2. 触发服务端最新数据刷新（忽略偶发冷却提示）
      await fetch(`${KURO_API_BASE}/aki/roleBox/akiBox/refreshData`, {
        method: 'POST',
        headers,
        body: baseForm.toString(),
        signal: AbortSignal.timeout(12000)
      }).catch(() => undefined)

      // 3. 拉取共鸣者列表
      const listResp = await fetch(`${KURO_API_BASE}/aki/roleBox/akiBox/roleData`, {
        method: 'POST',
        headers,
        body: baseForm.toString(),
        signal: AbortSignal.timeout(15000)
      })

      if (!listResp.ok) {
        return {
          success: false,
          message: classifyKuroApiError(undefined, undefined, listResp.status),
          importedEchoes: [],
          importedBuilds: {}
        }
      }

      const listJson = (await listResp.json()) as {
        code?: number
        msg?: string
        data?: string | { roleList?: Record<string, unknown>[] }
      }
      if (listJson.code !== 200 || !listJson.data) {
        return {
          success: false,
          message: classifyKuroApiError(listJson.code, listJson.msg),
          importedEchoes: [],
          importedBuilds: {}
        }
      }

      const dataObj = (
        typeof listJson.data === 'string' ? JSON.parse(listJson.data) : listJson.data
      ) as { roleList?: Record<string, unknown>[] }
      const rawRoles = Array.isArray(dataObj?.roleList) ? dataObj.roleList : []

      // 4. 对已拥有且练度较高的前 12 位共鸣者并发/节流拉取 getRoleDetail 获取完整 5 枚声骸副词条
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
          const detailResp = await fetch(`${KURO_API_BASE}/aki/roleBox/akiBox/getRoleDetail`, {
            method: 'POST',
            headers,
            body: detailForm.toString(),
            signal: AbortSignal.timeout(12000)
          })
          if (detailResp.ok) {
            const detailJson = (await detailResp.json()) as { code?: number; data?: string | Record<string, unknown> }
            if (detailJson.code === 200 && detailJson.data) {
              const detailObj = (
                typeof detailJson.data === 'string' ? JSON.parse(detailJson.data) : detailJson.data
              ) as Record<string, unknown>
              enrichedRoles.push({
                ...role,
                ...detailObj,
                roleName:
                  (detailObj.role as { roleName?: string } | undefined)?.roleName ??
                  role.roleName,
                level:
                  (detailObj.role as { level?: number } | undefined)?.level ?? role.level,
                chainUnlockNum:
                  (detailObj.role as { chainUnlockNum?: number } | undefined)?.chainUnlockNum ??
                  role.chainUnlockNum
              })
              continue
            }
          }
        } catch {
          // fallback to summary role item
        }
        enrichedRoles.push(role)
      }

      const parsed = this.parseKuroPayload({ roleList: enrichedRoles })
      this.vault.markSynced(uid)
      return parsed
    } catch (err) {
      return {
        success: false,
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

    const root = payload as Record<string, unknown>
    const roleList = Array.isArray(root?.roleList)
      ? (root.roleList as Record<string, unknown>[])
      : Array.isArray(root?.roles)
        ? (root.roles as Record<string, unknown>[])
        : Array.isArray(payload)
          ? (payload as Record<string, unknown>[])
          : root?.roleName
            ? [root]
            : []

    if (roleList.length === 0) {
      return {
        success: false,
        message: '未在 JSON 中检测到有效的角色面板列表（需要 roleList / roles 或单角色结构）。',
        importedEchoes: [],
        importedBuilds: {}
      }
    }

    let seq = 1
    for (const role of roleList) {
      const roleName = String(role.roleName ?? role.name ?? '').trim()
      if (!roleName) continue
      const meta = getResonatorByName(roleName)
      // 避免未收录角色覆盖并污染图鉴首位角色（卡提希娅）
      if (!meta) continue
      const rawPhantom =
        (role.phantomData as Record<string, unknown> | undefined)?.equipPhantomList ??
        role.echoes ??
        []
      const echoArr = Array.isArray(rawPhantom) ? (rawPhantom as Record<string, unknown>[]) : []

      const slotIds: (string | null)[] = [null, null, null, null, null]

      echoArr.slice(0, 5).forEach((rawEcho, idx) => {
        if (!rawEcho) return
        const phantomProp = (rawEcho.phantomProp as Record<string, unknown> | undefined) ?? rawEcho
        const costRaw = Number(phantomProp.cost ?? rawEcho.cost ?? (idx === 0 ? 4 : idx <= 2 ? 3 : 1))
        const cost: EchoCost = costRaw === 4 ? 4 : costRaw === 3 ? 3 : 1

        const mainProps = Array.isArray(rawEcho.mainProps)
          ? (rawEcho.mainProps as { attributeName?: string; attributeValue?: string }[])
          : []
        const firstMain = mainProps[0]
        const mainName = String(firstMain?.attributeName ?? rawEcho.mainStatName ?? '暴击')
        const mainValNum = parseFloat(String(firstMain?.attributeValue ?? rawEcho.mainStatValue ?? '22'))
        const mainStatKey: MainStatKey = STAT_LABEL_TO_MAINSTAT[mainName] ?? 'crit_rate'

        const rawSubs = Array.isArray(rawEcho.subProps)
          ? (rawEcho.subProps as { attributeName?: string; attributeValue?: string }[])
          : Array.isArray(rawEcho.substats)
            ? (rawEcho.substats as { key?: string; attributeName?: string; value?: number; attributeValue?: string }[])
            : []

        const substats: EchoSubstat[] = []
        for (const s of rawSubs) {
          const valRaw = String((s as { attributeValue?: string }).attributeValue ?? (s as { value?: number }).value ?? '0')
          const isPercent = valRaw.includes('%')
          const num = parseFloat(valRaw.replace('%', ''))
          if (!Number.isFinite(num) || num <= 0) continue

          let key = (s as { key?: SubstatKey }).key
          if (!key) {
            const label = String((s as { attributeName?: string }).attributeName ?? '')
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
          name: String(phantomProp.name ?? rawEcho.name ?? `声骸 #${idx + 1}`),
          cost,
          level: Number(rawEcho.level ?? 25),
          sonataSet: String(fetterDetail?.name ?? rawEcho.sonataSet ?? meta.recommendedSets[0] ?? '愿戴荣光之旅'),
          mainStatKey,
          mainStatValue: Number.isFinite(mainValNum) ? mainValNum : 22,
          substats: substats.slice(0, 5),
          equippedBy: meta.id,
          slotIndex: idx
        })
        slotIds[idx] = echoId
      })

      const weaponObj = (role.weaponData as Record<string, unknown> | undefined)?.weapon as
        | { weaponName?: string }
        | undefined

      importedBuilds[meta.id] = {
        resonatorId: meta.id,
        level: Number(role.level ?? 90),
        resonanceChain: Number(role.chainUnlockNum ?? role.resonanceChain ?? 0),
        weaponName: String(weaponObj?.weaponName ?? role.weaponName ?? meta.signatureWeapon ?? '千古洑流'),
        weaponLevel: Number((role.weaponData as { level?: number } | undefined)?.level ?? 90),
        weaponRank: Number((role.weaponData as { resonLevel?: number } | undefined)?.resonLevel ?? 1),
        equippedEchoIds: slotIds
      }
    }

    return {
      success: true,
      message: `成功解析 ${Object.keys(importedBuilds).length} 位共鸣者与 ${importedEchoes.length} 枚声骸数据。`,
      importedEchoes,
      importedBuilds,
      rawRoleCount: roleList.length
    }
  }

  /**
   * 同步库街区实时游戏数据小组件（结晶波片/联觉等级/活跃度/深塔进度）
   */
  async fetchWidgetSummary(targetUid?: string): Promise<{
    success: boolean
    message: string
    widget?: KuroWidgetSummary
  }> {
    const creds = this.vault.getKuroCredentials()
    if (!creds.kuroBbsToken) {
      return {
        success: false,
        message: '尚未绑定库街区 Token。请点击「内嵌网页一键登录提取 Token」。'
      }
    }

    const resolved = await this.resolveBoundRole(
      creds.kuroBbsToken,
      creds.kuroBbsDevCode,
      targetUid || creds.kuroBbsUid
    )
    if (!resolved) {
      return {
        success: false,
        message: '未获取到目标 UID，请先在左上角添加你的 UID 后重试。'
      }
    }
    const { roleId: uid, serverId } = resolved

    try {
      const formBody = new URLSearchParams({
        gameId: '3',
        serverId,
        roleId: uid
      })
      const resp = await fetch(`${KURO_API_BASE}/gamer/widget/game3/getData`, {
        method: 'POST',
        headers: this.buildHeaders(creds.kuroBbsToken, creds.kuroBbsDevCode),
        body: formBody.toString(),
        signal: AbortSignal.timeout(15000)
      })

      if (!resp.ok) {
        return { success: false, message: classifyKuroApiError(undefined, undefined, resp.status) }
      }

      const json = (await resp.json()) as { code?: number; msg?: string; data?: unknown }
      if (json.code !== 200 || !json.data) {
        return {
          success: false,
          message: classifyKuroApiError(json.code, json.msg)
        }
      }

      const widget = this.parseWidgetPayload(json.data, uid, 'kuro-live')
      this.vault.markSynced(uid)
      return { success: true, message: '已同步库街区实时波片与账号总览', widget }
    } catch (err) {
      return {
        success: false,
        message: classifyKuroFetchError(err, '库街区总览同步')
      }
    }
  }

  parseWidgetPayload(
    payload: unknown,
    fallbackUid: string,
    source: KuroWidgetSummary['source'] = 'kuro-json'
  ): KuroWidgetSummary {
    const data = (
      typeof payload === 'string' ? JSON.parse(payload.replace(/^\uFEFF/, '').trim()) : payload
    ) as Record<string, unknown>
    const energy = (data.energyData as { cur?: number; total?: number; refreshTimeStamp?: number } | undefined) ?? {}
    const storeEnergy = (data.storeEnergyData as { cur?: number; total?: number } | undefined) ?? {}
    const liveness = (data.livenessData as { cur?: number; total?: number } | undefined) ?? {}
    const tower = (data.towerData as { cur?: number; total?: number } | undefined) ?? {}

    const waveplatesCurrent = Number(energy.cur ?? data.waveplatesCurrent ?? 168)
    const waveplatesMax = Number(energy.total ?? data.waveplatesMax ?? 240)
    const missing = Math.max(0, waveplatesMax - waveplatesCurrent)
    const refreshAt = energy.refreshTimeStamp
      ? new Date(Number(energy.refreshTimeStamp) * 1000).toISOString()
      : new Date(Date.now() + missing * 6 * 60 * 1000).toISOString()

    return {
      uid: String(data.roleId ?? data.uid ?? fallbackUid),
      roleName: String(data.roleName ?? '漂泊者'),
      serverName: String(data.serverName ?? '鸣潮国服'),
      unionLevel: Number(data.level ?? data.unionLevel ?? 80),
      dataBankLevel: Number(data.dataBankLevel ?? 24),
      waveplatesCurrent,
      waveplatesMax,
      waveplatesRefreshAt: refreshAt,
      crystalSolventCurrent: Number(storeEnergy.cur ?? data.crystalSolventCurrent ?? 260),
      crystalSolventMax: Number(storeEnergy.total ?? data.crystalSolventMax ?? 480),
      dailyActivity: Number(liveness.cur ?? data.dailyActivity ?? 100),
      dailyActivityMax: Number(liveness.total ?? data.dailyActivityMax ?? 100),
      towerStars: Number(tower.cur ?? data.towerStars ?? 30),
      towerStarsMax: Number(tower.total ?? data.towerStarsMax ?? 30),
      source,
      syncedAt: new Date().toISOString()
    }
  }
}
