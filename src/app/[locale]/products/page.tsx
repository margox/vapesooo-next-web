import ProductCard from '@/components/ProductCard'
import { getVisibleProducts } from '@/data/index'
import { t, Locales } from '@/locales'
import { createPageMetadata, getLocalizedUrl, SITE_NAME } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const loc = locale as Locales
  const title = t(loc, 'common.allProducts')
  const siteDesc = t(loc, 'meta.description')

  return createPageMetadata({
    locale: loc,
    path: '/products',
    title,
    description: `${title} — ${siteDesc}`,
  })
}

export default async function ProductsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const loc = locale as Locales
  const allProducts = getVisibleProducts(locale)
  const title = t(loc, 'common.allProducts')
  const pageUrl = getLocalizedUrl(locale, '/products')

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: `${title} | ${SITE_NAME}`,
        description: `${title} — ${t(loc, 'meta.description')}`,
        url: pageUrl,
        inLanguage: locale,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: t(loc, 'common.home'), item: getLocalizedUrl(locale) },
          { '@type': 'ListItem', position: 2, name: title, item: pageUrl },
        ],
      },
    ],
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1 className="text-2xl font-bold mb-3 text-gray-800 dark:text-white">{title}</h1>
      <p className="mb-8 max-w-3xl text-sm leading-6 text-gray-600 dark:text-gray-300">{t(loc, 'meta.description')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {allProducts.map((product) => (
          <ProductCard key={product.slug} product={product} locale={locale} />
        ))}
      </div>
    </div>
  )
}
