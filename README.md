# 鸣潮工坊 · 本地频率终端 (WuWa Tools `v1.2.0`)

面向《鸣潮》（Wuthering Waves）玩家的 **Windows 纯本地桌面端唤取记录分析、DP 抽卡概率规划与声骸评分终端**，基于 **Tauri v2 (Rust 原生后端) + React 19 / Tailwind CSS v4 / ECharts / WebGL** 构建，NSIS 安装包仅 **~8.75 MiB**（相比旧版 Electron 体积缩减 **91.7%**），全量数据默认 100% 本地落盘、零明文云端上传。

## 核心架构与特性

- **Tauri v2 + Rust 原生后端 (`src-tauri/`)**：
  - **超轻体积与毫秒级响应**：独立原生二进制 + Windows WebView2，内置 `Arc<UidProfile>` 写穿式内存缓存（100× 档案读取 `~0.01ms`）、原子 `.tmp` 替换落盘、12 份滚动快照回滚以及旧版数据一键无感迁移。
  - **Windows 原生 DPAPI 凭据保管库**：敏感库街区 Token / 设备指纹经 Win32 `CryptProtectData` / `CryptUnprotectData` 系统级加密存储，永不明文落盘。
  - **双通道 HTTP 客户端 (`direct_client` / `proxy_client`)**：国服直连与代理自动按需分流，支持在 TUN/VPN 环境下自动 TLS 回退，保障国服、国际服、Pixiv 与 GitHub Releases 稳定访问。
  - **严格安全边界**：主窗口启用严格 Content-Security-Policy (CSP)，外部登录窗口隔离且零 IPC 权限，外部链接仅白名单放行 `https?://` 并经 Win32 `ShellExecuteW` 安全拉起。
- **唤取分析与精确 DP 攒抽规划**：国服 + 国际服双路由拉取全 7 大卡池、2MB 尾部快速扫描 `Client.log`（兼容 UTF-8 BOM / UTF-16LE）、65 抽软保底分布图、毫秒级精确 DP 概率推演（CDF 曲线 + P50 / P80 / P95）。
- **声骸本地评分终端**：内置 13 类副词条精确离散档位表（T1~T8）、5 槽位 `ACE/SSS` 评分与毕业诊断、胚子试穿对比、全号 Top 20 榜、自定义权重（0~1.5×）及声骸调谐强化模拟器。
- **库街区双通道联动**：内嵌无代理隔离 WebView2 一键登录捕获完整会话（`token` + `devCode`/`did`），支持 H5 Calculator 角色练度同步、App RoleBox 声骸面板同步、实时波片/深塔总览及离线 JSON 兜底导入。
- **原汁原味官方立绘与 Pixiv 离线缓存**：离线内置 25 位共鸣者官方高清原画全身立绘、256×256 头像及 5 套特别皮肤，并支持一键抓取 Pixiv 作品与本地图片永久缓存。
- **三层零限流 + SHA-256 完整性校验自动更新**：优先走 GitHub Releases CDN `latest.json`（零 60 次/小时 API 限流）→ Web `expanded_assets` 回退 → REST API 兜底；下载流实时计算 **SHA-256** 摘要校验（异常自动删除临时文件），并通过 Win32 `ShellExecuteW` 原生触发 UAC 提权安装。
- **单源热更新角色与数据目录 (`P1`)**：前端与 Rust 后端共享唯一 `src/shared/data/catalog.json`（内置 38 位共鸣者含爱弥斯 `aemeath`、36 把武器、23 套合鸣与 16 个版本窗口），支持一键远程 HTTPS JSON 热更新并原子落盘，无需重新发版即可扩展新版本角色。
- **最优 5 声骸配装求解、原生 WinRT OCR 与版本星声预算 (`P2`)**：内置精确成本约束（`COST ≤ 12` + 同名合鸣去重）分支定界求解器（5,000 声骸 `~2.6ms`）与期望 DPS 预估；零模型依赖调用 Windows 原生 WinRT OCR 识别简中/国际服英文声骸截图；新增版本星声预算计算器直连 DP 精确出货概率推演。
- **中英双语切换、系统托盘/波片提醒与端到端加密备份 (`P3`)**：零依赖 `简体中文 / English` 实时切换；原生 Windows 系统托盘最小化常驻与结晶波片溢出桌面通知；支持 **AES-256-GCM + PBKDF2-HMAC-SHA256 (120,000 次迭代)** 导出 `.solisbak` 全量加密备份（严格剔除凭据）及 HTTPS WebDAV 端到端加密云同步（凭据经 Windows DPAPI 加密托管）。
- **形式化验证与属性测试 (`docs/INVARIANTS_AND_PROOFS.md`)**：包含 29 项 TypeScript 单元测试/数学属性测试/基准测试，以及 17 组 Rust 确定性 SplitMix64 随机属性测试与原生微基准测试（52/52 Tauri IPC 命令 100% 契约对齐）。

## 本地开发与构建

前置环境：Node.js 22+、Rust stable (`x86_64-pc-windows-msvc`) + Visual Studio MSVC Build Tools + WebView2 Runtime。

```powershell
# 安装前端依赖
npm.cmd install

# 启动纯前端 Vite 开发服务器 (浏览器预览)
npm.cmd run dev

# 启动 Tauri v2 + Rust 原生桌面开发模式
npm.cmd run tauri:dev

# 类型检查、Vitest 前端测试 & Rust Clippy + 属性测试
npm.cmd run typecheck
npm.cmd run test
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 打包 Tauri v2 Windows NSIS 安装包 (.exe)
npm.cmd run tauri:build
```

## CI 门禁与 GitHub Releases 自动发布

- **日常 CI 门禁 (`.github/workflows/ci.yml`)**：每次向 `main` 推送或提交 Pull Request 时，自动在 `windows-latest` 执行 `npm run typecheck`、`npm run test`、`npm run build`、`cargo clippy --all-targets -- -D warnings` 及 `cargo test --lib`。
- **自动发布流水线 (`.github/workflows/release.yml`)**：推送 `v*` 标签（如 `v1.2.0`）后，自动构建 NSIS 安装包、生成含 **SHA-256** 摘要的 `latest.json`，经 `gh release create` 发布到 GitHub Releases 并自动回查校验线上 `.exe` 与 `latest.json` 资产完整存在。
