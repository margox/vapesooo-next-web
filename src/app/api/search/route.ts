import { brandToSlug } from '@/lib/brand'
import { NextRequest, NextResponse } from 'next/server'
import { getVisibleBrandNames, products as productsData, sortBrandsForDisplay } from '@/data/index'
import { getArticles } from '@/data/articles'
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
    return NextResponse.json({ brands: [], products: [], guides: [], news: [] })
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
      slug: brandToSlug(brand),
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

  // Guides and daily news articles
  const articleMatches = (type: 'evergreen' | 'news') =>
    getArticles(type)
      .map((article) => {
        const content = article.locales[locale] || article.locales.en
        const haystack = `${content.title} ${content.summary} ${(article.tags || []).join(' ')}`
        if (!matches(haystack)) return null
        return {
          slug: article.slug,
          href: `${type === 'news' ? '/news' : '/guides'}/${article.slug}`,
          title: content.title,
          summary: content.summary.slice(0, 140),
          date: article.publishedAt,
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 8)
  const guides = articleMatches('evergreen')
  const news = articleMatches('news')

  return NextResponse.json({ brands, products, guides, news })
}
