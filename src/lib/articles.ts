import type { Article, ArticleLocaleContent } from '@/types/articles'
import type { Locales } from '@/locales'

export interface TocItem {
  id: string
  text: string
  level: 2 | 3
}

export interface FaqItem {
  question: string
  answer: string
}

export const slugifyHeading = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section'

export const markdownToPlainText = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export const getReadingMinutes = (content: ArticleLocaleContent) => {
  const words = markdownToPlainText(content.body).split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

export const extractToc = (markdown: string): TocItem[] => {
  const items: TocItem[] = []
  let inCode = false
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inCode = !inCode
      continue
    }
    if (inCode) continue
    const match = line.match(/^(##|###)\s+(.+?)\s*#*\s*$/)
    if (!match) continue
    const text = match[2].replace(/\*\*/g, '').trim()
    items.push({ id: slugifyHeading(text), text, level: match[1] === '##' ? 2 : 3 })
  }
  return items
}

export const extractFaq = (markdown: string): FaqItem[] => {
  const items: FaqItem[] = []
  const lines = markdown.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].trim().match(/^\*\*Q:\s*(.+?)\*\*$/)
    if (!match) continue
    const question = match[1].trim()
    let answer = ''
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j].trim()
      if (!line) continue
      if (/^\*\*Q:/.test(line) || /^##\s/.test(line)) break
      if (/^A:\s*/.test(line)) {
        answer = line.replace(/^A:\s*/, '').trim()
        break
      }
    }
    if (question && answer) items.push({ question, answer })
  }
  return items
}

export const formatArticleDate = (iso: string, locale: Locales | string) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

export const getArticleContent = (article: Article, locale: Locales): ArticleLocaleContent =>
  article.locales[locale] || article.locales.en
