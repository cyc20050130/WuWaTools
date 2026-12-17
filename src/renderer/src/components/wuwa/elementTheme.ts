import type { WuWaElement } from '@shared/types/domain'

export interface ElementColorToken {
  hex: string
  rgb: string
  labelZh: string
  labelEn: string
}

export const DEFAULT_ELEMENT_COLOR: ElementColorToken = {
  hex: '#e8c77b',
  rgb: '232, 199, 123',
  labelZh: '共鸣',
  labelEn: 'Resonance'
}

export const ELEMENT_COLORS: Record<WuWaElement, ElementColorToken> = {
  aero: { hex: '#3fe0b0', rgb: '63, 224, 176', labelZh: '气动', labelEn: 'Aero' },
  glacio: { hex: '#4cc3f5', rgb: '76, 195, 245', labelZh: '冷凝', labelEn: 'Glacio' },
  fusion: { hex: '#f06a46', rgb: '240, 106, 70', labelZh: '热熔', labelEn: 'Fusion' },
  electro: { hex: '#a970ff', rgb: '169, 112, 255', labelZh: '导电', labelEn: 'Electro' },
  spectro: { hex: '#f3d36b', rgb: '243, 211, 107', labelZh: '衍射', labelEn: 'Spectro' },
  havoc: { hex: '#c8408f', rgb: '200, 64, 143', labelZh: '湮灭', labelEn: 'Havoc' }
}

export function getElementColor(element: WuWaElement | null | undefined): ElementColorToken {
  return element && ELEMENT_COLORS[element] ? ELEMENT_COLORS[element] : DEFAULT_ELEMENT_COLOR
}

export function applyElementTheme(element: WuWaElement | null | undefined): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (element && ELEMENT_COLORS[element]) {
    root.dataset.element = element
  } else {
    delete root.dataset.element
  }
}
