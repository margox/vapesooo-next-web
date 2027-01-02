import { NextResponse, NextRequest } from 'next/server'
import { Locales, locales } from '@/locales'

const STATIC_PREFIXES = ['/_next/', '/api/', '/images/', '/.well-known/']
const STATIC_PATHS = ['/favicon.ico', '/robots.txt', '/sitemap.xml', '/llms.txt']

// Legacy news URLs kept from the old /news/<brand>/<slug> structure (301 to the new sections).
const LEGACY_GUIDE_SLUGS = new Set([
  'hifancy-what-are-dual-flavor-vape-devices',
  'hifancy-the-evolution-of-vape-a-journey-from-vapor-to-cultural-phenomenon',
  'hifancy-history-of-electronic-cigarettes-in-china',
  'hifancy-juul-revolutionizing-vaping-with-innovation-and-controversy',
  'hifancy-hifancy-storm-40000-ultimate-disposable-vape',
  'hifancy-what-you-need-to-know-about-vegetable-glycerine-in-e-liquids',
  'hifancy-how-do-vape-pen-batteries-work-understanding-the-science-behind-it',
  'hifancy-understanding-the-structure-of-disposable-e-cigarettes',
])
const LEGACY_NEWS_SLUGS = new Set([
  'allbar-solar-powered-solaris-25000-puffs-vape-revie-84989828',
  'allbar-what-is-the-review-of-elfbar-raya-d3-pro-84960327',
  'allbar-how-about-the-elfbar-bc20000-vape-84960371',
  'allbar-how-do-you-evaluate-elf-bar-ice-king-30000-puf-84946898',
])

const getLegacyRedirectPath = (pathname: string): string | null => {
  const segments = pathname.split('/').filter(Boolean)
  let localePrefix = ''
  if (segments[0] && locales.includes(segments[0] as Locales)) {
    localePrefix = `/${segments.shift()}`
  }
  if (segments[0] !== 'news' || !segments[1]) return null
  const [, brand, slug] = segments
  if (brand === 'hifancy') {
    if (!slug) return `${localePrefix}/guides`
    if (!segments[3] && LEGACY_GUIDE_SLUGS.has(slug)) return `${localePrefix}/guides/${slug}`
    return null
  }
  if (brand === 'allbar') {
    if (!slug) return `${localePrefix}/news`
    if (!segments[3] && LEGACY_NEWS_SLUGS.has(slug)) return `${localePrefix}/news/${slug}`
    return null
  }
  if (brand === 'alibarbar' && segments.length <= 3) return `${localePrefix}/news`
  return null
}

export function middleware(request: NextRequest) {
  const hostname = request.headers.get('host')?.split(':')[0].toLowerCase()
  const forwardedProtocol = (
    request.headers.get('x-forwarded-proto') ||
    request.headers.get('x-forwarded-scheme') ||
    request.nextUrl.protocol.replace(':', '')
  )
    .split(',')[0]
    .trim()
    .toLowerCase()
  const isProductionHost = hostname === 'vapesooo.com' || hostname === 'www.vapesooo.com'

  if (isProductionHost && (hostname === 'www.vapesooo.com' || forwardedProtocol === 'http')) {
    const canonicalUrl = request.nextUrl.clone()
    canonicalUrl.protocol = 'https'
    canonicalUrl.hostname = 'vapesooo.com'
    canonicalUrl.port = ''
    return NextResponse.redirect(canonicalUrl, 301)
  }

  const pathname = request.nextUrl.pathname

  // Never rewrite Next.js internals, API routes, or static files.
  if (
    STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    STATIC_PATHS.includes(pathname) ||
    /\.[a-zA-Z0-9]+$/.test(pathname)
  ) {
    return NextResponse.next()
  }

  // The default locale (English) has no URL prefix.
  if (pathname === `/${Locales.EN}` || pathname.startsWith(`/${Locales.EN}/`)) {
    const canonicalUrl = request.nextUrl.clone()
    canonicalUrl.pathname = pathname.slice(`/${Locales.EN}`.length) || '/'
    return NextResponse.redirect(canonicalUrl, 301)
  }

  // Legacy brand news URLs (English unprefixed and locale-prefixed) → new Guides / News URLs.
  const legacyTarget = getLegacyRedirectPath(pathname)
  if (legacyTarget) {
    const legacyUrl = request.nextUrl.clone()
    legacyUrl.pathname = legacyTarget
    return NextResponse.redirect(legacyUrl, 301)
  }

  // Brand URLs use hyphenated slugs: old space/percent-encoded variants
  // (e.g. /products/brand/al%20fakher, /products/brand/rock%20me) 301 to /products/brand/al-fakher etc.
  const brandMatch = pathname.match(/^(?:\/[a-z]{2})?\/products\/brand\/([^/]+)\/?$/i)
  if (brandMatch) {
    let rawParam = brandMatch[1]
    try {
      rawParam = decodeURIComponent(rawParam)
    } catch {
      /* keep raw */
    }
    const slugified = rawParam.toLowerCase().trim().replace(/\s+/g, '-')
    if (slugified && slugified !== brandMatch[1]) {
      const brandUrl = request.nextUrl.clone()
      brandUrl.pathname = pathname.replace(/\/products\/brand\/[^/]+\/?$/, `/products/brand/${slugified}`)
      return NextResponse.redirect(brandUrl, 301)
    }
  }

  // Prefixed non-default locales are served as-is.
  const pathLocale = pathname.split('/')[1]
  if (locales.includes(pathLocale as Locales)) {
    return NextResponse.next()
  }

  // English URLs stay unprefixed while the [locale] route renders them internally.
  const rewriteUrl = request.nextUrl.clone()
  rewriteUrl.pathname = pathname === '/' ? `/${Locales.EN}` : `/${Locales.EN}${pathname}`
  return NextResponse.rewrite(rewriteUrl)
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
}
