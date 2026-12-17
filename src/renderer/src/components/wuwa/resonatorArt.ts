import { RESONATOR_CATALOG, getResonatorById, getResonatorByName } from '@shared/data/wuwaCatalog'
import type { ResonatorArtMap } from '@shared/types/domain'

const OFFICIAL_IDS = new Set([
  'aemeath', 'cartethyia', 'camellya', 'carlotta', 'jinhsi', 'shorekeeper', 'changli', 'zani', 'phoebe',
  'brant', 'ciaccona', 'jiyan', 'yinlin', 'xiangliyao', 'zhezhi', 'roccia', 'cantarella',
  'verina', 'encore', 'jianxin', 'calcharo', 'lingyang', 'sanhua', 'mortefi', 'danjin', 'baizhi'
])

export const OFFICIAL_ALT_SKINS: Record<string, { skinName: string; tag: string }> = {
  changli: { skinName: '桂枝宁芙', tag: '温泉泳装' },
  carlotta: { skinName: '夏日旖旎', tag: '盛夏泳装' },
  jinhsi: { skinName: '桃夭灼灼', tag: '典藏套装' },
  zani: { skinName: '下班时间', tag: '典藏皮肤' },
  sanhua: { skinName: '除夕华章', tag: '节日礼服' }
}

const PIXIV_TAGS: Record<string, string> = {
  aemeath: 'エイミス 鳴潮', cartethyia: 'カルテジア 鳴潮', camellya: 'ツバキ(鳴潮)', carlotta: 'カルロッタ 鳴潮',
  jinhsi: '今汐 鳴潮', shorekeeper: 'ショアキーパー 鳴潮', changli: '長離 鳴潮',
  zani: 'ザンニー 鳴潮', phoebe: 'フィービー(鳴潮)', brant: 'ブラント(鳴潮)',
  ciaccona: 'シャコンヌ 鳴潮', jiyan: '忌炎 鳴潮', yinlin: '吟霖 鳴潮',
  xiangliyao: '相里要 鳴潮', zhezhi: '折枝 鳴潮', roccia: 'ロココ(鳴潮)',
  cantarella: 'カンタレラ(鳴潮)', verina: 'ヴェリーナ 鳴潮', encore: 'アンコ(鳴潮)',
  jianxin: '鑑心 鳴潮', calcharo: 'カカロ 鳴潮', lingyang: '凌陽 鳴潮',
  sanhua: '散華 鳴潮', mortefi: 'モルトフィー 鳴潮', danjin: '丹瑾 鳴潮', baizhi: '白芷 鳴潮',
  lupa: 'ルパ 鳴潮', phrolova: 'フローヴァ 鳴潮', augusta: 'オーガスタ 鳴潮',
  iuno: 'ユーノ 鳴潮', qiuyuan: '仇遠 鳴潮', galbrena: 'ガルブレーナ 鳴潮',
  chisa: '千咲 鳴潮', lynae: 'リンネ 鳴潮', mornye: 'モーニー 鳴潮',
  rover_spectro: '漂泊者 鳴潮', rover_havoc: '漂泊者 鳴潮', rover_aero: '漂泊者 鳴潮'
}

export function getPixivSearchUrl(resonatorId: string, style: 'popular' | 'allure' | 'latest' = 'popular'): string {
  const key = (resonatorId ?? '').trim().toLowerCase()
  const base = PIXIV_TAGS[key] ?? `${RESONATOR_CATALOG.find((r) => r.id === key)?.name ?? '鳴潮'} 鳴潮`
  const q = style === 'allure' ? `${base} (水着 OR ドレス OR セクシー OR 美脚)` : style === 'popular' ? `${base} (1000users入り OR 500users入り OR 鳴潮)` : base
  return `https://www.pixiv.net/tags/${encodeURIComponent(q)}/artworks?s_mode=s_tag`
}

export function resolveResonatorVisual(
  resonatorIdOrName: string,
  customArtMap: ResonatorArtMap,
  skinEnabledMap?: Record<string, boolean>
) {
  const raw = (resonatorIdOrName ?? '').trim()
  const lowered = raw.toLowerCase()
  const id =
    getResonatorById(raw)?.id ??
    getResonatorByName(raw)?.id ??
    getResonatorById(lowered)?.id ??
    lowered
  const custom = customArtMap?.[id] ?? customArtMap?.[raw]
  const hasOfficial = OFFICIAL_IDS.has(id)
  const altMeta = OFFICIAL_ALT_SKINS[id]
  const useAlt = Boolean(altMeta && (skinEnabledMap ? skinEnabledMap[id] : true))
  const suffix = useAlt ? '_skin' : ''
  const officialSplash = hasOfficial ? `./art/${id}${suffix}_splash.webp` : undefined
  const officialAvatar = hasOfficial ? `./art/${id}${suffix}_avatar.webp` : undefined

  return {
    resonatorId: id,
    splashSrc: custom?.splashDataUrl || officialSplash,
    avatarSrc: custom?.avatarDataUrl || officialAvatar || custom?.splashDataUrl,
    artist: custom?.artist || (hasOfficial ? (useAlt ? `官方皮肤 · ${altMeta.skinName}` : '官方原画 · Kuro Games') : undefined),
    pixivId: custom?.pixivId,
    isCustom: Boolean(custom?.splashDataUrl || custom?.avatarDataUrl),
    isTransparentCutout: !custom?.splashDataUrl && hasOfficial,
    altSkin: altMeta ? { ...altMeta, active: useAlt } : undefined
  }
}
