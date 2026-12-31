#!/usr/bin/env node
// Vapesooo SEO article audit CLI — deterministic hard checks + fail-closed publish.
// Commands:
//   list
//   show <slug> [--full]
//   check <slug>
//   apply-repair <slug> <repair.json>
//   approve <slug> [--note "text"] [--reviewer "name"] [--no-push] [--no-deploy]
//   reject <slug> --reason "text" [--no-push]
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  ARCHIVE_DIR,
  ARTICLES_DIR,
  BRIEFS_DIR,
  DEFAULT_WEBHOOK_URL,
  DRAFTS_DIR,
  LOGS_DIR,
  REJECTED_DIR,
  REPO_ROOT,
  analyzeImage,
  briefPathForSlug,
  countH2,
  coverFamilyKey,
  draftPath,
  extractFaq,
  extractLinks,
  getSection,
  imageQualityErrors,
  jaccard,
  loadCatalogue,
  loadCoverUsage,
  loadSpec,
  logPath,
  nowIso,
  numericTokens,
  paragraphs,
  publicFileFromUrl,
  readJson,
  saveCoverUsage,
  sentences,
  shingles,
  todayInTz,
  wordCount,
  writeJson,
} from './lib.mjs'
import { validateBrief } from './seo-news-brief.mjs'

const spec = loadSpec()
const C = spec.compliance
const L = spec.limits
const T = spec.types
const catalogue = loadCatalogue()

const domainAllowed = (host) => C.sourceLinkAllowlist.some((d) => host === d || host.endsWith('.' + d))
const isSensitiveCategory = (cat) => C.sensitiveCategories.includes(cat)

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function claimRegex(phrase) {
  return new RegExp(`(^|[^\\p{L}])${escapeRe(phrase).replace(/\s+/g, '\\s+')}([^\\p{L}]|$)`, 'iu')
}

function existingPublished(type) {
  const dir = path.join(ARTICLES_DIR, type === 'news' ? 'news' : 'guides')
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(dir, f)))
    .filter(Boolean)
}

function findBrief(draft) {
  if (draft.brief_file) {
    const p = path.isAbsolute(draft.brief_file) ? draft.brief_file : path.join(REPO_ROOT, draft.brief_file)
    if (fs.existsSync(p)) return readJson(p)
  }
  const p = briefPathForSlug(draft.slug)
  return p ? readJson(p) : null
}

export async function runChecks(draft) {
  const errors = []
  const warnings = []
  const type = draft.type === 'news' ? 'news' : 'evergreen'
  const isNews = type === 'news'
  const tSpec = T[type]
  const slug = draft.slug || ''
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('invalid or missing slug (lowercase kebab-case)')
  if (!draft.author) errors.push('missing author')

  const locales = draft.locales || {}
  const missingLocales = spec.locales.filter((loc) => !locales[loc]?.title || !locales[loc]?.summary || !locales[loc]?.body)
  if (missingLocales.length) errors.push(`missing locale content: ${missingLocales.join(', ')}`)
  const en = locales.en
  if (!en) return { errors, warnings, stats: {} }

  // ---- brief (news) ----
  let brief = null
  if (isNews) {
    brief = findBrief(draft)
    if (!brief) errors.push('news: brief not found (save a queued brief first)')
    else {
      const bv = validateBrief(brief)
      for (const e of bv.errors) errors.push(`brief: ${e}`)
      if (brief.status === 'skipped') errors.push('news: brief is skipped')
      if (brief.product_cta !== 'forbidden') errors.push("news: brief product_cta must be 'forbidden'")
      if (brief.compliance_class === 'sensitive' && draft.compliance_class !== 'sensitive') errors.push('news: sensitive brief requires draft compliance_class=sensitive')
      if (brief.image_local && draft.cover_image !== brief.image_local) errors.push(`news: cover_image must equal brief image_local (${brief.image_local})`)
      if (brief.compliance_class === 'sensitive' && (draft.related_products || []).length) errors.push('news: related_products must be empty')
    }
    if ((draft.related_products || []).length) errors.push('news: related_products must be empty')
    if (draft.compliance_class === 'sensitive' && !isSensitiveCategory(draft.category)) warnings.push('compliance_class=sensitive but category is not in sensitiveCategories')
  } else {
    if (!draft.category) warnings.push('evergreen: category is empty')
    for (const ps of draft.related_products || []) if (!catalogue.has(ps)) errors.push(`related_products contains unknown product: ${ps}`)
    if (draft.related_products && draft.related_products.length > 4) warnings.push('related_products has more than 4 items (site shows max 4)')
  }
  if (isNews && draft.category && !C.allowedNewsCategories.includes(draft.category)) errors.push(`news: category "${draft.category}" not allowed`)

  // ---- tags ----
  const tags = Array.isArray(draft.tags) ? draft.tags : []
  if (tags.length < L.tagsMin || tags.length > L.tagsMax) errors.push(`tags count ${tags.length} outside ${L.tagsMin}-${L.tagsMax}`)

  // ---- cover ----
  let metrics = null
  const prefix = isNews ? spec.coverImageRules.newsPrefix : spec.coverImageRules.guidePrefix
  if (!draft.cover_image) errors.push('missing cover_image')
  else if (!String(draft.cover_image).startsWith(prefix)) errors.push(`cover_image must start with ${prefix}`)
  else {
    const file = publicFileFromUrl(draft.cover_image)
    if (!fs.existsSync(file)) errors.push(`cover file missing: ${draft.cover_image}`)
    else {
      try {
        metrics = await analyzeImage(file)
        for (const e of imageQualityErrors(metrics, spec)) errors.push(`cover: ${e}`)
      } catch (e) {
        errors.push(`cover: cannot decode image (${e.message})`)
      }
    }
  }
  // cover reuse gap: every article must have a cover; a cover (or an alternate shot of
  // the same pool product) may only be reused after at least N published articles.
  const minGap = Number.isFinite(spec.coverImageRules.minArticlesBetweenReuse) ? spec.coverImageRules.minArticlesBetweenReuse : 10
  if (draft.cover_image) {
    const coverKey = coverFamilyKey(draft.cover_image)
    const published = [...existingPublished('news'), ...existingPublished('evergreen')]
      .filter((a) => a && a.slug !== slug && a.coverImage)
      .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0))
    const prior = published.find((a) => coverFamilyKey(a.coverImage) === coverKey)
    if (prior) {
      const sinceCount = published.filter((a) => Date.parse(a.publishedAt || 0) > Date.parse(prior.publishedAt || 0)).length
      if (sinceCount < minGap) {
        errors.push(`cover reused too soon: ${sinceCount} article(s) since ${prior.slug} (${prior.coverImage}); need at least ${minGap} articles between reuses`)
      }
    }
  }

  // ---- similarity to published articles ----
  const enText = `${en.title || ''} ${en.summary || ''}`
  const enShingles = shingles(enText)
  let maxSim = 0
  let maxSimSlug = ''
  for (const other of existingPublished(type)) {
    if (other.slug === slug) continue
    const o = other.locales?.en
    if (!o) continue
    const sim = jaccard(enShingles, shingles(`${o.title} ${o.summary}`))
    if (sim > maxSim) {
      maxSim = sim
      maxSimSlug = other.slug
    }
    if (o.title && o.title.trim().toLowerCase() === String(en.title || '').trim().toLowerCase()) errors.push(`duplicate title with published article: ${other.slug}`)
  }
  if (maxSim > L.topicSimilarityMax) errors.push(`topic/title too similar to published article ${maxSimSlug} (similarity ${maxSim.toFixed(2)} > ${L.topicSimilarityMax})`)

  // ---- per-locale checks ----
  const enWords = wordCount(en.body)
  const enNums = numericTokens(`${en.title} ${en.summary} ${en.body}`)
  const enLinks = extractLinks(en.body)
  for (const loc of spec.locales) {
    const c = locales[loc]
    if (!c) continue
    const title = String(c.title || '').trim()
    const summary = String(c.summary || '').trim()
    const body = String(c.body || '')
    if (title.length < L.titleMin || title.length > L.titleMax) errors.push(`[${loc}] title length ${title.length} outside ${L.titleMin}-${L.titleMax}`)
    if (summary.length < L.summaryMin || summary.length > L.summaryMax) errors.push(`[${loc}] summary length ${summary.length} outside ${L.summaryMin}-${L.summaryMax}`)
    if (!/[.!?。！？…"”»)]$/.test(summary)) errors.push(`[${loc}] summary must end with terminal punctuation`)
    if (/(\.\.\.|…)\s*$/.test(summary)) errors.push(`[${loc}] summary appears truncated (ellipsis)`)
    const allText = `${title}\n${summary}\n${body}`
    for (const bad of ['TITLE:', '[[KEEP_', 'lorem ipsum', 'undefined', 'TODO:', '{{', '\uFFFD']) {
      if (allText.includes(bad)) errors.push(`[${loc}] placeholder/mojibake token: ${bad}`)
    }
    if (loc !== 'en' && /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(allText)) errors.push(`[${loc}] contains CJK characters`)
    if (loc === 'en' && /[\u4e00-\u9fff]/.test(`${title}\n${summary}`)) errors.push('[en] title/summary contains CJK')

    // Key facts
    const kf = getSection(body, 'Key facts')
    if (kf === null) errors.push(`[${loc}] missing "## Key facts" section`)
    else {
      const bullets = kf.split(/\r?\n/).filter((l) => /^\s*[-*]\s+\S/.test(l))
      if (bullets.length < L.keyFactsMin || bullets.length > L.keyFactsMax) errors.push(`[${loc}] Key facts bullets ${bullets.length} outside ${L.keyFactsMin}-${L.keyFactsMax}`)
    }

    // H2
    const h2 = countH2(body)
    if (h2 < tSpec.h2Min) errors.push(`[${loc}] H2 count ${h2} < ${tSpec.h2Min}`)

    // FAQ
    const hasFaqHeading = /^##\s+FAQ\s*$/im.test(body)
    const faq = extractFaq(body)
    const plainQ = body.split(/\r?\n/).filter((l) => /^\s*Q[:：]/.test(l))
    if (plainQ.length) errors.push(`[${loc}] FAQ questions must use bold **Q: ...** format`)
    if (tSpec.faqRequired) {
      if (!hasFaqHeading) errors.push(`[${loc}] missing "## FAQ" section`)
      if (faq.length < L.faqMin || faq.length > L.faqMax) errors.push(`[${loc}] FAQ pairs ${faq.length} outside ${L.faqMin}-${L.faqMax}`)
    } else if (hasFaqHeading && (faq.length < L.faqMin || faq.length > L.faqMax)) {
      errors.push(`[${loc}] optional FAQ section present but pairs ${faq.length} outside ${L.faqMin}-${L.faqMax}`)
    }

    // Word count
    const wc = wordCount(body)
    if (loc === 'en') {
      if (wc < tSpec.minWords || wc > tSpec.maxWords) errors.push(`[en] body words ${wc} outside ${tSpec.minWords}-${tSpec.maxWords}`)
    } else {
      if (locales.en && title === locales.en.title && summary === locales.en.summary && body === locales.en.body) errors.push(`[${loc}] content identical to English (not translated)`)
      if (wc < L.localeWordsMin) errors.push(`[${loc}] body words ${wc} < ${L.localeWordsMin}`)
      if (enWords > 0) {
        const ratio = wc / enWords
        if (ratio < L.localeRatioMin || ratio > L.localeRatioMax) errors.push(`[${loc}] word ratio ${ratio.toFixed(2)} outside ${L.localeRatioMin}-${L.localeRatioMax}`)
      }
      const locNums = numericTokens(`${title} ${summary} ${body}`)
      let kept = 0
      for (const n of enNums) if (locNums.has(n)) kept++
      const retention = enNums.size ? kept / enNums.size : 1
      if (retention < L.numericRetentionMin) errors.push(`[${loc}] numeric retention ${(retention * 100).toFixed(0)}% < ${(L.numericRetentionMin * 100).toFixed(0)}%`)
      for (const l of enLinks) if (!body.includes(l.url)) errors.push(`[${loc}] missing link from English body: ${l.url}`)
    }

    // Links
    const links = extractLinks(body)
    const internal = links.filter((l) => l.url.startsWith('/'))
    const external = links.filter((l) => /^https?:\/\//i.test(l.url))
    if (isNews) {
      if (internal.length) errors.push(`[${loc}] news must not contain internal links: ${internal.map((l) => l.url).join(', ')}`)
      if (/(?:^|[\s("'`])\/(products|how-to-order|authenticity|contact|guides|news)\b/.test(body.replace(/\[[^\]]*\]\([^)]*\)/g, ' '))) {
        errors.push(`[${loc}] news body mentions internal/product path`)
      }
      if (external.length < tSpec.externalLinksMin || external.length > tSpec.externalLinksMax) errors.push(`[${loc}] external links ${external.length} outside ${tSpec.externalLinksMin}-${tSpec.externalLinksMax}`)
      for (const l of external) {
        let u
        try {
          u = new URL(l.url)
        } catch {
          errors.push(`[${loc}] invalid url: ${l.url}`)
          continue
        }
        if (!domainAllowed(u.hostname.toLowerCase())) errors.push(`[${loc}] external link domain not allowlisted: ${u.hostname}`)
        const briefSources = brief?.sources || []
        if (briefSources.length && !briefSources.some((s) => s.url === l.url)) errors.push(`[${loc}] external link not an exact brief source URL: ${l.url}`)
      }
    } else {
      if (external.length) errors.push(`[${loc}] evergreen must not contain external links: ${external.map((l) => l.url).join(', ')}`)
      for (const req of spec.requiredLinks) {
        const p = req.replace(/\/$/, '')
        const ok = internal.some((l) => l.url === req || l.url === p || l.url.startsWith(p + '/') || l.url.startsWith(p + '?'))
        if (!ok) errors.push(`[${loc}] missing required link ${req}`)
      }
      if (spec.requiredProductLink) {
        const prodLinks = internal.filter((l) => /^\/products\/[a-z0-9-]+/.test(l.url))
        if (!prodLinks.length) errors.push(`[${loc}] missing product link /products/<slug>`)
        for (const l of prodLinks) {
          const s = l.url.split(/[?#]/)[0].split('/')[2]
          if (!catalogue.has(s)) errors.push(`[${loc}] product link not in catalogue: ${l.url}`)
        }
      }
      for (const l of internal) {
        const p = l.url.split(/[?#]/)[0]
        const ok = ['/', '/products', '/contact', '/faq', '/about', '/guides', '/news'].includes(p) || p.startsWith('/guides/') || p.startsWith('/news/') || /^\/products\/[a-z0-9-]+$/.test(p)
        if (!ok) errors.push(`[${loc}] internal link not allowed: ${l.url}`)
      }
    }
  }

  // ---- banned claims ----
  const softClaims = ['guarantee', 'guaranteed', 'cure', 'cures', 'clinically proven', 'fda approved', 'health benefit', 'health benefits', 'therapeutic', 'best seller', 'bestseller', 'top rated', 'number one', 'most popular', 'popular choice', 'quit smoking']
  const claimList = isNews ? softClaims : spec.bannedClaims
  for (const loc of spec.locales) {
    const c = locales[loc]
    if (!c) continue
    const hay = isNews ? `${c.title}\n${c.summary}` : `${c.title}\n${c.summary}\n${c.body}`
    for (const claim of claimList) {
      if (claimRegex(claim).test(hay)) errors.push(`[${loc}] banned claim phrase: "${claim}"`)
    }
    if (isNews && loc !== 'en') {
      // for news body only check title/summary (same as EN) plus soft claims already covered above
    }
  }

  // ---- anti-padding (EN body; other locales reflected) ----
  const fillerHits = []
  const enBodyLower = String(en.body || '').toLowerCase()
  for (const phrase of spec.qualityRubric.fillerPhrases) {
    const re = new RegExp(escapeRe(phrase).toLowerCase(), 'g')
    const hits = (enBodyLower.match(re) || []).length
    if (hits > 0) fillerHits.push(`${phrase} x${hits}`)
  }
  const fillerTotal = fillerHits.reduce((n, s) => n + Number(s.split(' x').pop()), 0)
  if (fillerTotal > spec.qualityRubric.maxFillerPhraseHits) errors.push(`filler phrases hit ${fillerTotal} > ${spec.qualityRubric.maxFillerPhraseHits}: ${fillerHits.join(', ')}`)

  const sents = sentences(en.body)
  const uniqS = new Set(sents)
  const repSentenceRatio = sents.length ? 1 - uniqS.size / sents.length : 0
  if (repSentenceRatio > spec.qualityRubric.maxRepeatedSentenceRatio) errors.push(`repeated sentence ratio ${repSentenceRatio.toFixed(2)} > ${spec.qualityRubric.maxRepeatedSentenceRatio}`)

  const paras = paragraphs(en.body)
  const uniqP = new Set(paras)
  const repParaRatio = paras.length ? 1 - uniqP.size / paras.length : 0
  if (repParaRatio > spec.qualityRubric.maxRepeatedParagraphRatio) errors.push(`repeated paragraph ratio ${repParaRatio.toFixed(2)} > ${spec.qualityRubric.maxRepeatedParagraphRatio}`)

  const stats = {
    type,
    enWords,
    h2: countH2(en.body),
    locales: spec.locales.filter((l) => Boolean(locales[l])).length,
    maxSimilarity: Number(maxSim.toFixed(2)),
    maxSimilaritySlug: maxSimSlug || null,
    cover: draft.cover_image || null,
    imageMetrics: metrics,
    fillerHits: fillerTotal,
    repairRounds: draft.repair_rounds || 0,
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)], stats, brief }
}

function loadDraftOrFail(slug) {
  const draft = readJson(draftPath(slug))
  if (!draft) {
    console.error(`DRAFT NOT FOUND: seo/drafts/${slug}.json`)
    process.exit(1)
  }
  return draft
}

function loadLog(slug) {
  return readJson(logPath(slug), null)
}

function saveLog(log) {
  writeJson(logPath(log.slug), log)
}

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (e) {
    if (allowFail) return ''
    throw new Error(`git ${args.join(' ')} failed: ${e.stderr || e.message}`)
  }
}

function commitAndPush(paths, message, { push = true } = {}) {
  for (const p of paths) git(['add', '-A', '--', p])
  const status = git(['status', '--porcelain', '--', ...paths], { allowFail: true })
  if (!status) {
    console.log('git: nothing to commit')
  } else {
    git(['commit', '-m', message])
    console.log('git: committed', message)
  }
  if (push) {
    try {
      git(['push', 'origin', 'HEAD:main'])
      console.log('git: pushed to origin/main')
    } catch (e) {
      console.error('git push failed:', e.message)
      throw e
    }
  }
}

async function notifyDeploy() {
  const url = process.env.DEPLOY_WEBHOOK_URL || DEFAULT_WEBHOOK_URL
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(20000) })
    const text = await res.text()
    console.log(`deploy webhook: HTTP ${res.status} ${text.slice(0, 200)}`)
  } catch (e) {
    console.error('deploy webhook failed:', e.message)
  }
}

async function cmdCheck(slug) {
  const draft = loadDraftOrFail(slug)
  const { errors, warnings, stats, brief } = await runChecks(draft)
  const prev = loadLog(slug)
  const log = {
    slug,
    article_type: draft.type,
    brief_file: brief ? `seo/news-briefs/${draft.brief_date || todayInTz(spec.site?.timezone)}-${brief.slug}.json` : draft.brief_file || null,
    compliance_class: draft.compliance_class || 'standard',
    spec_version: spec.version,
    result: prev?.result === 'passed' || prev?.result === 'rejected' ? prev.result : 'pending',
    checks: { errors, warnings, stats },
    checked_at: nowIso(),
    reviewed_by: prev?.reviewed_by || null,
    note: prev?.note || '',
    repair_rounds: draft.repair_rounds || prev?.repair_rounds || 0,
    date: draft.brief_date || prev?.date || null,
  }
  saveLog(log)
  console.log(`CHECK ${slug} (${draft.type}): ${errors.length ? 'FAIL' : 'PASS'} — errors=${errors.length} warnings=${warnings.length}`)
  if (errors.length) console.log('ERRORS:\n  - ' + errors.join('\n  - '))
  if (warnings.length) console.log('WARNINGS:\n  - ' + warnings.join('\n  - '))
  console.log('STATS: ' + JSON.stringify(stats))
  process.exitCode = errors.length ? 1 : 0
  return errors
}

async function cmdApprove(slug, flags) {
  const draft = loadDraftOrFail(slug)
  const log = loadLog(slug)
  if (log && log.result === 'rejected') {
    console.error('Cannot approve: audit log is rejected. Create a new draft/brief instead.')
    process.exit(1)
  }
  const { errors, warnings, stats, brief } = await runChecks(draft)
  if (errors.length) {
    console.error('APPROVE BLOCKED — deterministic checks failed:')
    console.error('  - ' + errors.join('\n  - '))
    process.exit(1)
  }
  // Fail-closed publish: require passed result set below + all locales present
  for (const loc of spec.locales) {
    const c = draft.locales?.[loc]
    if (!c?.title || !c?.summary || !c?.body) {
      console.error(`APPROVE BLOCKED — locale ${loc} missing`)
      process.exit(1)
    }
  }
  const flagVal = (name) => {
    const i = flags.indexOf(name)
    return i >= 0 ? flags[i + 1] : undefined
  }
  const reviewer = flagVal('--reviewer') || 'Vapesooo SEO Editorial Audit'
  const note = flagVal('--note') || ''
  const now = nowIso()
  const isNews = draft.type === 'news'
  const readingMinutes = Math.max(1, Math.round(stats.enWords / 200))
  const published = {
    slug: draft.slug,
    type: draft.type,
    status: 'published',
    publishedAt: now,
    author: draft.author || spec.author,
    category: draft.category || (isNews ? 'industry' : 'vape-guides'),
    ...(draft.compliance_class ? { complianceClass: draft.compliance_class } : {}),
    tags: draft.tags || [],
    coverImage: draft.cover_image,
    ...(draft.image_credit || brief?.image_credit ? { imageCredit: draft.image_credit || brief.image_credit } : {}),
    ...(isNews ? { sources: (brief?.sources || draft.sources || []).map((s) => ({ label: s.label, url: s.url })) } : {}),
    ...(!isNews && draft.related_products?.length ? { relatedProducts: draft.related_products } : {}),
    readingMinutes,
    locales: Object.fromEntries(spec.locales.map((loc) => [loc, { title: draft.locales[loc].title, summary: draft.locales[loc].summary, body: draft.locales[loc].body }])),
  }
  const dir = isNews ? 'news' : 'guides'
  const articleFile = path.join(ARTICLES_DIR, dir, `${draft.slug}.json`)
  writeJson(articleFile, published)

  // cover usage ledger (keyed by cover family so alternate shots share one history)
  const usage = loadCoverUsage()
  const coverKey = coverFamilyKey(draft.cover_image)
  const prevUsage = usage[coverKey] || usage[draft.cover_image] || {}
  const coverHistory = Array.isArray(prevUsage.history)
    ? prevUsage.history.slice()
    : (prevUsage.slug ? [{ slug: prevUsage.slug, usedAt: prevUsage.usedAt }] : [])
  coverHistory.push({ slug: draft.slug, usedAt: now })
  usage[coverKey] = { slug: draft.slug, usedAt: now, cover: draft.cover_image, history: coverHistory }
  if (coverKey !== draft.cover_image) delete usage[draft.cover_image]
  saveCoverUsage(usage)

  // brief → used
  let briefFile = null
  if (isNews && brief) {
    const bp = briefPathForSlug(draft.slug)
    if (bp) {
      briefFile = bp
      const b = readJson(bp)
      b.status = 'used'
      b.used_slug = draft.slug
      b.used_at = now
      writeJson(bp, b)
    }
  }

  // audit log: passed (required before/at publish)
  const passedLog = {
    slug: draft.slug,
    article_type: draft.type,
    brief_file: briefFile ? path.relative(REPO_ROOT, briefFile).replace(/\\/g, '/') : draft.brief_file || null,
    compliance_class: draft.compliance_class || 'standard',
    spec_version: spec.version,
    result: 'passed',
    checks: { errors: [], warnings, stats },
    checked_at: now,
    reviewed_by: reviewer,
    note,
    repair_rounds: draft.repair_rounds || 0,
    date: draft.brief_date || todayInTz(spec.site?.timezone),
    published_at: now,
  }
  saveLog(passedLog)

  // archive draft
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true })
  draft.status = 'published'
  draft.published_at = now
  draft.audit_result = 'passed'
  writeJson(path.join(ARCHIVE_DIR, `${draft.slug}.json`), draft)
  fs.rmSync(draftPath(draft.slug), { force: true })

  console.log(`APPROVED & PUBLISHED: ${draft.type} / ${draft.slug}`)
  console.log(`  article: ${path.relative(REPO_ROOT, articleFile).replace(/\\/g, '/')}`)
  console.log(`  reading minutes: ${readingMinutes} | en words: ${stats.enWords} | cover: ${draft.cover_image}`)

  // commit + push + deploy
  const push = !flags.includes('--no-push')
  const deploy = !flags.includes('--no-deploy') && push
  commitAndPush(
    [
      path.join('src/data/articles', dir),
      'public/images/seo',
      'seo/cover-usage.json',
      'seo/audit-logs',
      'seo/news-briefs',
      'seo/drafts',
    ],
    `content(seo): publish ${draft.type} ${draft.slug}`,
    { push }
  )
  if (deploy) await notifyDeploy()
}

function cmdReject(slug, flags) {
  const draft = loadDraftOrFail(slug)
  const ri = flags.indexOf('--reason')
  const reason = ri >= 0 ? flags[ri + 1] : 'rejected by editorial audit'
  if (!reason) {
    console.error('reject requires --reason "text"')
    process.exit(1)
  }
  const prev = loadLog(slug)
  const log = {
    slug,
    article_type: draft.type,
    brief_file: draft.brief_file || null,
    compliance_class: draft.compliance_class || 'standard',
    spec_version: spec.version,
    result: 'rejected',
    checks: prev?.checks || { errors: [], warnings: [], stats: {} },
    checked_at: nowIso(),
    reviewed_by: prev?.reviewed_by || 'Vapesooo SEO Editorial Audit',
    note: reason,
    repair_rounds: draft.repair_rounds || 0,
    date: draft.brief_date || todayInTz(spec.site?.timezone),
  }
  saveLog(log)
  fs.mkdirSync(REJECTED_DIR, { recursive: true })
  draft.status = 'rejected'
  draft.reject_reason = reason
  writeJson(path.join(REJECTED_DIR, `${slug}.json`), draft)
  fs.rmSync(draftPath(slug), { force: true })
  // brief skipped
  const bp = briefPathForSlug(slug)
  if (bp) {
    const b = readJson(bp)
    if (b && b.status !== 'used') {
      b.status = 'skipped'
      b.skipped_reason = reason
      b.skipped_at = nowIso()
      writeJson(bp, b)
    }
  }
  // remove draft-only cover (news cover is unique to the rejected article; guide covers from pool are shared and kept)
  if (draft.type === 'news' && draft.cover_image && String(draft.cover_image).startsWith(spec.coverImageRules.newsPrefix)) {
    const f = publicFileFromUrl(draft.cover_image)
    if (fs.existsSync(f)) fs.rmSync(f, { force: true })
  }
  console.log(`REJECTED: ${draft.type} / ${slug} — ${reason}`)
  if (!flags.includes('--no-push')) {
    try {
      commitAndPush(['seo'], `content(seo): reject ${draft.type} ${slug}`, { push: true })
    } catch (e) {
      console.error('git commit/push for reject failed (changes remain local):', e.message)
    }
  }
}

function cmdApplyRepair(slug, repairFile) {
  const draft = loadDraftOrFail(slug)
  const repair = readJson(repairFile)
  if (!repair) {
    console.error(`cannot read repair JSON: ${repairFile}`)
    process.exit(1)
  }
  const allowedLocales = new Set(spec.locales)
  let changed = 0
  if (repair.locales && typeof repair.locales === 'object') {
    for (const [loc, fields] of Object.entries(repair.locales)) {
      if (!allowedLocales.has(loc) || !fields || typeof fields !== 'object') continue
      draft.locales[loc] = draft.locales[loc] || { title: '', summary: '', body: '' }
      for (const key of ['title', 'summary', 'body']) {
        if (typeof fields[key] === 'string' && fields[key].trim()) {
          draft.locales[loc][key] = fields[key]
          changed++
        }
      }
    }
  }
  if (typeof repair.cover_image === 'string' && repair.cover_image.trim()) {
    draft.cover_image = repair.cover_image.trim()
    changed++
  }
  if (typeof repair.image_credit === 'string' && repair.image_credit.trim()) {
    draft.image_credit = repair.image_credit.trim()
    changed++
  }
  if (Array.isArray(repair.tags)) {
    draft.tags = repair.tags
    changed++
  }
  if (Array.isArray(repair.related_products)) {
    draft.related_products = repair.related_products
    changed++
  }
  if (typeof repair.category === 'string' && repair.category.trim()) {
    draft.category = repair.category.trim()
    changed++
  }
  draft.repair_rounds = (draft.repair_rounds || 0) + 1
  draft.updated_at = nowIso()
  draft.repair_note = repair.note || draft.repair_note || ''
  writeJson(draftPath(slug), draft)
  const prev = loadLog(slug)
  saveLog({
    slug,
    article_type: draft.type,
    brief_file: draft.brief_file || prev?.brief_file || null,
    compliance_class: draft.compliance_class || 'standard',
    spec_version: spec.version,
    result: 'pending',
    checks: prev?.checks || { errors: [], warnings: [], stats: {} },
    checked_at: nowIso(),
    reviewed_by: null,
    note: repair.note || prev?.note || '',
    repair_rounds: draft.repair_rounds,
    date: draft.brief_date || prev?.date || null,
  })
  console.log(`REPAIR APPLIED to ${slug}: ${changed} field(s) updated, repair_rounds=${draft.repair_rounds}`)
  console.log(`Next: node seo/scripts/seo-article-audit.mjs check ${slug}`)
}

function cmdShow(slug, flags) {
  const draft = loadDraftOrFail(slug)
  const log = loadLog(slug)
  const full = flags.includes('--full')
  console.log(`# ${draft.type.toUpperCase()} DRAFT: ${draft.slug}`)
  console.log(`- status: ${draft.status || 'pending'} | audit: ${log?.result || 'not checked'} | repair_rounds: ${draft.repair_rounds || 0} | date: ${draft.brief_date || '-'}`)
  console.log(`- author: ${draft.author} | category: ${draft.category} | compliance: ${draft.compliance_class || 'standard'}`)
  console.log(`- cover: ${draft.cover_image} | credit: ${draft.image_credit || '-'} | tags: ${(draft.tags || []).join(', ')}`)
  console.log(`- related_products: ${(draft.related_products || []).join(', ') || '-'} | brief_file: ${draft.brief_file || '-'}`)
  if (log?.checks) {
    console.log(`- last check: errors=${log.checks.errors?.length || 0} warnings=${log.checks.warnings?.length || 0} stats=${JSON.stringify(log.checks.stats)}`)
    for (const e of log.checks.errors || []) console.log(`  ERROR: ${e}`)
    for (const w of log.checks.warnings || []) console.log(`  WARN: ${w}`)
  }
  const en = draft.locales?.en
  if (en) {
    console.log(`\n## EN\nTITLE: ${en.title}\nSUMMARY: ${en.summary}\n\n${en.body}`)
  }
  for (const loc of spec.locales) {
    if (loc === 'en') continue
    const c = draft.locales?.[loc]
    if (!c) {
      console.log(`\n## ${loc}: MISSING`)
      continue
    }
    console.log(`\n## ${loc}\nTITLE: ${c.title}\nSUMMARY: ${c.summary}\n${full ? c.body : c.body.slice(0, 420) + (c.body.length > 420 ? ' …[truncated, use --full]' : '')}`)
  }
}

function cmdList() {
  const drafts = fs.existsSync(DRAFTS_DIR) ? fs.readdirSync(DRAFTS_DIR).filter((f) => f.endsWith('.json')).sort() : []
  console.log('DRAFTS:')
  for (const f of drafts) {
    const d = readJson(path.join(DRAFTS_DIR, f))
    const l = loadLog(d.slug)
    console.log(`  ${d.slug} | ${d.type} | draft=${d.status || 'pending'} | audit=${l?.result || 'unchecked'} | errors=${l?.checks?.errors?.length ?? '-'} | date=${d.brief_date || '-'}`)
  }
  if (!drafts.length) console.log('  (none)')
  const logs = fs.existsSync(LOGS_DIR) ? fs.readdirSync(LOGS_DIR).filter((f) => f.endsWith('.json')).sort() : []
  console.log('RECENT LOGS:')
  for (const f of logs.slice(-15)) {
    const l = readJson(path.join(LOGS_DIR, f))
    console.log(`  ${l.slug} | ${l.article_type} | ${l.result} | published=${l.published_at || '-'} | note=${(l.note || '').slice(0, 60)}`)
  }
  const briefs = fs.existsSync(BRIEFS_DIR) ? fs.readdirSync(BRIEFS_DIR).filter((f) => f.endsWith('.json')).sort() : []
  console.log('BRIEFS:')
  for (const f of briefs.slice(-10)) {
    const b = readJson(path.join(BRIEFS_DIR, f))
    console.log(`  ${f} | ${b.status} | ${b.category} | ${b.title}`)
  }
}

const [cmd, ...rest] = process.argv.slice(2)
const flags = rest.filter((r) => r.startsWith('--'))
const positional = rest.filter((r) => !r.startsWith('--') && !(rest[rest.indexOf(r) - 1] || '').startsWith('--'))

async function main() {
  if (cmd === 'list') return cmdList()
  if (cmd === 'show') {
    if (!positional[0]) throw new Error('usage: show <slug> [--full]')
    return cmdShow(positional[0], flags)
  }
  if (cmd === 'check') {
    if (!positional[0]) throw new Error('usage: check <slug>')
    return cmdCheck(positional[0])
  }
  if (cmd === 'apply-repair') {
    if (!positional[0] || !positional[1]) throw new Error('usage: apply-repair <slug> <repair.json>')
    return cmdApplyRepair(positional[0], positional[1])
  }
  if (cmd === 'approve') {
    if (!positional[0]) throw new Error('usage: approve <slug> [--note "x"] [--reviewer "x"] [--no-push] [--no-deploy]')
    return cmdApprove(positional[0], flags)
  }
  if (cmd === 'reject') {
    if (!positional[0]) throw new Error('usage: reject <slug> --reason "x"')
    return cmdReject(positional[0], flags)
  }
  throw new Error('usage: seo-article-audit.mjs <list|show|check|apply-repair|approve|reject> ...')
}

main().catch((e) => {
  console.error('AUDIT ERROR:', e.message)
  process.exit(1)
})
