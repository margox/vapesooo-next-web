'use client'

import { brandToSlug } from '@/lib/brand'

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { usePathname, useParams } from 'next/navigation'
// import { useTheme } from './ThemeProvider'
import { Locales } from '@/locales'
import { LocalizedLink } from '@/components/Link'
import { getLocalizedPath } from '@/lib/localePath'
import { stagbarProductUrl } from '@/lib/stagbar-links'
import { useTranslation } from '@/hooks/useTranslation'
import { Bars3Icon, XMarkIcon, ChevronUpIcon, ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import SearchModal from '@/components/SearchModal'

const LOCALE_FLAGS = {
  [Locales.EN]: '🇬🇧',
  [Locales.FR]: '🇫🇷',
  [Locales.ES]: '🇪🇸',
  [Locales.DE]: '🇩🇪',
  [Locales.IT]: '🇮🇹',
  [Locales.PT]: '🇵🇹',
  [Locales.RU]: '🇷🇺',
  // [Locales.TR]: '🇹🇷',
  [Locales.PL]: '🇵🇱',
}

type UseAutoResetFlag = <T>(delay?: number) => [T | null, (value: T) => void]

const useAutoResetFlag: UseAutoResetFlag = <T,>(delay = 100) => {
  const [value, setValue] = useState<T | null>(null)

  useEffect(() => {
    const timeout = setTimeout(() => setValue(null), delay)
    return () => clearTimeout(timeout)
  }, [value, delay])

  return [value, setValue] as const
}

export interface HeaderBrand {
  name: string
  total: number
  products: Array<{ slug: string; title: string }>
}

interface HeaderProps {
  brands: HeaderBrand[]
}

export default function Header({ brands }: HeaderProps) {
  // const { theme, toggleTheme } = useTheme()
  const pathname = usePathname()
  const { brand, locale } = useParams()
  const [hidenMenu, setHidenMenu] = useAutoResetFlag<string>()
  const [activeBrand, setActiveBrand] = useState<string | null>(null)
  const currentRoute = pathname.replace(new RegExp(`^/${locale}(?=/|$)`), '') || '/'
  const { t } = useTranslation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileLanguageMenuOpen, setMobileLanguageMenuOpen] = useState(false)
  const [mobileBrandsMenuOpen, setMobileBrandsMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  const isStore = currentRoute === '/products'
  const isAbout = currentRoute.startsWith('/about')
  const isNews = currentRoute.startsWith('/news')
  const isGuides = currentRoute.startsWith('/guides')
  const isBrandsPage = currentRoute.startsWith('/products/brand/')
  const isFAQ = currentRoute.startsWith('/faq')
  const currentBrand = brand

  // Close mobile menu when route changes
  useEffect(() => {
    setMobileMenuOpen(false)
    setMobileLanguageMenuOpen(false)
    setMobileBrandsMenuOpen(false)
  }, [pathname])

  return (
    <header className="sticky top-0 z-50 transition-all duration-300 bg-white/80 backdrop-blur-lg border-b border-black/5">
      <div className="relative container mx-auto px-4 flex items-center h-16">
        {/* Mobile menu button */}
        <button
          className="md:hidden absolute left-4 z-10 flex items-center justify-center p-2 rounded-md text-gray-700 hover:text-lime-600 focus:outline-none"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle menu">
          {mobileMenuOpen ? <XMarkIcon className="h-6 w-6" /> : <Bars3Icon className="h-6 w-6" />}
        </button>

        <div className="md:relative md:left-0 md:translate-x-0 flex items-center justify-center absolute left-1/2 -translate-x-1/2">
          <LocalizedLink href="/">
            <Image src="/vapesooo.webp" alt="Vapesooo" width={140} height={42} priority />
          </LocalizedLink>
        </div>
        {/* Desktop Navigation */}
        <nav className="flex-1 hidden ml-12 md:flex space-x-12">
          {/* Consolidated Brands dropdown */}
          <div className="flex items-center hover:text-lime-600 relative h-16 group">
            <span
              className={`flex items-center text-base font-medium uppercase cursor-pointer ${
                isBrandsPage ? 'text-lime-600' : 'text-slate-80'
              }`}>
              {t('common.brands')}
            </span>
            <div className="pointer-events-none min-w-48 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 transition-opacity duration-300 absolute left-0 mt-0 top-full bg-white border border-black/5 bg-clip-padding z-10">
              {brands.slice(0, 8).map((brand) => (
                <div
                  key={brand.name}
                  className="relative group/brand"
                  onMouseEnter={() => setActiveBrand(brand.name)}
                  onMouseLeave={() => setActiveBrand(null)}>
                  <LocalizedLink
                    href={`/products/brand/${brandToSlug(brand.name)}`}
                    className={`block px-6 py-4 text-sm text-slate-800 whitespace-nowrap uppercase font-medium hover:text-lime-600 ${
                      currentBrand === brandToSlug(brand.name) ? 'text-lime-600' : ''
                    }`}>
                    {brand.name}
                  </LocalizedLink>

                  {/* Products submenu for each brand */}
                  {activeBrand === brand.name && hidenMenu !== brand.name && (
                    <div className="absolute left-full top-0 bg-white border border-black/5 bg-clip-padding z-10 min-w-48">
                      {/* "View all products" link if there are more than 6 products */}
                      {brand.total > 6 && (
                        <LocalizedLink
                          href={`/products/brand/${brandToSlug(brand.name)}`}
                          className="block px-6 py-4 text-sm text-lime-600 whitespace-nowrap uppercase font-medium hover:text-lime-700 bg-gray-50 border-b border-gray-100">
                          {t('common.viewAll')} ({brand.total})
                        </LocalizedLink>
                      )}

                      {brand.products.map((product) => {
                        const isStagbar = brandToSlug(brand.name) === 'stagbar'
                        return (
                        <a
                          key={product.slug}
                          onClick={() => setHidenMenu(brand.name)}
                          href={
                            isStagbar
                              ? stagbarProductUrl(product.slug, locale as string)
                              : getLocalizedPath(locale as string, `/products/${product.slug}`)
                          }
                          target={isStagbar ? '_blank' : undefined}
                          rel={isStagbar ? 'noopener noreferrer' : undefined}
                          className="block px-6 py-4 text-sm text-slate-800 whitespace-nowrap uppercase font-medium hover:text-lime-600">
                          {product.title}
                        </a>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
              <LocalizedLink
                href="/brands"
                className="flex items-center justify-between gap-3 border-t border-black/5 px-6 py-4 text-sm font-semibold uppercase tracking-wide text-lime-600 hover:bg-gray-50 hover:text-lime-700">
                {t('common.viewAll')}
                <span aria-hidden="true">→</span>
              </LocalizedLink>
            </div>
          </div>

          <LocalizedLink
            href="/guides"
            className={`flex items-center hover:text-lime-600 h-16 text-gray-700 text-base font-medium uppercase ${
              isGuides ? 'text-lime-600' : 'text-slate-80'
            }`}>
            {t('common.guides')}
          </LocalizedLink>

          <LocalizedLink
            href="/news"
            className={`flex items-center hover:text-lime-600 h-16 text-gray-700 text-base font-medium uppercase ${
              isNews ? 'text-lime-600' : 'text-slate-80'
            }`}>
            {t('common.news')}
          </LocalizedLink>

          <LocalizedLink
            href="/about"
            className={`flex items-center hover:text-lime-600 h-16 text-gray-700 text-base font-medium uppercase ${
              isAbout ? 'text-lime-600' : 'text-slate-80'
            }`}>
            {t('common.about')}
          </LocalizedLink>

          <LocalizedLink
            href="/faq"
            className={`flex items-center hover:text-lime-600 h-16 text-gray-700 text-base font-medium uppercase ${
              isFAQ ? 'text-lime-600' : 'text-slate-80'
            }`}>
            FAQ
          </LocalizedLink>

          <LocalizedLink
            href="/contact"
            className={`flex items-center hover:text-lime-600 h-16 text-gray-700 text-base font-medium uppercase ${
              currentRoute.startsWith('/contact') ? 'text-lime-600' : 'text-slate-80'
            }`}>
            {t('common.contact')}
          </LocalizedLink>
        </nav>

        <div className="absolute top-0 right-4 z-10 flex items-center space-x-1 md:space-x-4">
          {/* Search */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={t('common.search')}
            title={t('common.search')}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-800 hover:text-lime-600 focus:outline-none md:h-9 md:w-9">
            <MagnifyingGlassIcon className="h-5 w-5 md:h-6 md:w-6" />
          </button>

          {/* Language Selector - Desktop */}
          <div className="relative hidden md:block group">
            <span className="flex items-center justify-center text-base font-medium uppercase text-slate-800 hover:text-lime-600 cursor-pointer relative h-16 ">
              {LOCALE_FLAGS[locale as Locales]} {locale}
            </span>
            <div className="pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 divide-y divide-slate-100 transition-opacity duration-300 absolute top-full right-0 w-48 bg-white border border-black/5 bg-clip-padding py-1 z-10">
              {Object.values(Locales).map((loc) => (
                <Link
                  key={loc}
                  href={getLocalizedPath(loc, currentRoute)}
                  className={`block px-6 py-4 text-sm whitespace-nowrap uppercase font-medium hover:text-lime-600 ${
                    locale === loc ? 'text-lime-600' : 'text-slate-80'
                  }`}>
                  {LOCALE_FLAGS[loc]} {t(`languages.${loc}`)}
                </Link>
              ))}
            </div>
          </div>

          {/* Language Selector - Mobile */}
          <button
            className="md:hidden flex items-center justify-center h-16 p-2 rounded-md text-gray-700 hover:text-lime-600 focus:outline-none"
            onClick={() => setMobileLanguageMenuOpen(!mobileLanguageMenuOpen)}
            aria-expanded={mobileLanguageMenuOpen}
            aria-label="Toggle language menu">
            <span className="flex items-center text-base font-medium uppercase">
              {LOCALE_FLAGS[locale as Locales]} {locale}
            </span>
          </button>

          {/* WhatsApp */}
          <a
            href="https://wa.me/8613728716463"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Contact us on WhatsApp"
            title="WhatsApp"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-white transition-transform hover:scale-105 md:hidden lg:flex lg:h-9 lg:w-9">
            <svg
              className="h-4 w-4 lg:h-5 lg:w-5"
              fill="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
            </svg>
          </a>

          {/* Theme Toggle (commented out but updated) */}
          {/* <button
              onClick={toggleTheme}
              className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-black/5"
              aria-label="Toggle dark mode">
              {theme === 'dark' ? (
                <SunIcon className="h-5 w-5 text-yellow-400" />
              ) : (
                <MoonIcon className="h-5 w-5 text-gray-700" />
              )}
            </button> */}
        </div>
      </div>

      {/* Mobile Navigation Menu */}
      <div
        className={`md:hidden transition-all duration-300 overflow-hidden ${
          mobileMenuOpen ? 'max-h-screen opacity-100' : 'max-h-0 opacity-0'
        }`}>
        <nav className="bg-white border-t border-black/5 py-2">
          <LocalizedLink
            href="/products"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              isStore ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            {t('common.store')}
          </LocalizedLink>

          {/* Mobile Brands menu */}
          <div className="block">
            <button
              onClick={() => setMobileBrandsMenuOpen(!mobileBrandsMenuOpen)}
              className={`w-full text-left px-6 py-3 text-base font-medium uppercase ${
                isBrandsPage ? 'text-lime-600' : 'text-slate-800'
              } hover:text-lime-600 hover:bg-gray-50 flex justify-between items-center`}>
              {t('common.brands')}
              {mobileBrandsMenuOpen ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
            </button>

            {/* Mobile brands submenu */}
            <div
              className={`transition-all duration-300 overflow-hidden bg-gray-50 ${
                mobileBrandsMenuOpen ? 'max-h-screen opacity-100' : 'max-h-0 opacity-0'
              }`}>
              {brands.slice(0, 8).map((brand) => (
                <LocalizedLink
                  key={brand.name}
                  href={`/products/brand/${brandToSlug(brand.name)}`}
                  className={`block px-10 py-3 text-base font-medium uppercase ${
                    currentBrand === brandToSlug(brand.name) ? 'text-lime-600' : 'text-slate-800'
                  } hover:text-lime-600 hover:bg-gray-100`}>
                  {brand.name}
                </LocalizedLink>
              ))}
              <LocalizedLink
                href="/brands"
                className="block px-10 py-3 text-base font-semibold uppercase text-lime-600 hover:bg-gray-100 hover:text-lime-700">
                {t('common.viewAll')} →
              </LocalizedLink>
            </div>
          </div>

          {/* Guides link */}
          <LocalizedLink
            href="/guides"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              isGuides ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            {t('common.guides')}
          </LocalizedLink>

          {/* Add News link */}
          <LocalizedLink
            href="/news"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              isNews ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            {t('common.news')}
          </LocalizedLink>

          {/* Add About link */}
          <LocalizedLink
            href="/about"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              isAbout ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            {t('common.about')}
          </LocalizedLink>

          {/* Add FAQ link */}
          <LocalizedLink
            href="/faq"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              isFAQ ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            FAQ
          </LocalizedLink>

          <LocalizedLink
            href="/contact"
            className={`block px-6 py-3 text-base font-medium uppercase ${
              currentRoute.startsWith('/contact') ? 'text-lime-600' : 'text-slate-800'
            } hover:text-lime-600 hover:bg-gray-50`}>
            {t('common.contact')}
          </LocalizedLink>
        </nav>
      </div>

      {/* Mobile Language Menu */}
      <div
        className={`md:hidden transition-all duration-300 overflow-hidden ${
          mobileLanguageMenuOpen ? 'max-h-screen opacity-100' : 'max-h-0 opacity-0'
        }`}>
        <div className="bg-white border-t border-black/5 py-2 divide-y divide-slate-100">
          {Object.values(Locales).map((loc) => (
            <Link
              key={loc}
              href={getLocalizedPath(loc, currentRoute)}
              className={`block px-6 py-3 text-base font-medium uppercase ${
                locale === loc ? 'text-lime-600' : 'text-slate-800'
              } hover:text-lime-600 hover:bg-gray-50`}>
              {LOCALE_FLAGS[loc]} {t(`languages.${loc}`)}
            </Link>
          ))}
        </div>
      </div>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </header>
  )
}
