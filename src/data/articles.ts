import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { locales as allLocales } from '@/locales'
import type { Article, ArticleType } from '@/types/articles'

const ARTICLES_ROOT = join(process.cwd(), 'src/data/articles')

const TYPE_DIRS: Record<ArticleType, string> = {
  news: 'news',
  evergreen: 'guides',
}

const cache = new Map<ArticleType, Article[]>()

const loadArticles = (type: ArticleType): Article[] => {
  const cached = cache.get(type)
  if (cached) return cached

  const dir = join(ARTICLES_ROOT, TYPE_DIRS[type])
  let items: Article[] = []
  if (existsSync(dir)) {
    items = readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .map((file) => {
        try {
          return JSON.parse(readFileSync(join(dir, file), 'utf8')) as Article
        } catch {
          return null
        }
      })
      .filter((article): article is Article => Boolean(article && article.status === 'published' && article.locales?.en))
    items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  }

  cache.set(type, items)
  return items
}

export const getArticles = (type: ArticleType): Article[] => loadArticles(type)

export const getArticle = (type: ArticleType, slug: string): Article | null =>
  loadArticles(type).find((article) => article.slug === slug) || null

export const getArticleLocales = (article: Article) =>
  allLocales.filter((locale) => Boolean(article.locales[locale]))

export const getPublishedArticleSlugs = () => ({
  news: loadArticles('news').map((article) => article.slug),
  guides: loadArticles('evergreen').map((article) => article.slug),
})
