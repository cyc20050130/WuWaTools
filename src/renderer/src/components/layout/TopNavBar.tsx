import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  BarChart3,
  BookOpen,
  CalendarRange,
  ChevronDown,
  Download,
  List,
  Minus,
  Palette,
  Plus,
  Share2,
  Sparkles,
  Square,
  Trash2,
  X
} from 'lucide-react'
import { WaveplateIcon } from '@renderer/components/wuwa/WuWaEmblems'
import { SOLIS_SPRINGS } from '@renderer/motion/tokens'
import { useSolisStore } from '@renderer/store/useSolisStore'
import type { ViewTab } from '@shared/types/domain'

const NAV_TABS: { id: ViewTab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'convene', label: '唤取', icon: BarChart3 },
  { id: 'echo', label: '声骸', icon: Sparkles },
  { id: 'archive', label: '图鉴', icon: BookOpen },
  { id: 'version', label: '版本', icon: CalendarRange },
  { id: 'log', label: '流水', icon: List }
]

export function maskUidDisplay(uid: string, mask: boolean): string {
  if (!mask || uid.length < 6) return uid
  return `${uid.slice(0, 3)}***${uid.slice(-3)}`
}

export function TopNavBar() {
  const activeTab = useSolisStore((s) => s.activeTab)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const profiles = useSolisStore((s) => s.profiles)
  const appearance = useSolisStore((s) => s.appearance)
  const kuroStatus = useSolisStore((s) => s.kuroStatus)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const switchProfile = useSolisStore((s) => s.switchProfile)
  const createProfile = useSolisStore((s) => s.createProfile)
  const deleteProfile = useSolisStore((s) => s.deleteProfile)
  const clearDemoProfiles = useSolisStore((s) => s.clearDemoProfiles)
  const setImportModalOpen = useSolisStore((s) => s.setImportModalOpen)
  const setAppearanceDrawerOpen = useSolisStore((s) => s.setAppearanceDrawerOpen)
  const setShareModalOpen = useSolisStore((s) => s.setShareModalOpen)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)

  const [uidMenuOpen, setUidMenuOpen] = useState(false)
  const [creatingUid, setCreatingUid] = useState(false)
  const [newUid, setNewUid] = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newRegion, setNewRegion] = useState<'cn' | 'global'>('cn')

  const handleCreateProfile = async () => {
    const cleanUid = newUid.trim()
    if (!cleanUid) return
    await createProfile({ uid: cleanUid, label: newLabel.trim(), region: newRegion })
    setNewUid('')
    setNewLabel('')
    setCreatingUid(false)
    setUidMenuOpen(false)
  }

  useEffect(() => {
    if (!uidMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUidMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [uidMenuOpen])

  const hasDemoProfiles = profiles.some((p) => p.isDemo)
  const isDesktop = Boolean(window.solisApi)

  return (
    <header className="solis-drag-region relative z-40 flex h-14 w-full shrink-0 items-center justify-between gap-2 border-b border-[var(--solis-border-subtle)] bg-[var(--solis-surface-strong)] px-3.5 backdrop-blur-2xl">
      {/* 左侧：小爱头像 Logo + 极简 UID 切换 */}
      <div className="solis-no-drag flex items-center gap-2.5">
        <div className="flex items-center gap-2">
          <img
            src="./app-icon.png"
            alt="鸣潮工坊"
            draggable={false}
            className="h-7 w-7 rounded-lg object-cover ring-1 ring-[var(--solis-border)] shadow-[0_0_14px_-2px_var(--solis-glow)]"
          />
          <span className="whitespace-nowrap text-sm font-bold tracking-wider">鸣潮工坊</span>
        </div>

        <div className="relative">
          <button
            onClick={() => setUidMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-1 text-xs text-[var(--solis-text-muted)] transition hover:border-[var(--solis-border)] hover:text-[var(--solis-text)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--solis-secondary)]" />
            <span className="font-mono-num">
              {activeProfile
                ? maskUidDisplay(activeProfile.uid, appearance.maskUidByDefault)
                : '添加 UID'}
            </span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>

          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {uidMenuOpen && (
                  <motion.div
                    key="uid-manager-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setUidMenuOpen(false)}
                    className="fixed inset-0 z-[200] flex items-start justify-start bg-black/45 p-4 pt-[60px] backdrop-blur-[2px]"
                  >
                    <motion.div
                      initial={{ opacity: 0, y: -8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.97 }}
                      transition={SOLIS_SPRINGS.snappy}
                      onClick={(e) => e.stopPropagation()}
                      className="solis-card w-80 border border-[var(--solis-border)] bg-[var(--solis-bg-elevated)] p-3.5 shadow-2xl backdrop-blur-2xl"
                    >
                      <div className="mb-3 flex items-center justify-between px-1 text-xs">
                        <span className="font-semibold text-[var(--solis-text)]">UID 档案管理</span>
                        <div className="flex items-center gap-2.5">
                          {hasDemoProfiles && (
                            <button
                              type="button"
                              onClick={() => void clearDemoProfiles()}
                              className="text-[11px] text-rose-400 hover:underline"
                            >
                              清除演示
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setCreatingUid((v) => !v)}
                            className="flex items-center gap-0.5 font-medium text-[var(--solis-accent)] hover:underline"
                          >
                            <Plus className="h-3.5 w-3.5" /> {creatingUid ? '收起' : '新建'}
                          </button>
                        </div>
                      </div>

                      {(creatingUid || profiles.length === 0) && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            void handleCreateProfile()
                          }}
                          className="mb-3 space-y-2 rounded-xl border border-[var(--solis-border)] bg-black/40 p-3"
                        >
                          <input
                            autoFocus
                            value={newUid}
                            onChange={(e) => setNewUid(e.target.value)}
                            placeholder="输入你的游戏 UID"
                            className="font-mono-num w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/35 px-2.5 py-2 text-xs text-[var(--solis-text)] outline-none transition focus:border-[var(--solis-accent)]"
                          />
                          <input
                            value={newLabel}
                            onChange={(e) => setNewLabel(e.target.value)}
                            placeholder="档案备注（可选）"
                            className="w-full rounded-lg border border-[var(--solis-border-subtle)] bg-black/40 px-2.5 py-2 text-xs text-[var(--solis-text)] outline-none focus:border-[var(--solis-accent)]"
                          />
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex gap-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setNewRegion('cn')}
                                className={`rounded-md px-2.5 py-1 ${newRegion === 'cn' ? 'bg-[var(--solis-accent)] text-black font-semibold' : 'bg-white/5 text-[var(--solis-text-muted)]'}`}
                              >
                                国服
                              </button>
                              <button
                                type="button"
                                onClick={() => setNewRegion('global')}
                                className={`rounded-md px-2.5 py-1 ${newRegion === 'global' ? 'bg-[var(--solis-accent)] text-black font-semibold' : 'bg-white/5 text-[var(--solis-text-muted)]'}`}
                              >
                                国际服
                              </button>
                            </div>
                            <button
                              type="submit"
                              disabled={!newUid.trim()}
                              className="rounded-md bg-[var(--solis-accent)] px-3.5 py-1 text-xs font-semibold text-black disabled:opacity-40"
                            >
                              确定创建
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="max-h-60 space-y-1 overflow-y-auto">
                        {profiles.map((p) => {
                          const isActive = p.uid === activeProfile?.uid
                          return (
                            <div
                              key={p.uid}
                              className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition ${
                                isActive
                                  ? 'border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-text)]'
                                  : 'text-[var(--solis-text-muted)] hover:bg-white/5 hover:text-[var(--solis-text)]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  void switchProfile(p.uid)
                                  setUidMenuOpen(false)
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="truncate font-semibold">{p.label}</div>
                                <div className="font-mono-num text-[10px] opacity-70">
                                  {p.uid} · {p.fiveStarCount} 金
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void deleteProfile(p.uid)
                                }}
                                title="删除此档案"
                                className="ml-2 rounded p-1 text-rose-400/70 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>,
              document.body
            )}
        </div>
      </div>

      {/* 中间：极简 5 胶囊导航（居中留白，一目了然） */}
      <nav className="solis-no-drag flex items-center gap-0.5 rounded-full border border-[var(--solis-border-subtle)] bg-black/20 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl">
        {NAV_TABS.map((tab, idx) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              title={`${tab.label} (${idx + 1})`}
              className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-200 ${
                active
                  ? 'text-[var(--solis-text)]'
                  : 'text-[var(--solis-text-muted)] hover:text-[var(--solis-text)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="solis-active-tab-pill"
                  transition={SOLIS_SPRINGS.pill}
                  className="absolute inset-0 rounded-full border border-[var(--solis-border)] bg-[var(--solis-accent-soft)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_18px_-4px_var(--solis-glow)] backdrop-blur-md"
                />
              )}
              <Icon className={`relative z-10 h-3.5 w-3.5 transition-colors ${active ? 'text-[var(--solis-accent)]' : ''}`} />
              <span className="relative z-10">{tab.label}</span>
            </button>
          )
        })}
      </nav>

      {/* 右侧：极简功能区（波片监控 + 库街区 + 导入 + 分享 + 外观 + 桌面窗口控制） */}
      <div className="solis-no-drag flex items-center gap-1.5">
        {kuroWidget && (
          <button
            onClick={() => setGameLinkModalOpen(true)}
            title={`${kuroWidget.roleName || '漂泊者'} · 结晶波片 ${kuroWidget.waveplatesCurrent ?? 0}/${kuroWidget.waveplatesMax ?? 240} · 联觉 Lv.${kuroWidget.unionLevel ?? 0} · 深塔 ${kuroWidget.towerStars ?? 0}★`}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] px-2.5 py-1 text-xs backdrop-blur-md transition hover:border-[var(--solis-border)] hover:bg-white/[0.08]"
          >
            <WaveplateIcon className="h-3.5 w-3.5 text-[var(--solis-secondary)]" />
            <span className="font-mono-num font-semibold tabular-nums text-[var(--solis-secondary)]">
              {kuroWidget.waveplatesCurrent ?? 0}/{kuroWidget.waveplatesMax ?? 240}
            </span>
            {kuroWidget.unionLevel > 0 && (
              <span className="hidden font-mono-num text-[11px] tabular-nums text-[var(--solis-text-muted)] xl:inline">
                · Lv.{kuroWidget.unionLevel}
              </span>
            )}
            {(kuroWidget.towerStarsMax ?? 0) > 0 && (
              <span className="hidden font-mono-num text-[11px] tabular-nums text-[var(--solis-accent)] 2xl:inline">
                · 深塔 {kuroWidget.towerStars ?? 0}★
              </span>
            )}
          </button>
        )}

        <button
          onClick={() => setGameLinkModalOpen(true)}
          title={kuroStatus?.hasToken ? '库街区已联动 · 点击查看或同步' : '绑定 / 登录库街区账号'}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium backdrop-blur-md transition ${
            kuroStatus?.hasToken
              ? 'border-[var(--solis-border-subtle)] bg-white/[0.05] text-[var(--solis-text)] hover:border-[var(--solis-border)]'
              : 'border-[var(--solis-border)] bg-[var(--solis-accent-soft)] text-[var(--solis-accent)] hover:brightness-110'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              kuroStatus?.hasToken
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                : 'bg-[var(--solis-accent)]'
            }`}
          />
          <span>库街区</span>
        </button>

        <button
          onClick={() => setImportModalOpen(true)}
          className="solis-btn flex items-center gap-1 whitespace-nowrap bg-[var(--solis-accent)] px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110"
        >
          <Download className="h-3.5 w-3.5" />
          <span>导入</span>
        </button>

        <button
          onClick={() => setShareModalOpen(true)}
          title="导出长图"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-text-muted)] transition hover:border-[var(--solis-border)] hover:text-[var(--solis-accent)]"
        >
          <Share2 className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={() => setAppearanceDrawerOpen(true)}
          title="主题与毛玻璃"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--solis-border-subtle)] bg-white/[0.04] text-[var(--solis-text-muted)] transition hover:border-[var(--solis-border)] hover:text-[var(--solis-accent)]"
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        {isDesktop && (
          <div className="ml-0.5 flex items-center gap-0.5 border-l border-[var(--solis-border-subtle)] pl-1.5">
            <button
              onClick={() => window.solisApi?.windowMinimize()}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--solis-text-muted)] hover:bg-white/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => window.solisApi?.windowMaximize()}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--solis-text-muted)] hover:bg-white/10"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              onClick={() => window.solisApi?.windowClose()}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--solis-text-muted)] hover:bg-rose-500/80 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
