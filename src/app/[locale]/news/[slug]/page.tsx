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

  return createPageMetadata({
    locale: locale as Locales,
    path: `/news/${slug}`,
    title: content.title,
    description: content.summary,
    type: 'article',
    images: article.coverImage ? [`${SITE_URL}${article.coverImage}`] : undefined,
    availableLocales: getArticleLocales(article),
  })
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
