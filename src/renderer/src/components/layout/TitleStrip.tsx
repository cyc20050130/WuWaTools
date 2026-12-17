import { Minus, Square, X } from 'lucide-react'
import { CountUp } from '@renderer/components/wuwa/CountUp'
import { CurrencyIcon, ElementSigil } from '@renderer/components/wuwa/WuWaEmblems'
import { useT } from '@renderer/i18n'
import { useSolisStore } from '@renderer/store/useSolisStore'
import { getResonatorById } from '@shared/data/wuwaCatalog'

export function TitleStrip() {
  const { t } = useT()
  const activeTab = useSolisStore((s) => s.activeTab)
  const activeProfile = useSolisStore((s) => s.activeProfile)
  const kuroWidget = useSolisStore((s) => s.kuroWidget)
  const focusResonatorId = useSolisStore((s) => s.focusResonatorId)
  const catalogRevision = useSolisStore((s) => s.catalogRevision)
  const setGameLinkModalOpen = useSolisStore((s) => s.setGameLinkModalOpen)
  const setArtGalleryModal = useSolisStore((s) => s.setArtGalleryModal)
  const setActiveTab = useSolisStore((s) => s.setActiveTab)

  void catalogRevision
  const focusMeta = focusResonatorId ? getResonatorById(focusResonatorId) : undefined
  const rawAstrite = activeProfile?.plannerDraft?.astrite ?? 0
  const astriteAmount = Number.isFinite(rawAstrite) && rawAstrite > 0 ? Math.floor(rawAstrite) : 0

  return (
    <header
      data-tauri-drag-region
      className="solis-drag-region relative z-20 flex h-[54px] w-full shrink-0 items-center justify-between gap-3 border-b border-[var(--ww-panel-border)] bg-[var(--ww-panel-bg)] px-6 backdrop-blur-md select-none"
    >
      {/* Left: Page title (draggable) + focus resonator indicator (non-draggable sibling) */}
      <div className="flex min-w-0 items-center gap-3">
        <div data-tauri-drag-region className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            data-tauri-drag-region
            className="h-4 w-[2px] shrink-0 rounded-full bg-[var(--ww-element)] shadow-[0_0_10px_rgba(var(--ww-element-rgb),0.8)]"
          />
          <h1 data-tauri-drag-region className="ww-title truncate text-[15px] font-semibold text-[var(--ww-paper)]">
            {t(`title.${activeTab}`)}
          </h1>
        </div>

        {focusMeta && (
          <button
            type="button"
            onClick={() => setArtGalleryModal(true, focusMeta.id)}
            title={`${t('nav.focusResonator')}: ${focusMeta.name}`}
            className="solis-no-drag ww-chip ww-chip--element hidden items-center gap-1.5 transition hover:brightness-110 sm:inline-flex"
          >
            <ElementSigil element={focusMeta.element} className="h-3 w-3 shrink-0" />
            <span className="truncate text-[11px] font-medium">{focusMeta.name}</span>
          </button>
        )}
      </div>

      {/* Right: Live currency pills + Window controls (explicitly non-draggable) */}
      <div className="solis-no-drag flex shrink-0 items-center gap-2">
        {kuroWidget && (
          <button
            type="button"
            onClick={() => setGameLinkModalOpen(true)}
            title={`${kuroWidget.roleName || '漂泊者'} · ${t('title.waveplate')} ${kuroWidget.waveplatesCurrent ?? 0}/${kuroWidget.waveplatesMax ?? 240}`}
            className="ww-chip flex items-center gap-1.5 whitespace-nowrap transition hover:border-[rgba(var(--ww-element-rgb),0.45)] hover:text-[var(--ww-paper)]"
          >
            <CurrencyIcon kind="waveplate" size={16} className="shrink-0 text-[var(--solis-secondary)]" />
            <span className="ww-num text-xs font-semibold text-[var(--solis-secondary)]">
              <CountUp value={kuroWidget.waveplatesCurrent ?? 0} />
              <span className="font-normal text-[var(--ww-paper-faint)]">/{kuroWidget.waveplatesMax ?? 240}</span>
            </span>
            {kuroWidget.unionLevel > 0 && (
              <span className="ww-num hidden text-[11px] text-[var(--ww-paper-dim)] xl:inline">
                · {t('title.unionLevel')} Lv.{kuroWidget.unionLevel}
              </span>
            )}
            {(kuroWidget.towerStarsMax ?? 0) > 0 && (
              <span className="ww-num hidden text-[11px] text-[var(--ww-element)] 2xl:inline">
                · {t('title.tower')} {kuroWidget.towerStars ?? 0}★
              </span>
            )}
          </button>
        )}

        {kuroWidget && (kuroWidget.crystalSolventCurrent ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => setGameLinkModalOpen(true)}
            title={`结晶单质 ${kuroWidget.crystalSolventCurrent}/${kuroWidget.crystalSolventMax ?? 480}`}
            className="ww-chip hidden items-center gap-1.5 whitespace-nowrap transition hover:border-[rgba(var(--ww-element-rgb),0.45)] md:flex"
          >
            <CurrencyIcon kind="crystalSolvent" size={15} className="shrink-0 text-[var(--ww-element)]" />
            <span className="ww-num text-xs font-medium text-[var(--ww-paper)]">
              <CountUp value={kuroWidget.crystalSolventCurrent} />
            </span>
          </button>
        )}

        {astriteAmount > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('version')}
            title={`${t('title.astrite')} ${astriteAmount}`}
            className="ww-chip hidden items-center gap-1.5 whitespace-nowrap transition hover:border-[rgba(232,199,123,0.45)] lg:flex"
          >
            <CurrencyIcon kind="astrite" size={15} className="shrink-0 text-[var(--ww-element)]" />
            <span className="ww-num text-xs font-semibold text-[var(--ww-paper)]">
              <CountUp value={astriteAmount} />
            </span>
          </button>
        )}

        {Boolean(window.solisApi) && (
          <div className="ml-1 flex items-center gap-0.5 border-l border-[var(--ww-panel-border)] pl-2">
            <button
              type="button"
              onClick={() => window.solisApi?.windowMinimize()}
              title={t('title.minimize')}
              aria-label={t('title.minimize')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ww-paper-dim)] transition hover:bg-[var(--ww-btn-hover-bg)] hover:text-[var(--ww-paper)]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => window.solisApi?.windowMaximize()}
              title={t('title.maximize')}
              aria-label={t('title.maximize')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ww-paper-dim)] transition hover:bg-[var(--ww-btn-hover-bg)] hover:text-[var(--ww-paper)]"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => window.solisApi?.windowClose()}
              title={t('title.close')}
              aria-label={t('title.close')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ww-paper-dim)] transition hover:bg-[var(--ww-cinnabar)] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
