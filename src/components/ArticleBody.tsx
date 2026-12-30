import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import Link from 'next/link'
import { getLocalizedPath } from '@/lib/localePath'
import { slugifyHeading } from '@/lib/articles'
import type { Locales } from '@/locales'
import './article.css'

const textOf = (node: ReactNode): string => {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && 'props' in node) {
    return textOf((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

interface ArticleBodyProps {
  body: string
  locale: Locales
  format?: 'markdown' | 'html'
}

export default function ArticleBody({ body, locale, format = 'markdown' }: ArticleBodyProps) {
  if (format === 'html') {
    return <div className="article-content" dangerouslySetInnerHTML={{ __html: body }} />
  }

  return (
    <div className="article-content">
      <ReactMarkdown
        components={{
          h2: ({ children }) => <h2 id={slugifyHeading(textOf(children))}>{children}</h2>,
          h3: ({ children }) => <h3 id={slugifyHeading(textOf(children))}>{children}</h3>,
          a: ({ href, children }) => {
            const url = String(href || '')
            if (url.startsWith('/')) {
              return <Link href={getLocalizedPath(locale, url)}>{children}</Link>
            }
            if (url.startsWith('#')) {
              return <a href={url}>{children}</a>
            }
            return (
              <a href={url} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            )
          },
          table: ({ children }) => (
            <div className="article-table-wrap">
              <table>{children}</table>
            </div>
          ),
        }}>
        {body}
      </ReactMarkdown>
    </div>
  )
}
