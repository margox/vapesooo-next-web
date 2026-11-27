/**
 * STAGBAR 官方站链接映射（2026-11-27）。
 *
 * 背景：Vapesooo 上 STAGBAR 系列产品的卡片/菜单/轮播原本全部指向
 * https://stagbaronline.com 首页（同一域名、同一锚文本重复 10 次）。
 * 对搜索引擎来说，站内第一条之后的全站链接只会算一次，重复指向首页
 * 既浪费锚文本，也不利于把「型号名 → 对应产品页」的相关性传过去。
 *
 * 这里把 slug 映射到官方站的具体产品页，并按语言加前缀；
 * 官网不存在的语言（fr/pt/ru 等）回落到英文根路径。
 * 已停产的旧型号（jagger / nexus / gemini / king / pulse / triple）
 * 统一指向产品目录页，避免落到 404。
 */

const STAGBAR_ORIGIN = 'https://stagbaronline.com'

/** STAGBAR 官网实际提供翻译的语言 */
const STAGBAR_LOCALES = new Set(['de', 'it', 'pl', 'es', 'hu'])

/** vapesooo 的 STAGBAR 产品 slug → 官网产品路径 */
const STAGBAR_PRODUCT_PATHS: Record<string, string> = {
  'stagbar-switch-240k-puffs': '/products/stagbar-switch-240k',
  'stagbar-switch-240k-pod': '/products/stagbar-switch-pod-240k',
  'stagbar-6in1-180k-puffs': '/products/stagbar-6in1-180k',
  'stagbar-4in1-80k-puffs': '/products/stagbar-4in1-80k',
  'stagbar-storm-50k-puffs': '/products/stagbar-storm-50k',
}

export function stagbarLocalePrefix(locale?: string): string {
  return locale && STAGBAR_LOCALES.has(locale) ? `/${locale}` : ''
}

export function stagbarCatalogUrl(locale?: string): string {
  return `${STAGBAR_ORIGIN}${stagbarLocalePrefix(locale)}/products`
}

export function stagbarProductUrl(slug: string | undefined, locale?: string): string {
  const key = slug?.toLowerCase() ?? ''
  const path = STAGBAR_PRODUCT_PATHS[key]
  return `${STAGBAR_ORIGIN}${stagbarLocalePrefix(locale)}${path ?? '/products'}`
}
