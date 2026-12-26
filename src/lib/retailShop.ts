/**
 * Link from vapesooo brand pages to the dedicated Poland retail shop (24vape).
 *
 * The Buy Now button is shown for products sold in the retail shop and points
 * to the matching 24vapeonline.com product detail page. The env var is optional
 * and can override the default retail shop URL.
 */
const RETAIL_SHOP_BASE_URL = (process.env.NEXT_PUBLIC_24VAPE_URL || 'https://24vapeonline.com')
  .trim()
  .replace(/\/+$/, '')

const RETAIL_SHOP_PRODUCT_SLUGS: Record<string, string> = {
  'hifancy-dream-45000': 'hifancy-dream-45000',
  'hifancy-space-50000': 'hifancy-space-50000',
  'hifancy-super-70000': 'hifancy-super-70000',
  'merry-mi-blade-30000': 'merry-mi-blade-30000',
}

export function getRetailShopProductUrl(productSlug: string, locale: string): string | null {
  if (!RETAIL_SHOP_BASE_URL) return null

  const retailSlug = RETAIL_SHOP_PRODUCT_SLUGS[productSlug]
  if (!retailSlug) return null

  // The retail shop is Polish-first; other vapesooo locales go to its English page.
  const localePrefix = locale === 'pl' ? '' : '/en'
  return `${RETAIL_SHOP_BASE_URL}${localePrefix}/products/${retailSlug}`
}
