import { brandToSlug } from '@/lib/brand'
import Image from 'next/image'
import { LocalizedLink } from '@/components/Link'
import { getVisibleBrandNames, products as productsData, sortBrandsForDisplay } from '@/data/index'
import { t, Locales } from '@/locales'
import { createPageMetadata, getLocalizedUrl, SITE_NAME } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const loc = locale as Locales
  const title = t(loc, 'common.allBrands')

  return createPageMetadata({
    locale: loc,
    path: '/brands',
    title,
    description: `${title} — ${t(loc, 'meta.description')}`,
  })
}

export default async function BrandsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const loc = locale as Locales
  const brands = getVisibleBrandNames(locale).sort(sortBrandsForDisplay)
  const productsLabel = t(loc, 'common.products')
  const title = t(loc, 'common.allBrands')
  const pageUrl = getLocalizedUrl(locale, '/brands')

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
      <h1 className="mb-8 text-2xl font-bold text-gray-800 dark:text-white">{title}</h1>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {brands.map((brand) => {
          const brandData = productsData[brand]
          const cover = brandData.products[0]?.images?.[0]?.url
          const total = brandData.products.length

          return (
            <LocalizedLink
              key={brand}
              href={`/products/brand/${brandToSlug(brand)}`}
              className="group relative block aspect-[4/3] overflow-hidden rounded-xl border border-gray-200 bg-white transition-all hover:-translate-y-0.5 hover:border-lime-600 hover:shadow-md dark:border-gray-700 dark:bg-gray-800">
              {cover && (
                <Image
                  src={cover}
                  alt={brand}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  className="object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 px-3 text-center transition-colors duration-300 group-hover:bg-black/40">
                <span className="max-w-full break-words text-2xl font-extrabold uppercase leading-tight tracking-wide text-lime-400 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] sm:text-3xl">
                  {brand}
                </span>
                <span className="text-sm text-white/85 sm:text-base">
                  {total} {productsLabel}
                </span>
              </div>
            </LocalizedLink>
          )
        })}
      </div>
    </div>
  )
}
