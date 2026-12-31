#!/usr/bin/env node
// Daily status helper for the Vapesooo SEO publisher.
// Usage: node seo/scripts/seo-status.mjs [YYYY-MM-DD] [--require-all]
import fs from 'node:fs'
import path from 'node:path'
import {
  ARTICLES_DIR,
  BRIEFS_DIR,
  DRAFTS_DIR,
  GUIDE_COVER_URL_PREFIX,
  LOGS_DIR,
  NEWS_COVER_URL_PREFIX,
  REPO_ROOT,
  coverFamilyKey,
  loadCoverPool,
  loadSpec,
  readJson,
  todayInTz,
} from './lib.mjs'

const spec = loadSpec()
const tz = spec.site?.timezone || 'Asia/Shanghai'
const args = process.argv.slice(2)
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || todayInTz(tz)
const requireAll = args.includes('--require-all')

const isoDateInTz = (iso) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

const readDir = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(dir, f))).filter(Boolean) : [])

const briefs = readDir(BRIEFS_DIR)
const todayBriefs = briefs.filter((b) => b.brief_date === date)
const queuedBriefs = briefs.filter((b) => b.status === 'queued')

const drafts = readDir(DRAFTS_DIR)
const logs = readDir(LOGS_DIR)

const publishedNews = readDir(path.join(ARTICLES_DIR, 'news'))
const publishedGuides = readDir(path.join(ARTICLES_DIR, 'guides'))
const publishedNewsToday = publishedNews.filter((a) => isoDateInTz(a.publishedAt) === date)
const publishedGuidesToday = publishedGuides.filter((a) => isoDateInTz(a.publishedAt) === date)

const track = (type) => {
  const todayDrafts = drafts.filter((d) => d.type === type && (d.brief_date === date || isoDateInTz(d.created_at) === date))
  const todayLogs = logs.filter((l) => l.article_type === type && (l.date === date || isoDateInTz(l.checked_at) === date || isoDateInTz(l.published_at) === date))
  const publishedToday = type === 'news' ? publishedNewsToday : publishedGuidesToday
  const pending = todayDrafts.map((d) => ({ slug: d.slug, status: d.status || 'pending', audit: logs.find((l) => l.slug === d.slug)?.result || 'unchecked' }))
  const passedToday = todayLogs.filter((l) => l.result === 'passed' && isoDateInTz(l.published_at) === date)
  const rejectedToday = todayLogs.filter((l) => l.result === 'rejected' && isoDateInTz(l.checked_at) === date)
  return {
    published: publishedToday.length > 0 || passedToday.length > 0,
    publishedSlugs: [...new Set([...publishedToday.map((a) => a.slug), ...passedToday.map((l) => l.slug)])],
    pending,
    rejectedToday: rejectedToday.map((l) => ({ slug: l.slug, note: l.note || '' })),
    done: publishedToday.length > 0 || passedToday.length > 0,
  }
}

const pool = loadCoverPool()
const minGap = Number.isFinite(spec.coverImageRules?.minArticlesBetweenReuse) ? spec.coverImageRules.minArticlesBetweenReuse : 10
const publishedWithCovers = [...publishedNews, ...publishedGuides]
  .filter((a) => a && a.status === 'published' && a.coverImage)
  .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0))
const gapCutoff = publishedWithCovers.length > minGap
  ? Date.parse(publishedWithCovers[minGap - 1].publishedAt || 0)
  : -Infinity
// treat articles published at the same timestamp as one batch so ties all count as recent
const recentCoverFamilies = new Set(
  publishedWithCovers.filter((a) => Date.parse(a.publishedAt || 0) >= gapCutoff).map((a) => coverFamilyKey(a.coverImage)),
)
const availablePool = pool.map((c) => c.file).filter((file) => !recentCoverFamilies.has(coverFamilyKey(file)))
const allPublishedArticles = [...publishedNews, ...publishedGuides].filter((a) => a && a.status === 'published')
const missingCovers = allPublishedArticles.filter((a) => !a.coverImage).map((a) => a.slug)

const news = track('news')
const guide = track('evergreen')
const missing = []
if (!news.done) missing.push('news')
if (!guide.done) missing.push('evergreen')

const out = {
  date,
  timezone: tz,
  news: { ...news, todayBriefs: todayBriefs.map((b) => ({ slug: b.slug, status: b.status, title: b.title })), queuedBriefs: queuedBriefs.map((b) => ({ slug: b.slug, brief_date: b.brief_date, title: b.title })) },
  guide: { ...guide, availableCovers: availablePool },
  missingCovers,
  missing,
  pendingDrafts: drafts.map((d) => ({ slug: d.slug, type: d.type, status: d.status || 'pending', audit: logs.find((l) => l.slug === d.slug)?.result || 'unchecked' })),
}

console.log(JSON.stringify(out, null, 2))
if (requireAll && missing.length) process.exit(1)
