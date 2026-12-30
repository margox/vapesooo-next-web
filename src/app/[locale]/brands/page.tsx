import Image from 'next/image'
import { ArrowRightIcon } from '@heroicons/react/24/outline'
import { LocalizedLink } from '@/components/Link'
import { getVisibleBrandNames, products as productsData, sortBrandsForDisplay } from '@/data/index'
import { t, Locales } from '@/locales'
import { createPageMetadata } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const title = t(locale as Locales, 'common.allBrands')

  return createPageMetadata({
    locale: locale as Locales,
    path: '/brands',
    title,
    description: `${title} - Vapesooo`,
  })
}

export default async function BrandsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const brands = getVisibleBrandNames(locale).sort(sortBrandsForDisplay)
  const productsLabel = t(locale as Locales, 'common.products')

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="mb-8 text-2xl font-bold text-gray-800 dark:text-white">
        {t(locale as Locales, 'common.allBrands')}
      </h1>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {brands.map((brand) => {
          const brandData = productsData[brand]
          const cover = brandData.products[0]?.images?.[0]?.url
          const total = brandData.products.length

          return (
            <LocalizedLink
              key={brand}
              href={`/products/brand/${brand.toLowerCase()}`}
              className="group overflow-hidden rounded-xl border border-gray-200 bg-white transition-all hover:-translate-y-0.5 hover:border-lime-600 hover:shadow-md dark:border-gray-700 dark:bg-gray-800">
              {cover && (
                <div className="relative aspect-[4/3] overflow-hidden bg-gray-50 dark:bg-gray-700">
                  <Image
                    src={cover}
                    alt={brand}
                    fill
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                    className="object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-700">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold uppercase text-gray-900 dark:text-white">
                    {brand}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {total} {productsLabel}
                  </div>
                </div>
                <ArrowRightIcon className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-lime-600" />
              </div>
            </LocalizedLink>
          )
        })}
      </div>
    </div>
  )
}
