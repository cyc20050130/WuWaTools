import { useCallback } from 'react'
import { useSolisStore } from '@renderer/store/useSolisStore'

export type AppLocale = 'zh-CN' | 'en-US'

const ZH: Record<string, string> = {
  'brand.title': '鸣潮工坊',
  'nav.convene': '唤取',
  'nav.echo': '声骸',
  'nav.archive': '图鉴',
  'nav.version': '版本',
  'nav.log': '流水',
  'nav.addUid': '添加 UID',
  'nav.kuro': '库街区',
  'nav.import': '导入',
  'nav.shareTitle': '导出长图',
  'nav.settingsTitle': '外观与系统设置',
  'nav.kuroLinked': '库街区已联动 · 点击查看或同步',
  'nav.kuroUnlinked': '绑定 / 登录库街区账号',
  'nav.uidManager': 'UID 档案管理',
  'nav.newUid': '新建',
  'nav.collapse': '收起',
  'nav.uidPlaceholder': '输入你的游戏 UID',
  'nav.labelPlaceholder': '档案备注（可选）',
  'nav.regionCn': '国服',
  'nav.regionGlobal': '国际服',
  'nav.createConfirm': '确定创建',
  'nav.deleteProfile': '删除此档案',

  'app.booting': '正在启动...',
  'app.loading': '加载中...',
  'app.emptySubtitle': '选择一种方式建立你的漂泊者档案',
  'app.importLocalLog': '导入本地日志',
  'app.linkKuro': '联动库街区',
  'app.createUid': '新建 UID',
  'app.enterWorkshop': '进入工坊',
  'app.syncKuroNow': '立即同步库街区角色与波片',
  'app.syncing': '同步中...',
  'app.dropTitle': '释放文件以无感导入',
  'app.dropSub': '支持原生 JSON · WWGF · UIGF v4 · CSV 格式',

  'settings.title': '外观与系统设置',
  'settings.subtitle': '语言 · 主题玻璃 · 托盘提醒 · 加密云同步',
  'settings.language': '语言 / Language',
  'settings.themes': '主题皮肤',
  'settings.syncSystem': '跟随 Windows 系统浅色 / 深色',
  'settings.corner': '卡片边角风格',
  'settings.cornerRounded': '经典圆角',
  'settings.cornerChamfer': '终端切角',
  'settings.motion': '动效与性能档位',
  'settings.webgl': 'WebGL 声波共振背景',
  'settings.accent': '强调光色',
  'settings.resetDefault': '恢复默认',
  'settings.wallpaperGlass': '壁纸与磨砂玻璃',
  'settings.pickWallpaper': '选择壁纸',
  'settings.clear': '清除',
  'settings.glassBlur': '毛玻璃模糊度',
  'settings.glassOpacity': '玻璃表面不透明度',
  'settings.maskUid': '全局默认打码 UID',

  'settings.trayTitle': '系统托盘与波片提醒',
  'settings.minimizeToTray': '关闭窗口时最小化到托盘',
  'settings.waveplateNotify': '波片溢出桌面提醒',
  'settings.waveplateThreshold': '提醒阈值',
  'settings.testNotify': '测试通知',

  'settings.backupTitle': '全量加密备份 & WebDAV 云同步',
  'settings.passphrasePlaceholder': '输入备份加密口令（AES-256-GCM）',
  'settings.exportBak': '导出 .solisbak',
  'settings.importBak': '导入恢复',
  'settings.webdavUrl': 'WebDAV HTTPS 地址',
  'settings.webdavUser': '用户名',
  'settings.webdavPass': '应用密码（DPAPI 加密保存）',
  'settings.saveWebdav': '保存配置',
  'settings.uploadWebdav': '上传云端',
  'settings.downloadWebdav': '从云端恢复',

  'settings.catalogTitle': '数据目录热更新',
  'settings.catalogPull': '拉取最新目录',
  'settings.catalogPulling': '拉取中...',
  'settings.updaterTitle': '客户端更新',
  'settings.checkUpdate': '检查更新',
  'settings.checking': '检查中...'
}

const EN: Record<string, string> = {
  'brand.title': 'WuWa Tools',
  'nav.convene': 'Convene',
  'nav.echo': 'Echoes',
  'nav.archive': 'Archive',
  'nav.version': 'Versions',
  'nav.log': 'Logs',
  'nav.addUid': 'Add UID',
  'nav.kuro': 'KuroBBS',
  'nav.import': 'Import',
  'nav.shareTitle': 'Export Poster',
  'nav.settingsTitle': 'Appearance & System',
  'nav.kuroLinked': 'KuroBBS Linked · Click to Sync',
  'nav.kuroUnlinked': 'Link KuroBBS Account',
  'nav.uidManager': 'UID Profiles',
  'nav.newUid': 'New',
  'nav.collapse': 'Hide',
  'nav.uidPlaceholder': 'Enter your game UID',
  'nav.labelPlaceholder': 'Profile note (optional)',
  'nav.regionCn': 'CN',
  'nav.regionGlobal': 'Global',
  'nav.createConfirm': 'Create',
  'nav.deleteProfile': 'Delete profile',

  'app.booting': 'Starting...',
  'app.loading': 'Loading...',
  'app.emptySubtitle': 'Choose a way to create your Rover profile',
  'app.importLocalLog': 'Import Local Log',
  'app.linkKuro': 'Link KuroBBS',
  'app.createUid': 'Create UID',
  'app.enterWorkshop': 'Enter Workshop',
  'app.syncKuroNow': 'Sync KuroBBS Resonators & Waveplates',
  'app.syncing': 'Syncing...',
  'app.dropTitle': 'Drop File to Import',
  'app.dropSub': 'Supports JSON · WWGF · UIGF v4 · CSV',

  'settings.title': 'Appearance & System',
  'settings.subtitle': 'Language · Glass · Tray Alerts · Encrypted Sync',
  'settings.language': 'Language / 语言',
  'settings.themes': 'Themes',
  'settings.syncSystem': 'Follow Windows Light / Dark Mode',
  'settings.corner': 'Card Corners',
  'settings.cornerRounded': 'Rounded',
  'settings.cornerChamfer': 'Chamfered',
  'settings.motion': 'Motion & Performance',
  'settings.webgl': 'WebGL Silk Wave Shader',
  'settings.accent': 'Accent Glow',
  'settings.resetDefault': 'Reset',
  'settings.wallpaperGlass': 'Wallpaper & Frosted Glass',
  'settings.pickWallpaper': 'Pick Image',
  'settings.clear': 'Clear',
  'settings.glassBlur': 'Glass Blur',
  'settings.glassOpacity': 'Surface Opacity',
  'settings.maskUid': 'Mask UID by Default',

  'settings.trayTitle': 'System Tray & Waveplate Alerts',
  'settings.minimizeToTray': 'Minimize to Tray on Close',
  'settings.waveplateNotify': 'Desktop Waveplate Overflow Alert',
  'settings.waveplateThreshold': 'Alert Threshold',
  'settings.testNotify': 'Test Alert',

  'settings.backupTitle': 'Encrypted Backup & WebDAV Sync',
  'settings.passphrasePlaceholder': 'Backup passphrase (AES-256-GCM)',
  'settings.exportBak': 'Export .solisbak',
  'settings.importBak': 'Import & Restore',
  'settings.webdavUrl': 'WebDAV HTTPS URL',
  'settings.webdavUser': 'Username',
  'settings.webdavPass': 'App Password (DPAPI Encrypted)',
  'settings.saveWebdav': 'Save Config',
  'settings.uploadWebdav': 'Upload',
  'settings.downloadWebdav': 'Restore',

  'settings.catalogTitle': 'Catalog Hot-Reload',
  'settings.catalogPull': 'Sync Catalog',
  'settings.catalogPulling': 'Syncing...',
  'settings.updaterTitle': 'App Updates',
  'settings.checkUpdate': 'Check Updates',
  'settings.checking': 'Checking...'
}

export const I18N_DICT: Record<AppLocale, Record<string, string>> = {
  'zh-CN': ZH,
  'en-US': EN
}

export function translate(locale: AppLocale, key: string): string {
  return I18N_DICT[locale]?.[key] ?? I18N_DICT['zh-CN'][key] ?? key
}

export function useT() {
  const locale: AppLocale = useSolisStore((s) => s.appearance.language ?? 'zh-CN')
  const t = useCallback((key: string) => translate(locale, key), [locale])
  return { locale, t }
}
