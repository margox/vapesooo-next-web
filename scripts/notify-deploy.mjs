#!/usr/bin/env node

// Triggers the Tencent Cloud Pages deployment webhook with a POST request.
// Usage: npm run deploy:notify   (or set DEPLOY_WEBHOOK_URL to override the URL)

const WEBHOOK_URL =
  process.env.DEPLOY_WEBHOOK_URL ||
  'https://pages-api.cloud.tencent.com/v1/webhook/de968a55bb15107ce33a33068369bbad4d77b5265074a795bfd0645ce1f025af'

const response = await fetch(WEBHOOK_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({}),
})

const text = await response.text()
console.log(`deploy webhook: HTTP ${response.status} ${text}`)
if (!response.ok) process.exit(1)
