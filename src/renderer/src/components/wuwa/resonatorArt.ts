import { RESONATOR_CATALOG, getResonatorByName } from '@shared/data/wuwaCatalog'
import type { ResonatorArtMap } from '@shared/types/domain'

const OFFICIAL_IDS = [
  'cartethyia',
  'camellya',
  'carlotta',
  'jinhsi',
  'shorekeeper',
  'changli',
  'zani',
  'phoebe',
  'brant',
  'ciaccona',
  'jiyan',
  'yinlin',
  'xiangliyao',
  'zhezhi',
  'roccia',
  'cantarella',
  'verina',
  'encore',
  'jianxin',
  'calcharo',
  'lingyang',
  'sanhua',
  'mortefi',
  'danjin',
  'baizhi'
] as const

const OFFICIAL_ID_SET = new Set<string>(OFFICIAL_IDS)

/**
 * 官方特别定制 / 盛夏泳装 / 典藏皮肤映射（524×720 原画全身立绘 + 256×256 头像）
 */
export const OFFICIAL_ALT_SKINS: Record<string, { skinName: string; tag: string }> = {
  changli: { skinName: '桂枝宁芙', tag: '温泉泳装' },
  carlotta: { skinName: '夏日旖旎', tag: '盛夏泳装' },
  jinhsi: { skinName: '桃夭灼灼', tag: '典藏套装' },
  zani: { skinName: '城市午茶', tag: '特别定制' },
  sanhua: { skinName: '叱妖诰', tag: '特别定制' }
}

/**
 * 全部共鸣者精准 Pixiv 检索标签（日文/中文高频 Tag），方便一键打开 Pixiv 浏览找图
 */
export const RESONATOR_PIXIV_TAGS: Record<string, string> = {
  cartethyia: 'カルテジア 鳴潮',
  camellya: 'ツバキ(鳴潮)',
  carlotta: 'カルロッタ(鳴潮)',
  jinhsi: '今汐 鳴潮',
  shorekeeper: 'ショアキーパー 鳴潮',
  changli: '長離 鳴潮',
  zani: 'ザンニー 鳴潮',
  phoebe: 'フィービー(鳴潮)',
  brant: 'ブラント(鳴潮)',
  ciaccona: 'シャコンヌ 鳴潮',
  jiyan: '忌炎 鳴潮',
  yinlin: '吟霖 鳴潮',
  xiangliyao: '相里要 鳴潮',
  zhezhi: '折枝 鳴潮',
  roccia: 'ロココ(鳴潮)',
  cantarella: 'カンタレラ(鳴潮)',
  verina: 'ヴェリーナ 鳴潮',
  encore: 'アンコ(鳴潮)',
  jianxin: '鑑心 鳴潮',
  calcharo: 'カカロ 鳴潮',
  lingyang: '凌陽 鳴潮',
  sanhua: '散華 鳴潮',
  mortefi: 'モルトフィー 鳴潮',
  danjin: '丹瑾 鳴潮',
  baizhi: '白芷 鳴潮'
}

export function getPixivSearchUrl(
  resonatorId: string,
  style: 'popular' | 'allure' | 'latest' = 'popular'
): string {
  const baseTag =
    RESONATOR_PIXIV_TAGS[resonatorId] ??
    `${RESONATOR_CATALOG.find((r) => r.id === resonatorId)?.name ?? '鳴潮'} 鳴潮`
  const query =
    style === 'allure'
      ? `${baseTag} (水着 OR ドレス OR セクシー OR 美脚)`
      : style === 'popular'
        ? `${baseTag} (1000users入り OR 500users入り OR 鳴潮)`
        : baseTag
  return `https://www.pixiv.net/tags/${encodeURIComponent(query)}/artworks?s_mode=s_tag`
}

export function resolveResonatorVisual(
  resonatorIdOrName: string,
  customArtMap: ResonatorArtMap,
  skinEnabledMap?: Record<string, boolean>
): {
  resonatorId: string
  splashSrc?: string
  avatarSrc?: string
  artist?: string
  pixivId?: string
  isCustom: boolean
  isTransparentCutout: boolean
  altSkin?: { skinName: string; tag: string; active: boolean }
} {
  const byName = getResonatorByName(resonatorIdOrName)
  const id = byName ? byName.id : resonatorIdOrName
  const custom = customArtMap[id]
  const hasOfficial = OFFICIAL_ID_SET.has(id)
  const altMeta = OFFICIAL_ALT_SKINS[id]
  const useAltSkin = Boolean(altMeta && (skinEnabledMap ? skinEnabledMap[id] : true))

  const officialSplash = hasOfficial
    ? useAltSkin
      ? `./art/${id}_skin_splash.webp`
      : `./art/${id}_splash.webp`
    : undefined

  const officialAvatar = hasOfficial
    ? useAltSkin
      ? `./art/${id}_skin_avatar.webp`
      : `./art/${id}_avatar.webp`
    : undefined

  const isCustomSplash = Boolean(custom?.splashDataUrl)
  const splashSrc = custom?.splashDataUrl || officialSplash
  const avatarSrc = custom?.avatarDataUrl || officialAvatar || custom?.splashDataUrl

  return {
    resonatorId: id,
    splashSrc,
    avatarSrc,
    artist:
      custom?.artist ||
      (hasOfficial
        ? useAltSkin && altMeta
          ? `官方皮肤 · ${altMeta.skinName}`
          : '官方原画立绘'
        : undefined),
    pixivId: custom?.pixivId,
    isCustom: Boolean(custom?.splashDataUrl || custom?.avatarDataUrl),
    isTransparentCutout: !isCustomSplash && hasOfficial,
    altSkin: altMeta ? { ...altMeta, active: useAltSkin } : undefined
  }
}
