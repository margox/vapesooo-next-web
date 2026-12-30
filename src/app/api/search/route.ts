import { NextRequest, NextResponse } from 'next/server'
import { getVisibleBrandNames, isBrandExcluded, products as productsData, sortBrandsForDisplay } from '@/data/index'
import { getNewsData } from '@/data/server'
import { Locales } from '@/locales'

export const dynamic = 'force-dynamic'

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const rawQuery = (searchParams.get('q') || '').trim()
  const localeParam = searchParams.get('locale') || Locales.EN
  const locale = (Object.values(Locales) as string[]).includes(localeParam) ? (localeParam as Locales) : Locales.EN

  if (!rawQuery) {
    return NextResponse.json({ brands: [], products: [], news: [] })
  }

  const tokens = normalize(rawQuery)
    .split(/\s+/)
    .filter(Boolean)
  const matches = (text: string) => {
    const haystack = normalize(text)
    return tokens.every((token) => haystack.includes(token))
  }
  const startsWithQuery = (text: string) => normalize(text).trim().startsWith(normalize(rawQuery))

  // Brands (visible for this locale, sorted by featured order)
  const visibleBrands = getVisibleBrandNames(locale).sort(sortBrandsForDisplay)
  const brands = visibleBrands
    .filter((brand) => matches(brand))
    .slice(0, 8)
    .map((brand) => ({
      name: brand,
      slug: brand.toLowerCase(),
      total: productsData[brand].products.length,
    }))

  // Products (title / brand / slug)
  const productMatches: Array<{ slug: string; title: string; brand: string; image?: string }> = []
  for (const brand of visibleBrands) {
    for (const product of productsData[brand].products) {
      const title = product.title || product.name || ''
      if (matches(`${title} ${brand} ${product.slug}`)) {
        productMatches.push({
          slug: product.slug,
          title,
          brand,
          image: product.images?.[0]?.url,
        })
      }
    }
  }
  productMatches.sort((a, b) => {
    const aStarts = startsWithQuery(a.title) ? 0 : 1
    const bStarts = startsWithQuery(b.title) ? 0 : 1
    return aStarts - bStarts
  })
  const products = productMatches.slice(0, 16)

  // News (localized title / description / brand)
  const newsMatches: Array<{ brand: string; slug: string; title: string; description: string; lastModified: number }> = []
  for (const brandNews of getNewsData()) {
    if (isBrandExcluded(locale, brandNews.brand)) continue
    for (const item of brandNews.news) {
      const content = item[locale] || item[Locales.EN]
      if (!content) continue
      if (matches(`${content.title} ${content.description} ${brandNews.brand}`)) {
        newsMatches.push({
          brand: brandNews.brand,
          slug: item.slug,
          title: content.title,
          description: (content.description || '').slice(0, 160),
          lastModified: item.lastModified ? new Date(item.lastModified).getTime() : 0,
        })
      }
    }
  }
  newsMatches.sort((a, b) => b.lastModified - a.lastModified)
  const news = newsMatches.slice(0, 8).map((item) => ({
    brand: item.brand,
    slug: item.slug,
    title: item.title,
    description: item.description,
  }))

  return NextResponse.json({ brands, products, news })
}
