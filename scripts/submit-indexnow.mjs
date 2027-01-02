#!/usr/bin/env node
/**
 * Submit vapesooo.com URLs to IndexNow (Bing, Yandex, Seznam, ChatGPT Search index).
 *
 * Usage:
 *   npm run seo:indexnow                              # Submit all URLs from live sitemap.xml
 *   npm run seo:indexnow -- https://vapesooo.com/...  # Submit specific URL(s)
 */

const HOST = 'vapesooo.com'
const SITE_URL = `https://${HOST}`
const INDEXNOW_KEY = '566a1811676995b6aabc9e620d5f7f74'
const KEY_LOCATION = `${SITE_URL}/${INDEXNOW_KEY}.txt`
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'
const BATCH_SIZE = 10000

async function verifyKeyFile() {
  const res = await fetch(KEY_LOCATION, {
    headers: { 'User-Agent': 'Vapesooo-IndexNow-Submitter/1.0' },
  })
  if (!res.ok) {
    throw new Error(`Key file not live yet: ${KEY_LOCATION} returned HTTP ${res.status}. Wait for deployment to finish.`)
  }
  const text = (await res.text()).trim()
  if (text !== INDEXNOW_KEY) {
    throw new Error(`Key file content mismatch at ${KEY_LOCATION} (expected ${INDEXNOW_KEY}, got ${text.slice(0, 40)})`)
  }
}

async function fetchSitemapUrls() {
  const sitemapUrl = `${SITE_URL}/sitemap.xml`
  const res = await fetch(sitemapUrl, {
    headers: { 'User-Agent': 'Vapesooo-IndexNow-Submitter/1.0' },
  })
  if (!res.ok) {
    throw new Error(`Failed to fetch ${sitemapUrl}: HTTP ${res.status}`)
  }
  const xml = await res.text()
  const urls = Array.from(xml.matchAll(/<loc>(https?:\/\/[^<]+)<\/loc>/g), (m) => m[1].trim())
  return [...new Set(urls)]
}

async function submitBatch(urlList) {
  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  }
  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  })
  const body = await res.text()
  if (res.status !== 200 && res.status !== 202) {
    throw new Error(`IndexNow submission failed: HTTP ${res.status} — ${body}`)
  }
  return { status: res.status, count: urlList.length }
}

async function main() {
  const cliUrls = process.argv.slice(2).filter((arg) => arg.startsWith('http'))
  console.log(`Verifying key file at ${KEY_LOCATION} ...`)
  await verifyKeyFile()
  console.log('Key file verified OK.')

  const urls = cliUrls.length > 0 ? [...new Set(cliUrls)] : await fetchSitemapUrls()
  if (urls.length === 0) {
    throw new Error('No URLs found to submit.')
  }
  console.log(`Preparing to submit ${urls.length} URL(s) to IndexNow (Bing / Yandex / Seznam) ...`)

  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    const batch = urls.slice(i, i + BATCH_SIZE)
    const result = await submitBatch(batch)
    console.log(`Batch ${Math.floor(i / BATCH_SIZE) + 1}: HTTP ${result.status} — submitted ${result.count} URLs`)
  }
  console.log('IndexNow submission completed successfully.')
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
