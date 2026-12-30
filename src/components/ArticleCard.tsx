import Image from 'next/image'
import { LocalizedLink } from '@/components/Link'
import { formatArticleDate, getArticleContent, getReadingMinutes } from '@/lib/articles'
import { t, type Locales } from '@/locales'
import type { Article } from '@/types/articles'

interface ArticleCardProps {
  article: Article
  locale: Locales
  featured?: boolean
}

export default function ArticleCard({ article, locale, featured = false }: ArticleCardProps) {
  const content = getArticleContent(article, locale)
  const href = article.type === 'news' ? `/news/${article.slug}` : `/guides/${article.slug}`
  const minutes = getReadingMinutes(content)
  const date = formatArticleDate(article.publishedAt, locale)

  return (
    <article
      className={`group flex h-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-lime-500 hover:shadow-md dark:border-gray-700 dark:bg-gray-800 ${
        featured ? 'lg:flex-row' : ''
      }`}>
      <LocalizedLink
        href={href}
        className={`relative block overflow-hidden bg-gray-100 dark:bg-gray-700 ${
          featured ? 'aspect-[16/10] lg:aspect-auto lg:w-1/2 lg:min-h-[18rem]' : 'aspect-[16/9]'
        }`}>
        {article.coverImage ? (
          <Image
            src={article.coverImage}
            alt={content.title}
            fill
            sizes={featured ? '(max-width: 1024px) 100vw, 50vw' : '(max-width: 768px) 100vw, 33vw'}
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-lime-100 to-lime-50 text-3xl font-bold uppercase text-lime-700">
            {article.type === 'news' ? 'News' : 'Guide'}
          </div>
        )}
      </LocalizedLink>
      <div className={`flex flex-1 flex-col p-5 ${featured ? 'lg:p-8' : ''}`}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-lime-700 dark:text-lime-400">
          {article.category && <span>{article.category.replace(/-/g, ' ')}</span>}
          {date && <span className="font-normal normal-case text-gray-500 dark:text-gray-400">· {date}</span>}
        </div>
        <h3
          className={`mb-2 font-bold leading-snug text-gray-900 dark:text-white ${
            featured ? 'text-2xl' : 'text-lg'
          }`}>
          <LocalizedLink href={href} className="hover:text-lime-700 dark:hover:text-lime-400">
            {content.title}
          </LocalizedLink>
        </h3>
        <p
          className={`mb-4 flex-1 text-gray-600 dark:text-gray-300 ${featured ? 'text-base' : 'text-sm line-clamp-3'}`}>
          {content.summary}
        </p>
        <div className="mt-auto flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>{t(locale, 'articles.readingTime', { minutes: String(minutes) })}</span>
          <LocalizedLink
            href={href}
            className="font-semibold uppercase text-lime-700 hover:text-lime-800 dark:text-lime-400">
            {t(locale, 'news.read_more')} →
          </LocalizedLink>
        </div>
      </div>
    </article>
  )
}
