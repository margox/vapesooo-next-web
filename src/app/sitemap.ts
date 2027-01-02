import { brandToSlug } from '@/lib/brand'
import type { MetadataRoute } from 'next'
import { locales } from '@/locales'
import { brandNames, productsMap } from '@/data/index'
import { getArticleLocales, getArticles } from '@/data/articles'
import { getLanguageAlternates, getLocalizedUrl } from '@/lib/seo'

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

const localizedEntries = (
  path: string,
  changeFrequency: ChangeFrequency,
  priority: number,
  lastModified?: string,
  availableLocales: readonly string[] = locales
): MetadataRoute.Sitemap =>
  availableLocales.map((locale) => ({
    url: getLocalizedUrl(locale, path),
    ...(lastModified ? { lastModified } : {}),
    changeFrequency,
    priority,
    alternates: {
      languages: getLanguageAlternates(path, availableLocales),
    },
  }))

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = []

  // Exclude articles explicitly marked noindex (e.g. legacy scraped posts) from sitemap
  const guides = getArticles('evergreen').filter((article) => !article.noindex)
  const news = getArticles('news').filter((article) => !article.noindex)
  const latestGuideModified = guides[0]?.updatedAt || guides[0]?.publishedAt
  const latestNewsModified = news[0]?.updatedAt || news[0]?.publishedAt

  // Omit synthetic build-time lastModified on static/catalog routes so Googlebot
  // does not ignore our sitemap lastmod signal after every CI deployment.
  entries.push(...localizedEntries('', 'weekly', 1))
  entries.push(...localizedEntries('/products', 'weekly', 0.9))
  entries.push(...localizedEntries('/brands', 'weekly', 0.8))
  entries.push(...localizedEntries('/guides', 'weekly', 0.8, latestGuideModified))
  entries.push(...localizedEntries('/news', 'daily', 0.8, latestNewsModified))
  entries.push(...localizedEntries('/about', 'monthly', 0.6))
  entries.push(...localizedEntries('/faq', 'monthly', 0.6))
  entries.push(...localizedEntries('/contact', 'monthly', 0.5))

  for (const brandName of brandNames) {
    entries.push(...localizedEntries(`/products/brand/${brandToSlug(brandName)}`, 'weekly', 0.8))
  }

  for (const slug of Object.keys(productsMap)) {
    entries.push(...localizedEntries(`/products/${slug}`, 'monthly', 0.7))
  }

  for (const guide of guides) {
    entries.push(
      ...localizedEntries(
        `/guides/${guide.slug}`,
        'monthly',
        0.7,
        guide.updatedAt || guide.publishedAt,
        getArticleLocales(guide)
      )
    )
  }

  for (const item of news) {
    entries.push(
      ...localizedEntries(
        `/news/${item.slug}`,
        'monthly',
        0.6,
        item.updatedAt || item.publishedAt,
        getArticleLocales(item)
      )
    )
  }

  return entries
}
