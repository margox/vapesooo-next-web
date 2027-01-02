import { brandToSlug } from '@/lib/brand'
import ImageSlider from '@/components/ImageSlider'
import { LocalizedLink } from '@/components/Link'
import ProductCard from '@/components/ProductCard'
import { products as productsData, productsMap } from '@/data/index'
import ProductAskButton from '@/components/ProductAskButton'
import ProductBuyNowButton from '@/components/ProductBuyNowButton'
import ShippingInfoCard from '@/components/ShippingInfoCard'
import { Locales, t } from '@/locales'
import { createPageMetadata, createSeoDescription, getLocalizedUrl } from '@/lib/seo'
import { getLocalizedPath } from '@/lib/localePath'
import { notFound, permanentRedirect } from 'next/navigation'
import Image from 'next/image'
import type { Product } from '@/types/products'

// Import Swiper styles
import 'swiper/css'
import 'swiper/css/navigation'
import 'swiper/css/pagination'

// Keep the large product catalog out of the deployment bundle. Product pages are
// generated on first request and then cached by the platform.
export const revalidate = 86400

export function generateStaticParams() {
  return []
}

const demoteEmbeddedH1 = (content: string) => content.replace(/<(\/?)h1(\s|>)/gi, '<$1h2$2')

// Recover traffic from discontinued supplier catalog slugs (51 legacy slugs with GSC clicks/impressions)
const getDiscontinuedProductRedirectPath = (slug: string): string | null => {
  const s = slug.toLowerCase()
  if (s.startsWith('jnr-shisha-')) return '/products/jnr-shisha-hookah-70k'
  if (s.startsWith('jnr-lila-kiss')) return '/products/jnr-lila-kiss'
  if (s.startsWith('jnr-falcon')) return '/products/jnr-falcon-x'
  if (s.startsWith('jnr-mega-box')) return '/products/jnr-mega-box'
  if (s.startsWith('jnr-')) return '/products/brand/jnr'
  if (s.startsWith('vozol-vista-')) return '/products/vozol-vista-40000'
  if (s.startsWith('vozol-')) return '/products/brand/vozol'
  return null
}

function RelatedProducts({ products, locale, brandName }: { products: Product[]; locale: string; brandName: string }) {
  if (products.length === 0) return null

  return (
    <section className="mt-14 border-t border-gray-200 pt-10 dark:border-gray-700">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
          {t(locale as Locales, 'common.brandProducts', { brand: brandName })}
        </h2>
        <LocalizedLink
          href={`/products/brand/${brandToSlug(brandName)}`}
          className="text-sm font-medium text-lime-700 hover:text-lime-800">
          {t(locale as Locales, 'common.viewAllProducts')}
        </LocalizedLink>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.slug} product={product} locale={locale} />
        ))}
      </div>
    </section>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; locale: string }> }) {
  const { slug, locale } = await params
  const product = productsMap[slug]

  if (!product) {
    return {
      title: 'Product Not Found',
      robots: { index: false, follow: false },
    }
  }

  const localizedSeo = product.seo?.[locale as Locales]
  return createPageMetadata({
    locale: locale as Locales,
    path: `/products/${slug}`,
    title: localizedSeo?.title || product.title || product.name,
    description: createSeoDescription(localizedSeo?.description || product.raw_seo?.description || product.name),
    keywords: localizedSeo?.keywords || product.raw_seo?.keywords,
    images: product.images.slice(0, 4).map((image) => image.url),
  })
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string; locale: string }> }) {
  const { locale, slug } = await params
  const product = productsMap[slug]

  if (!product) {
    const fallbackPath = getDiscontinuedProductRedirectPath(slug)
    if (fallbackPath) {
      permanentRedirect(getLocalizedPath(locale, fallbackPath))
    }
    notFound()
  }

  const brandName = product.brand
  const localizedSeo = product.seo?.[locale as Locales]
  const productDescription = createSeoDescription(
    localizedSeo?.description || product.raw_seo?.description || product.name
  )
  const relatedProducts = productsData[brandName].products.filter((item) => item.slug !== slug).slice(0, 4)
  const productUrl = getLocalizedUrl(locale, `/products/${slug}`)
  const productJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title || product.name,
    sku: product.slug,
    category: 'Disposable Vape',
    description: productDescription,
    image: product.images.map((image) => image.url),
    brand: { '@type': 'Brand', name: brandName },
    audience: { '@type': 'PeopleAudience', suggestedMinAge: 21 },
    url: productUrl,
    inLanguage: locale,
    manufacturer: { '@type': 'Organization', name: brandName },
    ...(product.puffs
      ? {
          additionalProperty: [
            { '@type': 'PropertyValue', name: 'Puff Count', value: String(product.puffs) },
          ],
        }
      : {}),
  }
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t(locale as Locales, 'common.home'), item: getLocalizedUrl(locale) },
      {
        '@type': 'ListItem',
        position: 2,
        name: t(locale as Locales, 'common.products'),
        item: getLocalizedUrl(locale, '/products'),
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: brandName,
        item: getLocalizedUrl(locale, `/products/brand/${brandToSlug(brandName)}`),
      },
      { '@type': 'ListItem', position: 4, name: product.title || product.name, item: productUrl },
    ],
  }
  const faqItems = product.faq?.[locale as Locales] || product.faq?.[Locales.EN] || []
  const faqJsonLd =
    faqItems.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqItems.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.a,
            },
          })),
        }
      : null

  const structuredDataScripts = (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {faqJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      )}
    </>
  )

  if (product.bigscreen) {
    return (
      <div className="max-w-[1920px] mx-auto">
        {structuredDataScripts}
        <div className="container mx-auto px-4 py-8">
          <nav className="mb-4 flex flex-wrap gap-2 text-sm text-gray-500">
            <LocalizedLink href="/">{t(locale as Locales, 'common.home')}</LocalizedLink>
            <span>/</span>
            <LocalizedLink href={`/products/brand/${brandToSlug(brandName)}`}>{brandName}</LocalizedLink>
          </nav>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{product.title || product.name}</h1>
        </div>
        {product.images.map((image) => (
          <div key={image.url} className="w-full h-full">
            <Image
              alt={image.alt}
              className="w-full h-auto"
              src={image.url + '?imageMogr2/format/webp/thumbnail/1920x'}
              width={1920}
              height={1080}
              unoptimized
            />
          </div>
        ))}
        <div className="h-8" />
        <ProductAskButton sticky productTitle={product.title || product.name} locale={locale as Locales} />
        <div className="container mx-auto px-4 pb-12">
          <RelatedProducts products={relatedProducts} locale={locale} brandName={brandName} />
        </div>
      </div>
    )
  }

  // Get content based on locale or fall back to default
  const descriptionContent = product.content?.[locale as Locales] || product.content?.[Locales.EN]

  return (
    <div className="container mx-auto px-4 py-8">
      {structuredDataScripts}
      {/* Breadcrumb */}

      <div className="flex flex-col lg:flex-row">
        <div className="w-full lg:w-1/2 lg:pr-8 mb-8 lg:mb-0">
          <ImageSlider images={product.images} />
        </div>
        <div className="w-full lg:w-1/2">
          <nav className="flex mb-8 text-sm">
            <LocalizedLink
              href="/"
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
              {t(locale as Locales, 'common.home')}
            </LocalizedLink>
            <span className="mx-2 text-gray-500 dark:text-gray-400">/</span>
            <LocalizedLink
              href="/products"
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
              {t(locale as Locales, 'common.products')}
            </LocalizedLink>
            <span className="mx-2 text-gray-500 dark:text-gray-400">/</span>
            <LocalizedLink
              href={`/products/brand/${brandToSlug(brandName)}`}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
              {t(locale as Locales, 'common.brandProducts', { brand: brandName })}
            </LocalizedLink>
          </nav>
          <h1 className="text-3xl font-bold mb-4 text-gray-900 dark:text-white">{product.title || product.name}</h1>
          <p
            className="text-lg mb-6 text-gray-700 dark:text-gray-300"
            dangerouslySetInnerHTML={{ __html: product.excerpt[locale as Locales] }}
          />
          {(product.shippingNote?.[locale as Locales] || product.shippingNote?.[Locales.EN]) && (
            <div
              role="note"
              className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
              {product.shippingNote?.[locale as Locales] || product.shippingNote?.[Locales.EN]}
            </div>
          )}
          <ShippingInfoCard />
          <div className="mb-8 flex flex-wrap items-center gap-3">
            <ProductAskButton productTitle={product.title || product.name} locale={locale as Locales} />
            <ProductBuyNowButton productSlug={slug} locale={locale as Locales} />
          </div>
        </div>
      </div>

      {/* Product Description */}
      {descriptionContent && (
        <div className="mt-12 bg-white dark:bg-gray-800 rounded-lg shadow-md p-6">
          <div
            className="prose dark:prose-invert max-w-none whitespace-pre-wrap"
            dangerouslySetInnerHTML={{ __html: demoteEmbeddedH1(descriptionContent) }}
          />
        </div>
      )}

      {/* Product FAQ Section */}
      {faqItems.length > 0 && (
        <section className="mt-12 rounded-lg border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800">
          <h2 className="mb-6 text-2xl font-bold text-gray-900 dark:text-white">
            {t(locale as Locales, 'common.faq') !== 'common.faq' ? t(locale as Locales, 'common.faq') : 'FAQ'}
          </h2>
          <dl className="divide-y divide-gray-200 dark:divide-gray-700">
            {faqItems.map((item) => (
              <div key={item.q} className="py-4 first:pt-0 last:pb-0">
                <dt className="text-base font-semibold text-gray-900 dark:text-white">{item.q}</dt>
                <dd className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <RelatedProducts products={relatedProducts} locale={locale} brandName={brandName} />
    </div>
  )
}
