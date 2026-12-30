import ArticleCard from '@/components/ArticleCard'
import { getArticles } from '@/data/articles'
import { Locales, t } from '@/locales'
import { createPageMetadata, getLocalizedUrl } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  return createPageMetadata({
    locale: locale as Locales,
    path: '/news',
    title: t(locale as Locales, 'articles.newsTitle'),
    description: t(locale as Locales, 'articles.newsSubtitle'),
  })
}

export default async function NewsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const news = getArticles('news')
  const [featured, ...rest] = news
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: t(locale as Locales, 'articles.newsTitle'),
    description: t(locale as Locales, 'articles.newsSubtitle'),
    url: getLocalizedUrl(locale, '/news'),
    inLanguage: locale,
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      <header className="mb-8">
        <h1 className="mb-3 text-3xl font-extrabold text-gray-900 dark:text-white">
          {t(locale as Locales, 'articles.newsTitle')}
        </h1>
        <p className="max-w-3xl text-base leading-7 text-gray-600 dark:text-gray-300">
          {t(locale as Locales, 'articles.newsSubtitle')}
        </p>
      </header>

      {news.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 px-4 py-10 text-center text-gray-500 dark:border-gray-600 dark:text-gray-400">
          {t(locale as Locales, 'articles.emptyNews')}
        </p>
      ) : (
        <>
          <div className="mb-6">
            <ArticleCard article={featured} locale={locale as Locales} featured />
          </div>
          {rest.length > 0 && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((article) => (
                <ArticleCard key={article.slug} article={article} locale={locale as Locales} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
