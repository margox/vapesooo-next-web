'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { LocalizedLink } from '@/components/Link'
import { useTranslation } from '@/hooks/useTranslation'
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'

interface ArticleResult {
  slug: string
  href: string
  title: string
  summary: string
  date: string
}

interface SearchResults {
  brands: Array<{ name: string; slug: string; total: number }>
  products: Array<{ slug: string; title: string; brand: string; image?: string }>
  guides: ArticleResult[]
  news: ArticleResult[]
}

const EMPTY_RESULTS: SearchResults = { brands: [], products: [], guides: [], news: [] }

export default function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS)
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const close = () => {
    setQuery('')
    setResults(EMPTY_RESULTS)
    setSearched(false)
    onClose()
  }

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => inputRef.current?.focus(), 50)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(timer)
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    const trimmed = query.trim()
    if (!trimmed) {
      setResults(EMPTY_RESULTS)
      setSearched(false)
      setLoading(false)
      return
    }

    let active = true
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&locale=${locale}`, {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Search request failed')
        const data = (await response.json()) as SearchResults
        if (active) {
          setResults({
            brands: data.brands || [],
            products: data.products || [],
            guides: data.guides || [],
            news: data.news || [],
          })
          setSearched(true)
        }
      } catch (error) {
        if ((error as Error).name !== 'AbortError' && active) {
          setResults(EMPTY_RESULTS)
          setSearched(true)
        }
      } finally {
        if (active) setLoading(false)
      }
    }, 250)

    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, open, locale])

  if (!open) return null

  const total = results.brands.length + results.products.length + results.guides.length + results.news.length
  const hasQuery = query.trim().length > 0

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/50 px-4 pt-[10vh] backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('common.search')}
        className="w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-gray-800">
        <div className="flex items-center gap-3 border-b border-black/5 px-4 py-3 dark:border-white/10">
          <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-gray-400" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('common.searchPlaceholder')}
            aria-label={t('common.search')}
            className="min-w-0 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-700 dark:hover:text-white">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-2">
          {!hasQuery && (
            <p className="px-3 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              {t('common.searchHint')}
            </p>
          )}
          {hasQuery && loading && !searched && (
            <p className="px-3 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              {t('common.searching')}
            </p>
          )}
          {hasQuery && searched && total === 0 && !loading && (
            <p className="px-3 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              {t('common.searchNoResults')}
            </p>
          )}

          {results.brands.length > 0 && (
            <div className="mb-2">
              <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {t('common.searchBrands')}
              </div>
              <div className="flex flex-wrap gap-2 px-3 py-1">
                {results.brands.map((brand) => (
                  <LocalizedLink
                    key={brand.slug}
                    href={`/products/brand/${brand.slug}`}
                    onClick={close}
                    className="inline-flex items-center gap-2 rounded-full border border-lime-200 bg-lime-50 px-4 py-1.5 text-sm font-semibold uppercase text-gray-900 hover:border-lime-500 hover:text-lime-700 dark:border-lime-700 dark:bg-lime-900/30 dark:text-white">
                    {brand.name}
                    <span className="text-xs font-normal text-gray-500 dark:text-gray-300">{brand.total}</span>
                  </LocalizedLink>
                ))}
              </div>
            </div>
          )}

          {results.products.length > 0 && (
            <div className="mb-2">
              <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {t('common.searchProducts')}
              </div>
              {results.products.map((product) => (
                <LocalizedLink
                  key={product.slug}
                  href={`/products/${product.slug}`}
                  onClick={close}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-700/60">
                  {product.image ? (
                    <Image
                      src={product.image}
                      alt={product.title}
                      width={44}
                      height={44}
                      unoptimized
                      className="h-11 w-11 shrink-0 rounded-md bg-gray-50 object-contain"
                    />
                  ) : (
                    <span className="h-11 w-11 shrink-0 rounded-md bg-gray-100" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                      {product.title}
                    </span>
                    <span className="block text-xs uppercase text-gray-500 dark:text-gray-400">{product.brand}</span>
                  </span>
                </LocalizedLink>
              ))}
            </div>
          )}

          {results.guides.length > 0 && (
            <div className="mb-2">
              <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {t('common.searchGuides')}
              </div>
              {results.guides.map((item) => (
                <LocalizedLink
                  key={item.slug}
                  href={item.href}
                  onClick={close}
                  className="block rounded-lg px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-700/60">
                  <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{item.title}</span>
                  {item.summary && (
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{item.summary}</span>
                  )}
                </LocalizedLink>
              ))}
            </div>
          )}

          {results.news.length > 0 && (
            <div className="mb-2">
              <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {t('common.searchNews')}
              </div>
              {results.news.map((item) => (
                <LocalizedLink
                  key={item.slug}
                  href={item.href}
                  onClick={close}
                  className="block rounded-lg px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-700/60">
                  <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{item.title}</span>
                  {item.summary && (
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">{item.summary}</span>
                  )}
                </LocalizedLink>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
