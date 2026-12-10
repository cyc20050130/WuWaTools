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

  async fetchByUrl(
    rawUrl: string,
    onProgress?: (ev: ImportProgressEvent) => void
  ): Promise<{ uid: string; region: ServerRegion; records: GachaRecord[] }> {
    const parsed = parseGachaRecordUrl(rawUrl)
    if (!parsed) {
      throw new Error('无效的鸣潮唤取链接：请确保包含 player_id、svr_id 与 record_id 参数。')
    }

    const collected: GachaRecord[] = []
    let seq = 1

    for (const bannerType of ALL_BANNERS) {
      const bannerName = BANNER_LABELS[bannerType]
      onProgress?.({
        stage: 'fetching',
        bannerName,
        fetchedCount: collected.length,
        message: `正在拉取【${bannerName}】记录...`
      })

      const body = {
        cardPoolId: parsed.cardPoolId,
        cardPoolType: Number(bannerType),
        languageCode: parsed.languageCode,
        playerId: parsed.playerId,
        recordId: parsed.recordId,
        serverId: parsed.svrId
      }

      const resp = await fetch(parsed.apiBase, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000)
      })

      if (!resp.ok) {
        throw new Error(`唤取接口 HTTP ${resp.status} (${bannerName})`)
      }

      const json = (await resp.json()) as KuroGachaApiResponse
      if (json.code !== 0) {
        throw new Error(json.message || `唤取接口返回错误码 ${json.code}，链接可能已过期。`)
      }

      const items = Array.isArray(json.data) ? json.data : []
      // 官方接口返回为新到旧，反转为旧到新以保持单抽顺序一致
      const chronological = [...items].reverse()
      for (const item of chronological) {
        collected.push({
          id: `api_${parsed.playerId}_${bannerType}_${Date.now()}_${seq++}`,
          cardPoolType: bannerType,
          resourceId: Number(item.resourceId) || 0,
          qualityLevel: (item.qualityLevel === 5 ? 5 : item.qualityLevel === 4 ? 4 : 3) as
            | 3
            | 4
            | 5,
          resourceType: /角色|resonator|character|共鳴者/i.test(String(item.resourceType ?? ''))
            ? '角色'
            : '武器',
          name: item.name,
          count: Number(item.count) || 1,
          time: item.time
        })
      }

      // 友好节流，避免频繁请求触发限流
      await sleep(220)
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
