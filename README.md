# 鸣潮工坊 · 本地频率终端 (WuWaTools)

面向《鸣潮》（Wuthering Waves）玩家的 **Windows 纯本地桌面端唤取记录分析与声骸评分终端**，采用高通透磨砂玻璃（Acrylic）视觉、WebGL 频率共振着色器与官方高清原画立绘。

## 核心特性

- **唤取分析与精确 DP 攒抽规划**：国服 + 国际服双路由拉取全 7 大卡池、65 抽软保底柱状图、五星金光粒子爆发演播、毫秒级精确 DP 概率推演（CDF 曲线 + P50/P80/P95）。
- **声骸本地评分终端**：内置 13 类副词条精确离散档位表（T1~T8）、5 槽位 `ACE/SSS` 评分与毕业诊断（暴击溢出 / 充能缺口 / COST 校验）、胚子试穿对比、全号 Top 20 榜、自定义权重（0~1.5×）及数据坞声骸调谐强化模拟器。
- **原汁原味官方立绘与 Pixiv 离线缓存**：离线内置 25 位共鸣者官方高清原画全身立绘、256×256 头像及 5 套官方泳装/典藏特别定制皮肤，并支持一键检索与抓取 Pixiv 美图永久缓存于本机。
- **本地游戏只读雷达 & 库街区联动**：只读探测 `Client.log`、`GameUserSettings.ini` 画质帧率配置及本地截图库；库街区 Token 经 Windows DPAPI (`safeStorage`) 加密托管，支持内嵌网页登录自动捕获与实时波片/深塔/角色声骸同步。
- **绝对本地隐私 & 12 份快照回滚**：按 UID 独立原子落盘，高危操作前自动保留最多 12 份快照随时一键回滚；支持 JSON / WWGF / UIGF v4 / CSV 互通及 2× 高清分享长图导出。

## 本地开发与打包

```powershell
# 安装依赖
npm.cmd install

# 启动 Electron 桌面开发模式
npm.cmd run dev

# 类型检查与单元测试
npm.cmd run typecheck
npm.cmd run test

# 打包 Windows 安装包 (.exe)
npm.cmd run pack:win
```

## 通过 GitHub Releases 自动发布与更新

每次推送 `v*` 版本标签（例如 `v0.6.1`）后，GitHub Actions（`.github/workflows/release.yml`）会自动在 Windows 云端 runner 执行类型检查、单元测试、编译打包并发布对应版本的 `WuWa Tools Setup *.exe` 到 GitHub Releases，桌面端可一键检查并跳转/下载最新安装包。
