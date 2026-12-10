import type { ServerRegion } from '../../shared/types/domain'

export type ConnectorKind = 'local-game' | 'gacha-api' | 'kuro-bbs' | 'universal-io'

export interface ConnectorDescriptor {
  id: string
  kind: ConnectorKind
  name: string
  description: string
  regions: ServerRegion[]
  readOnly: boolean
  capabilities: string[]
}

export interface DataConnector {
  readonly descriptor: ConnectorDescriptor
}

/**
 * 可扩展连接器注册表：统一管理本地游戏读取、官方接口、库街区与通用文件导入导出，
 * 为后续接入成就同步、截图自动整理、云·鸣潮登录窗口等插件能力提供清晰抽象。
 */
export class ConnectorRegistry {
  private readonly connectors = new Map<string, DataConnector>()

  register<T extends DataConnector>(connector: T): T {
    this.connectors.set(connector.descriptor.id, connector)
    return connector
  }

  listDescriptors(): ConnectorDescriptor[] {
    return Array.from(this.connectors.values()).map((c) => c.descriptor)
  }
}
