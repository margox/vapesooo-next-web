import { brandToSlug } from '@/lib/brand'
import type { MetadataRoute } from 'next'
import { statSync } from 'fs'
import { join } from 'path'
import { locales } from '@/locales'
import { brandNames, productsMap } from '@/data/index'
import { getArticleLocales, getArticles } from '@/data/articles'
import { getLanguageAlternates, getLocalizedUrl } from '@/lib/seo'

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

const localizedEntries = (
  path: string,
  changeFrequency: ChangeFrequency,
  priority: number,
  lastModified: string,
  availableLocales: readonly string[] = locales
): MetadataRoute.Sitemap =>
  availableLocales.map((locale) => ({
    url: getLocalizedUrl(locale, path),
    lastModified,
    changeFrequency,
    priority,
    alternates: {
      languages: getLanguageAlternates(path, availableLocales),
    },
  }))

const fileLastModified = (...paths: string[]) =>
  new Date(Math.max(...paths.map((path) => statSync(join(process.cwd(), path)).mtimeMs))).toISOString()

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = []
  const pageLastModified = fileLastModified('src/app/[locale]/page.tsx', 'src/lib/seo.ts')
  const productsLastModified = fileLastModified('src/data/products.json')
  const aboutLastModified = fileLastModified('src/data/about.json', 'src/app/[locale]/about/page.tsx')
  const faqLastModified = fileLastModified('src/data/faq.json', 'src/app/[locale]/faq/page.tsx')
  const contactLastModified = fileLastModified('src/app/[locale]/contact/page.tsx')

  const guides = getArticles('evergreen')
  const news = getArticles('news')
  const latestGuideModified = guides[0]?.updatedAt || guides[0]?.publishedAt || pageLastModified
  const latestNewsModified = news[0]?.updatedAt || news[0]?.publishedAt || pageLastModified

  entries.push(...localizedEntries('', 'weekly', 1, pageLastModified))
  entries.push(...localizedEntries('/products', 'weekly', 0.9, productsLastModified))
  entries.push(...localizedEntries('/guides', 'weekly', 0.8, latestGuideModified))
  entries.push(...localizedEntries('/news', 'daily', 0.8, latestNewsModified))
  entries.push(...localizedEntries('/about', 'monthly', 0.6, aboutLastModified))
  entries.push(...localizedEntries('/faq', 'monthly', 0.6, faqLastModified))
  entries.push(...localizedEntries('/contact', 'monthly', 0.5, contactLastModified))

  for (const brandName of brandNames) {
    entries.push(
      ...localizedEntries(`/products/brand/${brandToSlug(brandName)}`, 'weekly', 0.8, productsLastModified)
    )
  }

  for (const slug of Object.keys(productsMap)) {
    entries.push(...localizedEntries(`/products/${slug}`, 'monthly', 0.7, productsLastModified))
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
