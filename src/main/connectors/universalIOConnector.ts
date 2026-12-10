import type { BannerType, GachaRecord, ServerRegion, UidProfile } from '../../shared/types/domain'
import { stripBom } from './http'
import type { ConnectorDescriptor, DataConnector } from './types'

export type ExportFormat = 'json' | 'wwgf' | 'uigf_v4' | 'csv'

export interface ParsedImportPayload {
  format: ExportFormat
  uid?: string
  region?: ServerRegion
  records: GachaRecord[]
}

const BANNER_MATCHERS: [RegExp, BannerType][] = [
  [/角色活动|featured resonator|character event/i, '1'],
  [/武器活动|featured weapon|weapon event/i, '2'],
  [/角色常驻|standard resonator|standard character/i, '3'],
  [/武器常驻|standard weapon/i, '4'],
  [/新手自选|beginner's choice|choice/i, '6'],
  [/新手|novice|beginner/i, '5'],
  [/定向|giveback/i, '7']
]

function normalizeBannerType(raw: unknown): BannerType {
  const s = String(raw ?? '1').trim()
  if (/^[1-7]$/.test(s)) return s as BannerType
  for (const [re, code] of BANNER_MATCHERS) if (re.test(s)) return code
  return '1'
}

/** RFC-4180 CSV 单行拆分（正确处理引号内逗号与双引号转义） */
function parseCsvRow(line: string): string[] {
  const cols: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { cols.push(cur.trim()); cur = '' }
    else cur += ch
  }
  cols.push(cur.trim())
  return cols
}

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
    const trimmed = stripBom(rawText).trim()
    if (!trimmed) throw new Error('导入内容为空，请选择有效的记录文件。')
    if (fileName?.toLowerCase().endsWith('.csv') || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
      return this.parseCsv(trimmed)
    }

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      throw new Error('JSON 文件格式损坏或无法解析，请确认文件完整后重试。')
    }

    if (
      parsed.info &&
      typeof parsed.info === 'object' &&
      ('wuwa' in parsed || String((parsed.info as { version?: string }).version ?? '').toLowerCase().startsWith('v4'))
    ) {
      const buckets = (parsed.wuwa ?? parsed.list) as unknown
      if (Array.isArray(buckets) && buckets.length > 0) {
        const first = buckets[0] as { uid?: string; list?: Record<string, unknown>[] }
        const list = Array.isArray(first.list) ? first.list : (buckets as Record<string, unknown>[])
        return { format: 'uigf_v4', uid: first.uid ? String(first.uid) : undefined, records: this.mapRecords(list, 'uigf') }
      }
    }

    if (parsed.info && typeof parsed.info === 'object' && Array.isArray(parsed.list)) {
      const info = parsed.info as { uid?: string; region?: string }
      return {
        format: 'wwgf',
        uid: info.uid ? String(info.uid) : undefined,
        region: info.region === 'global' ? 'global' : 'cn',
        records: this.mapRecords(parsed.list as Record<string, unknown>[], 'wwgf')
      }
    }

    if (Array.isArray(parsed.records)) {
      return {
        format: 'json',
        uid: typeof parsed.uid === 'string' ? parsed.uid : undefined,
        region: parsed.region === 'global' ? 'global' : 'cn',
        records: this.mapRecords(parsed.records as Record<string, unknown>[], 'json')
      }
    }

    if (Array.isArray(parsed)) {
      return { format: 'json', records: this.mapRecords(parsed as Record<string, unknown>[], 'json') }
    }

    throw new Error('未能识别该文件格式。支持原生 JSON、WWGF、UIGF v4 或 CSV。')
  }

  private mapRecords(list: Record<string, unknown>[], prefix: string): GachaRecord[] {
    const seenIds = new Set<string>()
    const out: GachaRecord[] = []
    const stamp = Date.now()
    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      if (!item || typeof item !== 'object') continue
      const explicitId = item.id != null ? String(item.id).trim() : ''
      if (explicitId) {
        if (seenIds.has(explicitId)) continue
        seenIds.add(explicitId)
      }
      const q = Number(item.qualityLevel ?? item.rank_type ?? item.rarity ?? 3)
      out.push({
        id: explicitId || `${prefix}_${stamp}_${i}`,
        cardPoolType: normalizeBannerType(item.cardPoolType ?? item.gacha_type ?? item.pool),
        resourceId: Number(item.resourceId ?? item.item_id ?? 0) || 0,
        qualityLevel: (q === 5 ? 5 : q === 4 ? 4 : 3) as 3 | 4 | 5,
        resourceType: /角色|resonator|character|共鳴者|共鸣者/i.test(String(item.resourceType ?? item.item_type ?? ''))
          ? '角色'
          : '武器',
        name: String(item.name ?? '未知目标').trim(),
        count: Number(item.count ?? 1) || 1,
        time: String(item.time ?? new Date().toISOString().replace('T', ' ').slice(0, 19)).trim()
      })
    }
    return out
  }

  private parseCsv(csvText: string): ParsedImportPayload {
    const lines = stripBom(csvText).split(/\r?\n/).filter((l) => l.trim().length > 0)
    if (lines.length < 2) throw new Error('CSV 文件缺少有效数据行，请确认包含表头与至少一条抽卡记录。')
    const headers = parseCsvRow(lines[0])
    const rows: Record<string, unknown>[] = []
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvRow(lines[i])
      const r: Record<string, string> = {}
      headers.forEach((h, idx) => { r[h] = cols[idx] ?? '' })
      rows.push({
        id: r.id,
        cardPoolType: r.cardPoolType || r['卡池'] || '1',
        resourceId: r.resourceId || 0,
        qualityLevel: r.qualityLevel || r.rarity || r['星级'] || 3,
        resourceType: r.resourceType || r['类型'] || '',
        name: r.name || r['名称'] || '未知',
        count: r.count || 1,
        time: r.time || r['时间'] || ''
      })
    }
    return { format: 'csv', records: this.mapRecords(rows, 'csv') }
  }

  serializeExport(profile: UidProfile, format: ExportFormat): { content: string; extension: string } {
    const ts = Math.floor(Date.now() / 1000)
    if (format === 'wwgf') {
      return {
        extension: 'json',
        content: JSON.stringify(
          {
            info: {
              uid: profile.uid,
              lang: 'zh-cn',
              export_timestamp: ts,
              export_app: 'WuWaTools // 鸣潮工坊',
              export_app_version: '0.9.0-beta',
              wwgf_version: 'v0.1b',
              region: profile.region
            },
            list: profile.records.map(({ cardPoolType, resourceId, qualityLevel, resourceType, name, count, time }) => ({
              cardPoolType, resourceId, qualityLevel, resourceType, name, count, time
            }))
          },
          null,
          2
        )
      }
    }
    if (format === 'uigf_v4') {
      return {
        extension: 'json',
        content: JSON.stringify(
          {
            info: { export_timestamp: ts, export_app: 'WuWaTools', export_app_version: '0.9.0-beta', version: 'v4.0' },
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
          },
          null,
          2
        )
      }
    }
    if (format === 'csv') {
      const q = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`
      const header = 'id,cardPoolType,name,resourceType,qualityLevel,count,time'
      const rows = profile.records.map((r) =>
        [q(r.id), r.cardPoolType, q(r.name), r.resourceType, r.qualityLevel, r.count, q(r.time)].join(',')
      )
      return { content: '\uFEFF' + [header, ...rows].join('\n'), extension: 'csv' }
    }
    return { content: JSON.stringify(profile, null, 2), extension: 'json' }
  }
}
