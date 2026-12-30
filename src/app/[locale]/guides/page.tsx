import ArticleCard from '@/components/ArticleCard'
import { getArticles } from '@/data/articles'
import { Locales, t } from '@/locales'
import { createPageMetadata, getLocalizedUrl } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const title = t(locale as Locales, 'articles.guidesTitle')
  return createPageMetadata({
    locale: locale as Locales,
    path: '/guides',
    title,
    description: t(locale as Locales, 'articles.guidesSubtitle'),
  })
}

export default async function GuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const guides = getArticles('evergreen')
  const [featured, ...rest] = guides
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: t(locale as Locales, 'articles.guidesTitle'),
    description: t(locale as Locales, 'articles.guidesSubtitle'),
    url: getLocalizedUrl(locale, '/guides'),
    inLanguage: locale,
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }} />
      <header className="mb-8">
        <h1 className="mb-3 text-3xl font-extrabold text-gray-900 dark:text-white">
          {t(locale as Locales, 'articles.guidesTitle')}
        </h1>
        <p className="max-w-3xl text-base leading-7 text-gray-600 dark:text-gray-300">
          {t(locale as Locales, 'articles.guidesSubtitle')}
        </p>
      </header>

      {guides.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 px-4 py-10 text-center text-gray-500 dark:border-gray-600 dark:text-gray-400">
          {t(locale as Locales, 'articles.emptyGuides')}
        </p>
      ) : (
        <>
          <div className="mb-6">
            <ArticleCard article={featured} locale={locale as Locales} featured />
          </div>
          {rest.length > 0 && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((guide) => (
                <ArticleCard key={guide.slug} article={guide} locale={locale as Locales} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
