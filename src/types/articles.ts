import { Locales } from '@/locales'

export type ArticleType = 'news' | 'evergreen'

export interface ArticleLocaleContent {
  title: string
  summary: string
  body: string
  format?: 'markdown' | 'html'
}

export interface ArticleSource {
  label: string
  url: string
}

export interface Article {
  slug: string
  type: ArticleType
  status: 'published' | 'draft'
  noindex?: boolean
  publishedAt: string
  updatedAt?: string
  author: string
  category?: string
  complianceClass?: 'standard' | 'sensitive'
  tags?: string[]
  coverImage?: string
  imageCredit?: string
  sources?: ArticleSource[]
  relatedProducts?: string[]
  readingMinutes?: number
  locales: { [key in Locales]?: ArticleLocaleContent } & { en: ArticleLocaleContent }
}
