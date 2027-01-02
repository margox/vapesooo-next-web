import Image from 'next/image'
import { notFound } from 'next/navigation'
import { ArrowRightIcon, CalendarDaysIcon, ClockIcon, LinkIcon } from '@heroicons/react/24/outline'
import { LocalizedLink } from '@/components/Link'
import ArticleBody from '@/components/ArticleBody'
import ArticleCard from '@/components/ArticleCard'
import ProductCard from '@/components/ProductCard'
import { productsMap } from '@/data/index'
import { getArticles } from '@/data/articles'
import {
  extractFaq,
  extractToc,
  formatArticleDate,
  getArticleContent,
  getReadingMinutes,
} from '@/lib/articles'
import { getLocalizedUrl, SITE_NAME, SITE_URL } from '@/lib/seo'
import { Locales, t } from '@/locales'
import type { Article } from '@/types/articles'

interface ArticlePageProps {
  article: Article
  locale: Locales
}

export default function ArticlePage({ article, locale }: ArticlePageProps) {
  const content = article.locales[locale] || article.locales.en
  if (!content) notFound()

  const isNews = article.type === 'news'
  const basePath = isNews ? '/news' : '/guides'
  const canonicalPath = `${basePath}/${article.slug}`
  const content2 = getArticleContent(article, locale)
  const minutes = getReadingMinutes(content2)
  const publishedLabel = formatArticleDate(article.publishedAt, locale)
  const updatedLabel = article.updatedAt ? formatArticleDate(article.updatedAt, locale) : ''
  const toc = content2.format === 'html' ? [] : extractToc(content2.body)
  const faq = content2.format === 'html' ? [] : extractFaq(content2.body)

  const related = getArticles(article.type)
    .filter((item) => item.slug !== article.slug)
    .slice(0, 3)

  const relatedProducts = !isNews
    ? (article.relatedProducts || [])
        .map((slug) => productsMap[slug])
        .filter((product): product is NonNullable<typeof product> => Boolean(product))
        .slice(0, 4)
    : []

  const articleUrl = getLocalizedUrl(locale, canonicalPath)
  const homeUrl = getLocalizedUrl(locale)
  const sectionUrl = getLocalizedUrl(locale, basePath)
  const sectionLabel = t(locale, isNews ? 'common.news' : 'common.guides')

  const coverImageUrl = article.coverImage
    ? article.coverImage.startsWith('http')
      ? article.coverImage
      : `${SITE_URL}${article.coverImage}`
    : undefined

  const articleJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': isNews ? 'NewsArticle' : 'Article',
    headline: content2.title,
    description: content2.summary,
    inLanguage: locale,
    url: articleUrl,
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
    datePublished: article.publishedAt,
    ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
    ...(coverImageUrl ? { image: [coverImageUrl] } : {}),
    author: { '@type': 'Organization', name: article.author || 'Vapesooo Editorial', url: homeUrl },
    publisher: { '@type': 'Organization', name: SITE_NAME, url: homeUrl },
    ...(article.category ? { articleSection: article.category } : {}),
    ...(article.tags?.length ? { keywords: article.tags.join(', ') } : {}),
  }

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t(locale, 'common.home'), item: homeUrl },
      { '@type': 'ListItem', position: 2, name: sectionLabel, item: sectionUrl },
      { '@type': 'ListItem', position: 3, name: content2.title, item: articleUrl },
    ],
  }

  const faqJsonLd =
    faq.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faq.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: { '@type': 'Answer', text: item.answer },
          })),
        }
      : null

  return (
    <div className="container mx-auto px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {faqJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      )}

      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <LocalizedLink href="/" className="hover:text-lime-700">
          {t(locale, 'common.home')}
        </LocalizedLink>
        <span>/</span>
        <LocalizedLink href={basePath} className="hover:text-lime-700">
          {sectionLabel}
        </LocalizedLink>
        <span>/</span>
        <span className="line-clamp-1 text-gray-700 dark:text-gray-300">{content2.title}</span>
      </nav>

      <article className="mx-auto max-w-4xl">
        <header className="mb-8">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-lime-700 dark:text-lime-400">
            <LocalizedLink
              href={basePath}
              className="rounded-full bg-lime-50 px-3 py-1 hover:bg-lime-100 dark:bg-lime-900/30">
              {article.category ? article.category.replace(/-/g, ' ') : sectionLabel}
            </LocalizedLink>
            {publishedLabel && (
              <span className="inline-flex items-center gap-1 font-normal normal-case text-gray-500 dark:text-gray-400">
                <CalendarDaysIcon className="h-4 w-4" />
                {publishedLabel}
              </span>
            )}
            {updatedLabel && updatedLabel !== publishedLabel && (
              <span className="font-normal normal-case text-gray-500 dark:text-gray-400">
                · {t(locale, 'articles.updatedOn')} {updatedLabel}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-normal normal-case text-gray-500 dark:text-gray-400">
              <ClockIcon className="h-4 w-4" />
              {t(locale, 'articles.readingTime', { minutes: String(minutes) })}
            </span>
          </div>
          <h1 className="mb-4 text-3xl font-extrabold leading-tight text-gray-900 dark:text-white sm:text-4xl">
            {content2.title}
          </h1>
          <p className="text-lg leading-relaxed text-gray-600 dark:text-gray-300">{content2.summary}</p>
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            {t(locale, 'articles.byAuthor')} <span className="font-medium text-gray-700 dark:text-gray-200">{article.author || 'Vapesooo Editorial'}</span>
          </p>
        </header>

        {article.coverImage && (
          <figure className="mb-8">
            <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800">
              <Image
                src={article.coverImage}
                alt={content2.title}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 896px"
                className="object-cover"
              />
            </div>
            {article.imageCredit && (
              <figcaption className="mt-2 text-right text-xs text-gray-500 dark:text-gray-400">
                {t(locale, 'articles.imageCredit')}: {article.imageCredit}
              </figcaption>
            )}
          </figure>
        )}

        <div className={toc.length >= 3 ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-10' : ''}>
          <div className="min-w-0">
            <ArticleBody body={content2.body} locale={locale} format={content2.format} />

            {isNews && article.sources && article.sources.length > 0 && (
              <section className="mt-10 rounded-xl border border-gray-200 bg-gray-50 p-5 dark:border-gray-700 dark:bg-gray-800/60">
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
                  <LinkIcon className="h-5 w-5 text-lime-600" />
                  {t(locale, 'articles.sources')}
                </h2>
                <ul className="space-y-2 text-sm">
                  {article.sources.map((source) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="break-words text-lime-700 underline hover:text-lime-800 dark:text-lime-400">
                        {source.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {isNews && (
              <p className="mt-6 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                {t(locale, 'articles.newsDisclaimer')}
              </p>
            )}
          </div>

          {toc.length >= 3 && (
            <aside className="mt-10 lg:mt-0">
              <div className="lg:sticky lg:top-24 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/60">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  {t(locale, 'articles.toc')}
                </div>
                <ul className="space-y-1.5 text-sm">
                  {toc
                    .filter((item) => item.level === 2)
                    .map((item) => (
                      <li key={item.id}>
                        <a href={`#${item.id}`} className="text-gray-700 hover:text-lime-700 dark:text-gray-300">
                          {item.text}
                        </a>
                      </li>
                    ))}
                </ul>
              </div>
            </aside>
          )}
        </div>
      </article>

      {relatedProducts.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-6 text-2xl font-bold text-gray-900 dark:text-white">
            {t(locale, 'articles.relatedProducts')}
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.map((product) => (
              <ProductCard key={product.slug} product={product} locale={locale} />
            ))}
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className="mt-14">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
              {t(locale, isNews ? 'articles.relatedNews' : 'articles.relatedGuides')}
            </h2>
            <LocalizedLink
              href={basePath}
              className="flex items-center gap-1 text-sm font-semibold text-lime-700 hover:text-lime-800 dark:text-lime-400">
              {t(locale, isNews ? 'articles.viewAllNews' : 'articles.viewAllGuides')}
              <ArrowRightIcon className="h-4 w-4" />
            </LocalizedLink>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.slug} article={item} locale={locale} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
