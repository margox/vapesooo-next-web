import { notFound } from 'next/navigation'
import ArticlePage from '@/components/ArticlePage'
import { getArticle, getArticleLocales } from '@/data/articles'
import { Locales } from '@/locales'
import { createPageMetadata, SITE_URL } from '@/lib/seo'

// Render on first request (cached) — keeps the production build fast.
export const revalidate = 86400

export function generateStaticParams() {
  return []
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>
}) {
  const { slug, locale } = await params
  const article = getArticle('news', slug)
  const content = article?.locales[locale as Locales]
  if (!article || !content) return { title: 'News Not Found', robots: { index: false, follow: false } }

  const coverImageUrl = article.coverImage
    ? article.coverImage.startsWith('http')
      ? article.coverImage
      : `${SITE_URL}${article.coverImage}`
    : undefined

  const metadata = createPageMetadata({
    locale: locale as Locales,
    path: `/news/${slug}`,
    title: content.title,
    description: content.summary,
    type: 'article',
    images: coverImageUrl ? [coverImageUrl] : undefined,
    availableLocales: getArticleLocales(article),
  })

  if (article.noindex) {
    return {
      ...metadata,
      robots: { index: false, follow: true },
    }
  }

  return metadata
}

export default async function NewsDetailPage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>
}) {
  const { slug, locale } = await params
  const article = getArticle('news', slug)
  if (!article || !article.locales[locale as Locales]) notFound()

  return <ArticlePage article={article} locale={locale as Locales} />
}
