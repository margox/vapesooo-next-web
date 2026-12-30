#!/usr/bin/env node
// Vapesooo news brief CLI: validate / save (downloads + validates external cover image) / list.
// Usage:
//   node seo/scripts/seo-news-brief.mjs validate <brief.json>
//   node seo/scripts/seo-news-brief.mjs save <brief.json> [--replace]
//   node seo/scripts/seo-news-brief.mjs list
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BRIEFS_DIR,
  NEWS_COVER_DIR,
  NEWS_COVER_URL_PREFIX,
  analyzeImage,
  imageQualityErrors,
  loadSpec,
  nowIso,
  readJson,
  todayInTz,
  writeJson,
} from './lib.mjs'

const spec = loadSpec()
const C = spec.compliance
const L = spec.limits
const [cmd, fileArg, ...flags] = process.argv.slice(2)

function fail(msg) {
  console.error('BRIEF ERROR:', msg)
  process.exit(1)
}

const domainAllowed = (host) => C.sourceLinkAllowlist.some((d) => host === d || host.endsWith('.' + d))

export function validateBrief(brief) {
  const errors = []
  const warnings = []
  if (!brief || typeof brief !== 'object') return { errors: ['brief is not an object'], warnings }
  const required = ['brief_date', 'slug', 'title', 'target_query', 'category', 'summary', 'facts', 'sources', 'image_url', 'image_credit', 'angle']
  for (const key of required) if (brief[key] === undefined || brief[key] === null || brief[key] === '') errors.push(`missing field: ${key}`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(brief.brief_date || ''))) errors.push('brief_date must be YYYY-MM-DD')
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(brief.slug || ''))) errors.push('slug must be lowercase kebab-case')
  if (brief.product_cta !== 'forbidden') errors.push("product_cta must be 'forbidden' for every news brief")
  if (!C.allowedNewsCategories.includes(brief.category)) errors.push(`category "${brief.category}" not in allowedNewsCategories`)
  const sensitive = C.sensitiveCategories.includes(brief.category)
  if (brief.compliance_class && brief.compliance_class !== (sensitive ? 'sensitive' : 'standard')) {
    errors.push(`compliance_class should be ${sensitive ? 'sensitive' : 'standard'} for category ${brief.category}`)
  }
  const title = String(brief.title || '')
  if (title.length < L.titleMin || title.length > L.titleMax) errors.push(`title length ${title.length} outside ${L.titleMin}-${L.titleMax}`)
  const tq = String(brief.target_query || '')
  if (tq.length < 8) errors.push('target_query must be at least 8 characters')
  if (tq.length > 90) warnings.push('target_query is long (>90 chars)')
  if (String(brief.summary || '').trim().length < 40) errors.push('summary too short (<40 chars)')
  const blockedText = [brief.title, brief.target_query, brief.summary, brief.angle, ...(brief.facts || []), brief.image_credit].join(' ').toLowerCase()
  for (const bad of C.blockedAutoTopics) {
    if (blockedText.includes(String(bad).toLowerCase())) errors.push(`blocked topic keyword: ${bad}`)
  }
  const facts = Array.isArray(brief.facts) ? brief.facts.filter((f) => typeof f === 'string' && f.trim().length > 10) : []
  if (facts.length < (spec.types.news.minBriefFacts || 3)) errors.push(`facts: need at least ${spec.types.news.minBriefFacts || 3} substantive facts (got ${facts.length})`)
  if (facts.length > 8) warnings.push(`facts: ${facts.length} facts (target 5-8)`)
  if (facts.length < 5) warnings.push('facts: target is 5-8 verified facts')
  const sources = Array.isArray(brief.sources) ? brief.sources : []
  if (sources.length < 1) errors.push('sources: at least 1 allowlisted source required')
  if (sources.length > 4) errors.push('sources: at most 4 sources')
  for (const s of sources) {
    try {
      const u = new URL(s.url)
      if (!/^https?:$/.test(u.protocol)) errors.push(`source url must be http(s): ${s.url}`)
      if (!domainAllowed(u.hostname)) errors.push(`source domain not allowlisted: ${u.hostname}`)
    } catch {
      errors.push(`invalid source url: ${s.url}`)
    }
    if (!s.label) errors.push('source missing label')
  }
  try {
    const iu = new URL(brief.image_url)
    if (!/^https?:$/.test(iu.protocol)) errors.push('image_url must be external http(s)')
  } catch {
    errors.push('image_url must be a valid external http(s) URL')
  }
  if (String(brief.image_credit || '').trim().length < 3) errors.push('image_credit is required')
  return { errors, warnings, sensitive }
}

async function downloadImage(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
    },
  })
  if (!res.ok) throw new Error(`image download failed: HTTP ${res.status}`)
  const type = res.headers.get('content-type') || ''
  if (!/^image\//i.test(type) && !/\.(jpe?g|png|webp|avif)(\?|$)/i.test(url)) throw new Error(`image_url did not return an image (content-type: ${type})`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 15000) throw new Error(`image too small (${buf.length} bytes)`)
  if (buf.length > 20 * 1024 * 1024) throw new Error('image exceeds 20MB limit')
  return buf
}

async function saveBrief(file, replace) {
  const brief = readJson(file)
  if (!brief) fail(`cannot read brief JSON: ${file}`)
  const { errors, warnings, sensitive } = validateBrief(brief)
  if (errors.length) fail(errors.join('\n  - '))
  brief.product_cta = 'forbidden'
  brief.compliance_class = sensitive ? 'sensitive' : 'standard'
  const existing = fs.existsSync(BRIEFS_DIR) ? fs.readdirSync(BRIEFS_DIR).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, data: readJson(path.join(BRIEFS_DIR, f)) })) : []
  const sameSlug = existing.find((e) => e.data?.slug === brief.slug)
  if (sameSlug && !replace) fail(`brief for slug "${brief.slug}" already exists (${sameSlug.file}); use --replace to overwrite a queued/skipped brief`)
  if (sameSlug && replace && sameSlug.data?.status === 'used') fail('cannot replace a brief that is already used')
  if (sameSlug && replace && fs.existsSync(path.join(BRIEFS_DIR, sameSlug.file))) fs.unlinkSync(path.join(BRIEFS_DIR, sameSlug.file))

  console.log('Downloading image:', brief.image_url)
  let buf
  try {
    buf = await downloadImage(brief.image_url)
  } catch (e) {
    fail(e.message)
  }
  let metrics
  try {
    metrics = await analyzeImage(buf)
  } catch (e) {
    fail(`downloaded image could not be decoded: ${e.message}`)
  }
  const imgErrors = imageQualityErrors(metrics, spec)
  if (imgErrors.length) fail(`external news image failed quality checks: ${imgErrors.join('; ')} | metrics=${JSON.stringify(metrics)}`)
  const { default: sharp } = await import('sharp')
  fs.mkdirSync(NEWS_COVER_DIR, { recursive: true })
  const localFile = path.join(NEWS_COVER_DIR, `${brief.slug}.webp`)
  await sharp(buf, { failOn: 'error' }).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(localFile)

  const out = {
    ...brief,
    product_cta: 'forbidden',
    compliance_class: sensitive ? 'sensitive' : 'standard',
    image_original_url: brief.image_url,
    image_local: `${NEWS_COVER_URL_PREFIX}${brief.slug}.webp`,
    image_checks: metrics,
    status: 'queued',
    used_slug: null,
    created_at: brief.created_at || nowIso(),
    saved_at: nowIso(),
  }
  const dest = path.join(BRIEFS_DIR, `${brief.brief_date}-${brief.slug}.json`)
  writeJson(dest, out)
  console.log(`SAVED brief: ${path.relative(process.cwd(), dest)}`)
  console.log(`image: ${out.image_local} | checks=${JSON.stringify(metrics)}`)
  if (warnings.length) console.log('WARNINGS:\n  - ' + warnings.join('\n  - '))
  console.log('Next: write the news draft JSON to seo/drafts/' + brief.slug + '.json using this brief, then run: node seo/scripts/seo-article-audit.mjs check ' + brief.slug)
}

async function main() {
  if (cmd === 'list') {
    const files = fs.existsSync(BRIEFS_DIR) ? fs.readdirSync(BRIEFS_DIR).filter((f) => f.endsWith('.json')).sort() : []
    for (const f of files) {
      const b = readJson(path.join(BRIEFS_DIR, f))
      console.log(`${f} | ${b.status} | ${b.category} | ${b.title}`)
    }
    if (!files.length) console.log('(no briefs yet)')
    return
  }
  if (cmd === 'validate') {
    if (!fileArg) fail('usage: validate <brief.json>')
    const brief = readJson(fileArg)
    if (!brief) fail(`cannot read ${fileArg}`)
    const { errors, warnings } = validateBrief(brief)
    console.log(JSON.stringify({ ok: errors.length === 0, errors, warnings }, null, 2))
    if (errors.length) process.exit(1)
    return
  }
  if (cmd === 'save') {
    if (!fileArg) fail('usage: save <brief.json> [--replace]')
    await saveBrief(fileArg, flags.includes('--replace'))
    return
  }
  fail('usage: seo-news-brief.mjs <validate|save|list> [file] [--replace]')
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  main().catch((e) => fail(e.message))
}
