// Shared helpers for the Vapesooo SEO daily publisher pipeline.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const SEO_DIR = path.join(REPO_ROOT, 'seo')
export const SPEC_PATH = path.join(SEO_DIR, 'article-spec.json')
export const DRAFTS_DIR = path.join(SEO_DIR, 'drafts')
export const ARCHIVE_DIR = path.join(SEO_DIR, 'drafts', 'archive')
export const REJECTED_DIR = path.join(SEO_DIR, 'drafts', 'rejected')
export const BRIEFS_DIR = path.join(SEO_DIR, 'news-briefs')
export const LOGS_DIR = path.join(SEO_DIR, 'audit-logs')
export const COVER_USAGE_PATH = path.join(SEO_DIR, 'cover-usage.json')
export const COVER_POOL_PATH = path.join(SEO_DIR, 'cover-pool.json')
export const PUBLIC_DIR = path.join(REPO_ROOT, 'public')
export const ARTICLES_DIR = path.join(REPO_ROOT, 'src/data/articles')
export const NEWS_COVER_DIR = path.join(PUBLIC_DIR, 'images', 'seo', 'news')
export const GUIDE_COVER_DIR = path.join(PUBLIC_DIR, 'images', 'seo', 'guides')
export const NEWS_COVER_URL_PREFIX = '/images/seo/news/'
export const GUIDE_COVER_URL_PREFIX = '/images/seo/guides/'
export const DEFAULT_WEBHOOK_URL =
  'https://pages-api.cloud.tencent.com/v1/webhook/de968a55bb15107ce33a33068369bbad4d77b5265074a795bfd0645ce1f025af'

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return fallback
  }
}

export function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8')
}

export function loadSpec() {
  const spec = readJson(SPEC_PATH)
  if (!spec) throw new Error('Missing seo/article-spec.json')
  return spec
}

export function nowIso() {
  return new Date().toISOString()
}

export function todayInTz(tz = 'Asia/Shanghai') {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export function loadCatalogue() {
  const data = readJson(path.join(REPO_ROOT, 'src/data/products.json'), {})
  const map = new Map()
  for (const [brand, brandData] of Object.entries(data)) {
    if (!brandData || brandData.enabled === false) continue
    for (const product of brandData.products || []) {
      map.set(product.slug, { brand, ...product })
    }
  }
  return map
}

export function draftPath(slug) {
  return path.join(DRAFTS_DIR, `${slug}.json`)
}
export function logPath(slug) {
  return path.join(LOGS_DIR, `${slug}.json`)
}
export function briefPathForSlug(slug) {
  if (!fs.existsSync(BRIEFS_DIR)) return null
  const files = fs.readdirSync(BRIEFS_DIR).filter((f) => f.endsWith('.json'))
  const match = files.find((f) => readJson(path.join(BRIEFS_DIR, f))?.slug === slug)
  return match ? path.join(BRIEFS_DIR, match) : null
}
export function listDrafts() {
  if (!fs.existsSync(DRAFTS_DIR)) return []
  return fs
    .readdirSync(DRAFTS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(DRAFTS_DIR, f)))
    .filter(Boolean)
}

// ---------- markdown helpers ----------
export function stripMarkdown(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, ' ')
    .replace(/[*_`~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function wordCount(md) {
  const text = stripMarkdown(md)
  const matches = text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)
  return matches ? matches.length : 0
}

export function countH2(md) {
  return (String(md || '').match(/^##\s+\S/gm) || []).length
}

export function extractLinks(md) {
  const links = []
  const re = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
  let m
  while ((m = re.exec(String(md || '')))) links.push({ text: m[1], url: m[2].trim() })
  return links
}

export function getSection(md, heading) {
  const lines = String(md || '').split(/\r?\n/)
  const start = lines.findIndex((line) => new RegExp(`^##\\s+${heading}\\s*$`, 'i').test(line.trim()))
  if (start === -1) return null
  const out = []
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break
    out.push(lines[i])
  }
  return out.join('\n').trim()
}

export function extractFaq(md) {
  const items = []
  const lines = String(md || '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(/^\*\*Q:\s*(.+?)\*\*$/)
    if (!m) continue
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
    if (answer) items.push({ question: m[1].trim(), answer })
  }
  return items
}

export function numericTokens(text) {
  const tokens = new Set()
  for (const m of String(text || '').matchAll(/\d+(?:[.,]\d+)*/g)) tokens.add(m[0].replace(/,/g, ''))
  return tokens
}

export function sentences(text) {
  return stripMarkdown(text)
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 30)
}

export function paragraphs(md) {
  return String(md || '')
    .split(/\n{2,}/)
    .map((p) => stripMarkdown(p).toLowerCase())
    .filter((p) => p.length > 80)
}

export function shingles(text, size = 2) {
  const words = stripMarkdown(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  const set = new Set()
  for (let i = 0; i < words.length - size + 1; i++) set.add(words.slice(i, i + size).join(' '))
  return set
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0
  let inter = 0
  for (const x of a) if (b.has(x)) inter++
  return inter / (a.size + b.size - inter)
}

// ---------- images ----------
export async function analyzeImage(input) {
  const base = sharp(input, { failOn: 'error' }).rotate()
  const meta = await base.metadata()
  const width = meta.width || 0
  const height = meta.height || 0
  if (!width || !height) throw new Error('Image has no dimensions')
  const W = Math.min(1200, width)
  const H = Math.max(8, Math.round((height * W) / width))
  const { data } = await base.clone().resize(W, H, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true })
  let sum = 0
  let clip = 0
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    sum += v
    if (v >= 250) clip++
  }
  const n = data.length
  const mean = sum / n
  const clipPct = (clip / n) * 100
  let lapSum = 0
  let lapSq = 0
  let cnt = 0
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      const lap = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - W] - data[i + W]
      lapSum += lap
      lapSq += lap * lap
      cnt++
    }
  }
  const lapMean = lapSum / cnt
  const sharpness = lapSq / cnt - lapMean * lapMean
  return {
    width,
    height,
    format: meta.format,
    mean: Math.round(mean * 10) / 10,
    clipPct: Math.round(clipPct * 100) / 100,
    sharpness: Math.round(sharpness),
  }
}

export function imageQualityErrors(metrics, spec) {
  const rules = spec.coverImageRules || {}
  const errors = []
  if (rules.minWidth && metrics.width < rules.minWidth) errors.push(`image width ${metrics.width}px < ${rules.minWidth}px`)
  if (rules.minHeight && metrics.height < rules.minHeight) errors.push(`image height ${metrics.height}px < ${rules.minHeight}px`)
  if (rules.sharpnessMin && metrics.sharpness < rules.sharpnessMin) errors.push(`image sharpness ${metrics.sharpness} < ${rules.sharpnessMin}`)
  if (rules.meanMax && metrics.mean > rules.meanMax) errors.push(`image mean brightness ${metrics.mean} > ${rules.meanMax}`)
  if (rules.clipMaxPct && metrics.clipPct > rules.clipMaxPct) errors.push(`image white-clip ${metrics.clipPct}% > ${rules.clipMaxPct}%`)
  return errors
}

export async function saveWebp(input, destFile, { width = 1600, quality = 82 } = {}) {
  fs.mkdirSync(path.dirname(destFile), { recursive: true })
  await sharp(input, { failOn: 'error' })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality })
    .toFile(destFile)
}

export function publicFileFromUrl(urlPath) {
  return path.join(PUBLIC_DIR, String(urlPath || '').replace(/^\//, ''))
}

// Covers that are alternate shots of the same product (e.g. pool `<product>-1.webp`
// and `<product>-2.webp`) count as the same cover family for reuse checks.
export function coverFamilyKey(urlPath) {
  const p = String(urlPath || '').trim()
  if (!p) return ''
  if (p.startsWith('/images/seo/guides/pool/')) return p.replace(/-\d+(\.[a-z0-9]+)$/i, '$1')
  return p
}

export function loadCoverUsage() {
  return readJson(COVER_USAGE_PATH, {}) || {}
}

export function saveCoverUsage(usage) {
  writeJson(COVER_USAGE_PATH, usage)
}

export function loadCoverPool() {
  return readJson(COVER_POOL_PATH, { covers: [] })?.covers || []
}
