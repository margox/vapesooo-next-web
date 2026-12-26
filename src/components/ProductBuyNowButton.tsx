import { Locales, t } from '@/locales'
import { getRetailShopProductUrl } from '@/lib/retailShop'

export default function ProductBuyNowButton({
  productSlug,
  locale,
}: {
  productSlug: string
  locale: Locales
}) {
  const href = getRetailShopProductUrl(productSlug, locale)
  if (!href) return null

  return (
    <a
      href={href}
      className="inline-block bg-slate-900 hover:bg-slate-800 text-white px-6 py-3 rounded-md font-medium"
      data-retail-shop-link="true">
      {t(locale, 'common.buyNow')}
    </a>
  )
}
