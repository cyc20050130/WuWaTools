pub mod backup_sync;
pub mod catalog;
pub mod echo_ocr;
pub mod game_gacha;
pub mod kuro_bbs;
pub mod updater;

use crate::models::{ConnectorDescriptor, ServerRegion};

fn desc(
    id: &str,
    kind: &str,
    name: &str,
    description: &str,
    regions: &[ServerRegion],
    read_only: bool,
    capabilities: &[&str],
) -> ConnectorDescriptor {
    ConnectorDescriptor {
        id: id.into(),
        kind: kind.into(),
        name: name.into(),
        description: description.into(),
        regions: regions.to_vec(),
        read_only,
        capabilities: capabilities.iter().map(|s| (*s).into()).collect(),
    }
}

/// Lists all built-in data connectors exposed to the renderer UI.
pub fn list_connector_descriptors() -> Vec<ConnectorDescriptor> {
    let both = &[ServerRegion::Cn, ServerRegion::Global];
    vec![
        desc("local-game-reader", "local-game", "本地游戏信息读取器",
            "只读探测国服/国际服鸣潮安装路径、解析 Client.log 唤取链接及本地环境元数据",
            both, true, &["detect-install-paths", "extract-client-log-url", "read-game-metadata", "parse-graphics-ini", "scan-screenshots-readonly"]),
        desc("kuro-gacha-api", "gacha-api", "官方唤取记录拉取器",
            "支持国服 (aki-game2.com) 与国际服 (aki-game2.net) 全部 7 个唤取卡池拉取",
            both, true, &["fetch-all-banners", "cn-global-dual-routing"]),
        desc("kuro-bbs-sync", "kuro-bbs", "库街区面板同步适配器",
            "支持加密托管 Token 同步库街区角色练度与声骸配置及离线 JSON 导入",
            &[ServerRegion::Cn], true, &["token-vault-auth", "webview-token-capture", "widget-waveplate-sync", "role-build-sync", "echo-panel-parse", "offline-json-fallback"]),
        desc("universal-io", "universal-io", "全格式跨工具互通连接器",
            "支持剪贴板监听及 JSON / WWGF / UIGF v4 / CSV 拖放导入与无损导出",
            both, false, &["clipboard-watch", "parse-wwgf", "parse-uigf-v4", "parse-csv", "export-all"]),
    ]
}
