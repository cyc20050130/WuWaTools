import { BANNER_LABELS } from '../../shared/data/wuwaCatalog'
import type {
  BannerType,
  GachaRecord,
  ImportProgressEvent,
  ServerRegion
} from '../../shared/types/domain'
import { parseGachaRecordUrl } from './localGameConnector'
import type { ConnectorDescriptor, DataConnector } from './types'

const ALL_BANNERS: BannerType[] = ['1', '2', '3', '4', '5', '6', '7']

interface KuroGachaApiItem {
  cardPoolType: string
  resourceId: number
  qualityLevel: number
  resourceType: string
  name: string
  count: number
  time: string
}

interface KuroGachaApiResponse {
  code: number
  message?: string
  data?: KuroGachaApiItem[]
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function classifyGachaFetchError(err: unknown, bannerName: string): Error {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message)) {
      return new Error(`拉取【${bannerName}】超时，请检查网络连接或代理设置后重试。`)
    }
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i.test(err.message)) {
      return new Error(`无法连接官方唤取服务器（${bannerName}），请检查网络或关闭异常代理后重试。`)
    }
    return err
  }
  return new Error(`拉取【${bannerName}】失败：${String(err)}`)
}

/**
 * 鸣潮官方唤取记录分页拉取连接器（国服 + 国际服双路由）
 */
export class GachaApiConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'kuro-gacha-api',
    kind: 'gacha-api',
    name: '官方唤取记录拉取器',
    description: '支持国服 (aki-game2.com) 与国际服 (aki-game2.net) 全部 7 个唤取卡池拉取',
    regions: ['cn', 'global'],
    readOnly: true,
    capabilities: ['fetch-all-banners', 'cn-global-dual-routing']
  }

  private async fetchBannerWithRetry(
    apiBase: string,
    body: Record<string, unknown>,
    bannerName: string
  ): Promise<KuroGachaApiResponse> {
    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch(apiBase, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000)
        })

        if (resp.status === 429) {
          if (attempt === 0) {
            await sleep(900)
            continue
          }
          throw new Error(`唤取服务器请求过于频繁（${bannerName}），请稍候 10 秒再重试。`)
        }

        if (resp.status >= 500 && attempt === 0) {
          await sleep(600)
          continue
        }

        if (!resp.ok) {
          throw new Error(`唤取服务器响应异常 HTTP ${resp.status}（${bannerName}），请稍后重试。`)
        }

        return (await resp.json()) as KuroGachaApiResponse
      } catch (err) {
        lastError = err
        const isTransient =
          err instanceof Error &&
          (err.name === 'TimeoutError' ||
            err.name === 'AbortError' ||
            /fetch failed|ECONNRESET|ETIMEDOUT/i.test(err.message))
        if (attempt === 0 && isTransient) {
          await sleep(600)
          continue
        }
        throw classifyGachaFetchError(err, bannerName)
      }
    }
    throw classifyGachaFetchError(lastError, bannerName)
  }

  async fetchByUrl(
    rawUrl: string,
    onProgress?: (ev: ImportProgressEvent) => void
  ): Promise<{ uid: string; region: ServerRegion; records: GachaRecord[] }> {
    const parsed = parseGachaRecordUrl(rawUrl)
    if (!parsed) {
      throw new Error(
        '唤取链接无效：未检测到完整的 player_id、svr_id 与 record_id 参数，请重新复制或扫描游戏日志。'
      )
    }

    const collected: GachaRecord[] = []
    let seq = 1
    const fetchStamp = Date.now()

    for (let idx = 0; idx < ALL_BANNERS.length; idx++) {
      const bannerType = ALL_BANNERS[idx]
      const bannerName = BANNER_LABELS[bannerType]
      onProgress?.({
        stage: 'fetching',
        bannerName,
        fetchedCount: collected.length,
        message: `正在拉取【${bannerName}】(${idx + 1}/${ALL_BANNERS.length})...`
      })

      const body = {
        cardPoolId: parsed.cardPoolId,
        cardPoolType: Number(bannerType),
        languageCode: parsed.languageCode,
        playerId: parsed.playerId,
        recordId: parsed.recordId,
        serverId: parsed.svrId
      }

      const json = await this.fetchBannerWithRetry(parsed.apiBase, body, bannerName)
      if (json.code !== 0) {
        if (json.code === -1 || /expire|invalid|token|auth|过期|失效/i.test(json.message ?? '')) {
          throw new Error(
            '唤取链接已过期或失效。请先在《鸣潮》游戏内重新打开「唤取 → 唤取记录」翻页后再重新扫描。'
          )
        }
        throw new Error(
          json.message
            ? `官方接口返回错误 (${json.code})：${json.message}`
            : `官方接口返回错误码 ${json.code}，请重新在游戏中打开唤取记录刷新链接。`
        )
      }

      const items = Array.isArray(json.data) ? json.data : []
      // 官方接口返回为新到旧，反转为旧到新以保持单抽顺序一致
      const chronological = [...items].reverse()
      for (const item of chronological) {
        collected.push({
          id: `api_${parsed.playerId}_${bannerType}_${fetchStamp}_${seq++}`,
          cardPoolType: bannerType,
          resourceId: Number(item.resourceId) || 0,
          qualityLevel: (item.qualityLevel === 5 ? 5 : item.qualityLevel === 4 ? 4 : 3) as
            | 3
            | 4
            | 5,
          resourceType: /角色|resonator|character|共鳴者|共鸣者/i.test(
            String(item.resourceType ?? '')
          )
            ? '角色'
            : '武器',
          name: String(item.name ?? '未知目标').trim(),
          count: Number(item.count) || 1,
          time: String(item.time ?? '').trim()
        })
      }

      // 友好节流，避免频繁请求触发限流
      if (idx < ALL_BANNERS.length - 1) {
        await sleep(200)
      }
    }

    onProgress?.({
      stage: 'merging',
      fetchedCount: collected.length,
      message: `拉取完成，共获取 ${collected.length} 条记录，正在去重合并...`
    })

    return {
      uid: parsed.playerId,
      region: parsed.region,
      records: collected
    }
  }
}
