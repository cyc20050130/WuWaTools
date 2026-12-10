import type { BannerType, GachaRecord, ServerRegion, UidProfile } from '../../shared/types/domain'
import type { ConnectorDescriptor, DataConnector } from './types'

export type ExportFormat = 'json' | 'wwgf' | 'uigf_v4' | 'csv'

export interface ParsedImportPayload {
  format: ExportFormat
  uid?: string
  region?: ServerRegion
  records: GachaRecord[]
}

function normalizeBannerType(raw: unknown): BannerType {
  const s = String(raw ?? '1').trim()
  if (['1', '2', '3', '4', '5', '6', '7'].includes(s)) return s as BannerType
  const lower = s.toLowerCase()
  if (s.includes('角色活动') || lower.includes('featured resonator') || lower.includes('character event')) return '1'
  if (s.includes('武器活动') || lower.includes('featured weapon') || lower.includes('weapon event')) return '2'
  if (s.includes('角色常驻') || lower.includes('standard resonator') || lower.includes('standard character')) return '3'
  if (s.includes('武器常驻') || lower.includes('standard weapon')) return '4'
  if (s.includes('新手自选') || lower.includes('beginner\'s choice') || lower.includes('choice')) return '6'
  if (s.includes('新手') || lower.includes('novice') || lower.includes('beginner')) return '5'
  if (s.includes('定向') || lower.includes('giveback')) return '7'
  return '1'
}

/**
 * RFC-4180 兼容 CSV 单行拆分（正确处理带引号字段内的逗号与双引号转义）
 */
function parseCsvRow(line: string): string[] {
  const cols: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cols.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cols.push(current.trim())
  return cols
}

/**
 * 通用多格式导入导出连接器
 * 完整支持：原生 JSON、WWGF (Wuthering Waves Gacha Format)、UIGF v4 与 CSV 双向互通
 */
export class UniversalIOConnector implements DataConnector {
  readonly descriptor: ConnectorDescriptor = {
    id: 'universal-io',
    kind: 'universal-io',
    name: '全格式跨工具互通连接器',
    description: '支持剪贴板监听及 JSON / WWGF / UIGF v4 / CSV 拖放导入与无损导出',
    regions: ['cn', 'global'],
    readOnly: false,
    capabilities: ['clipboard-watch', 'parse-wwgf', 'parse-uigf-v4', 'parse-csv', 'export-all']
  }

  parseImportText(rawText: string, fileName?: string): ParsedImportPayload {
    const trimmed = rawText.replace(/^\uFEFF/, '').trim()
    if (!trimmed) {
      throw new Error('导入内容为空，请选择有效的记录文件。')
    }

    if (fileName?.toLowerCase().endsWith('.csv') || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
      return this.parseCsv(trimmed)
    }

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      throw new Error('JSON 文件格式损坏或无法解析，请确认文件完整后重试。')
    }

    // 1. UIGF v4 格式 (info.version = "v4.0" / hk4e / nap / wuwa 扩展结构)
    if (
      parsed.info &&
      typeof parsed.info === 'object' &&
      ('wuwa' in parsed ||
        String((parsed.info as { version?: string }).version ?? '').toLowerCase().startsWith('v4'))
    ) {
      const wuwaBuckets = (parsed.wuwa ?? parsed.list) as unknown
      if (Array.isArray(wuwaBuckets) && wuwaBuckets.length > 0) {
        const firstAccount = wuwaBuckets[0] as { uid?: string; list?: Record<string, unknown>[] }
        const list = Array.isArray(firstAccount.list)
          ? firstAccount.list
          : (wuwaBuckets as Record<string, unknown>[])
        const uid = firstAccount.uid ? String(firstAccount.uid) : undefined
        return {
          format: 'uigf_v4',
          uid,
          records: this.mapGenericRecords(list, 'uigf')
        }
      }
    }

    // 2. WWGF 格式 (info.wwgf_version + list[])
    if (parsed.info && typeof parsed.info === 'object' && Array.isArray(parsed.list)) {
      const info = parsed.info as { uid?: string; region?: string }
      return {
        format: 'wwgf',
        uid: info.uid ? String(info.uid) : undefined,
        region: info.region === 'global' ? 'global' : 'cn',
        records: this.mapGenericRecords(parsed.list as Record<string, unknown>[], 'wwgf')
      }
    }

    // 3. 原生 Profile JSON 或裸数组
    if (Array.isArray(parsed.records)) {
      return {
        format: 'json',
        uid: typeof parsed.uid === 'string' ? parsed.uid : undefined,
        region: parsed.region === 'global' ? 'global' : 'cn',
        records: this.mapGenericRecords(parsed.records as Record<string, unknown>[], 'json')
      }
    }

    if (Array.isArray(parsed)) {
      return {
        format: 'json',
        records: this.mapGenericRecords(parsed as Record<string, unknown>[], 'json')
      }
    }

    throw new Error('未能识别该文件格式。支持原生 JSON、WWGF、UIGF v4 或 CSV。')
  }

  private mapGenericRecords(list: Record<string, unknown>[], prefix: string): GachaRecord[] {
    const seenExplicitIds = new Set<string>()
    const mapped: GachaRecord[] = []
    const stamp = Date.now()

    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx]
      if (!item || typeof item !== 'object') continue

      const explicitId = item.id !== undefined && item.id !== null ? String(item.id).trim() : ''
      if (explicitId) {
        if (seenExplicitIds.has(explicitId)) continue
        seenExplicitIds.add(explicitId)
      }

      const qualityRaw = Number(item.qualityLevel ?? item.rank_type ?? item.rarity ?? 3)
      const qualityLevel = (qualityRaw === 5 ? 5 : qualityRaw === 4 ? 4 : 3) as 3 | 4 | 5
      const rawType = String(item.resourceType ?? item.item_type ?? '武器')
      const resourceType: '角色' | '武器' =
        /角色|resonator|character|共鳴者|共鸣者/i.test(rawType) ? '角色' : '武器'

      mapped.push({
        id: explicitId || `${prefix}_${stamp}_${idx}`,
        cardPoolType: normalizeBannerType(item.cardPoolType ?? item.gacha_type ?? item.pool),
        resourceId: Number(item.resourceId ?? item.item_id ?? 0) || 0,
        qualityLevel,
        resourceType,
        name: String(item.name ?? '未知目标').trim(),
        count: Number(item.count ?? 1) || 1,
        time: String(item.time ?? new Date().toISOString().replace('T', ' ').slice(0, 19)).trim()
      })
    }

    return mapped
  }

  private parseCsv(csvText: string): ParsedImportPayload {
    const lines = csvText
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
    if (lines.length < 2) {
      throw new Error('CSV 文件缺少有效数据行，请确认包含表头与至少一条抽卡记录。')
    }
    const headers = parseCsvRow(lines[0])
    const records: GachaRecord[] = []
    const seenIds = new Set<string>()
    const stamp = Date.now()

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvRow(lines[i])
      const row: Record<string, string> = {}
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? ''
      })
      const explicitId = (row.id || '').trim()
      if (explicitId) {
        if (seenIds.has(explicitId)) continue
        seenIds.add(explicitId)
      }
      const q = Number(row.qualityLevel || row.rarity || row['星级'] || 3)
      const rawType = row.resourceType || row['类型'] || ''
      records.push({
        id: explicitId || `csv_${stamp}_${i}`,
        cardPoolType: normalizeBannerType(row.cardPoolType || row['卡池'] || '1'),
        resourceId: Number(row.resourceId || 0) || 0,
        qualityLevel: (q === 5 ? 5 : q === 4 ? 4 : 3) as 3 | 4 | 5,
        resourceType: /角色|resonator|character/i.test(rawType) ? '角色' : '武器',
        name: (row.name || row['名称'] || '未知').trim(),
        count: Number(row.count || 1) || 1,
        time: (row.time || row['时间'] || '').trim()
      })
    }

    return { format: 'csv', records }
  }

  serializeExport(profile: UidProfile, format: ExportFormat): { content: string; extension: string } {
    const timestamp = Math.floor(Date.now() / 1000)

    if (format === 'wwgf') {
      const payload = {
        info: {
          uid: profile.uid,
          lang: 'zh-cn',
          export_timestamp: timestamp,
          export_app: 'WuWaTools // 鸣潮工坊',
          export_app_version: '0.8.6-beta',
          wwgf_version: 'v0.1b',
          region: profile.region
        },
        list: profile.records.map((r) => ({
          cardPoolType: r.cardPoolType,
          resourceId: r.resourceId,
          qualityLevel: r.qualityLevel,
          resourceType: r.resourceType,
          name: r.name,
          count: r.count,
          time: r.time
        }))
      }
      return { content: JSON.stringify(payload, null, 2), extension: 'json' }
    }

    if (format === 'uigf_v4') {
      const payload = {
        info: {
          export_timestamp: timestamp,
          export_app: 'WuWaTools',
          export_app_version: '0.8.6-beta',
          version: 'v4.0'
        },
        wuwa: [
          {
            uid: profile.uid,
            timezone: profile.region === 'cn' ? 8 : 0,
            list: profile.records.map((r) => ({
              id: r.id,
              gacha_type: r.cardPoolType,
              item_id: String(r.resourceId),
              rank_type: String(r.qualityLevel),
              item_type: r.resourceType,
              name: r.name,
              count: String(r.count),
              time: r.time
            }))
          }
        ]
      }
      return { content: JSON.stringify(payload, null, 2), extension: 'json' }
    }

    if (format === 'csv') {
      const header = 'id,cardPoolType,name,resourceType,qualityLevel,count,time'
      const rows = profile.records.map((r) =>
        [
          r.id,
          r.cardPoolType,
          `"${r.name.replace(/"/g, '""')}"`,
          r.resourceType,
          r.qualityLevel,
          r.count,
          `"${r.time}"`
        ].join(',')
      )
      return { content: '\uFEFF' + [header, ...rows].join('\n'), extension: 'csv' }
    }

    return { content: JSON.stringify(profile, null, 2), extension: 'json' }
  }
}
