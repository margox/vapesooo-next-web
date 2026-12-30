#!/usr/bin/env node
// Weekly supplier-sheet scanner.
// - Fetches the Tencent Docs supplier price table, parses prices / warehouse availability / notes.
// - Compares with the previous snapshot.
// - If changed: regenerates the Word handbook, encrypts it (handbook.enc, state.enc) and updates hashes/status.
//
// Usage:
//   node pricing/scripts/weekly-update.mjs                 local scan: fetch → diff vs pricing/data/supplier-costs.json → update vault (+ baseline)
//   node pricing/scripts/weekly-update.mjs --report        local: fetch → print diff only (no writes)
//   node pricing/scripts/weekly-update.mjs --ci            cloud (GitHub Actions): no private key needed; exits 0 without touching files when nothing changed
//   Options: --tabs-dir <dir>  read sheet_online_<tab>.json instead of fetching live (offline)
//            --simulate-change <slug>  (with --ci/--out-dir) fake a price bump on one model to test the update path
//            --out-dir <dir>   write vault outputs to another directory (testing)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { fetchAllTabs } from './supplier-docs.mjs'
import { parseSupplier } from './parse-supplier.mjs'
import { buildHandbook } from './docx.mjs'
import { eur, fmt } from './pricing-calc.mjs'
import { PRICING_DIR, VAULT_DIR, PUBLIC_KEY_PATH, seal } from './vault.mjs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const CI = flag('--ci')
const REPORT = flag('--report')
const TABS_DIR = opt('--tabs-dir')
const OUT_DIR = opt('--out-dir') || VAULT_DIR
const SIMULATE = opt('--simulate-change')
const FORCE_CHANGE = flag('--force-change')
const NOTE = opt('--note')

const config = JSON.parse(fs.readFileSync(path.join(PRICING_DIR, 'config.json'), 'utf8'))
const flavors = JSON.parse(fs.readFileSync(path.join(PRICING_DIR, 'flavors.json'), 'utf8'))
const STATUS_PATH = path.join(PRICING_DIR, 'status.json')
const DATA_DIR = path.join(PRICING_DIR, 'data')
const BASELINE_PATH = path.join(DATA_DIR, 'supplier-costs.json')
const PUBLIC_ENC_PATH = path.join(PRICING_DIR, '..', 'public', 'pricing-vault', 'handbook.enc')

// The website page /pricing-vault fetches /pricing-vault/handbook.enc (static copy of the vault ciphertext).
// Only sync when writing to the real vault directory (never during --out-dir test runs).
function syncPublicCopy(outDir) {
  if (path.resolve(outDir) !== path.resolve(VAULT_DIR)) return
  fs.mkdirSync(path.dirname(PUBLIC_ENC_PATH), { recursive: true })
  fs.copyFileSync(path.join(outDir, 'handbook.enc'), PUBLIC_ENC_PATH)
}

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')

function canonicalSnapshot(snapshot) {
  const models = {}
  for (const slug of Object.keys(snapshot.models).sort()) {
    const m = snapshot.models[slug]
    const e = { brand: m.brand, title: m.title, dom: m.dom || null, eu: m.eu || null }
    if (m.quoteOnly) e.quoteOnly = true
    if (m.moqDom) e.moqDom = m.moqDom
    if (m.notes && m.notes.length) e.notes = [...m.notes].sort()
    models[slug] = e
  }
  return { schema: 1, doc_id: snapshot.doc_id, models, brandNotes: snapshot.brandNotes || {} }
}

function todayStr() {
  // Asia/Shanghai date
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}
function nowIso() {
  return new Date().toISOString()
}

const chLabel = (ch) => (ch === 'dom' ? '中国仓/国内发' : '海外仓')

function bracketMap(spec) {
  const m = new Map()
  if (spec?.brackets) for (const [min, cost] of spec.brackets) m.set(min, cost)
  return m
}
function fmtBrackets(spec) {
  if (!spec?.brackets?.length) return '无'
  return spec.brackets.map(([min, cost]) => `≥${min} ${fmt(cost)} ${spec.cur}`).join('，')
}

export function diffSnapshots(oldS, newS, cfg) {
  const changes = []
  const slugs = new Set([...Object.keys(oldS?.models || {}), ...Object.keys(newS.models)])
  for (const m of cfg.models) {
    if (!slugs.has(m.slug)) continue
    const o = oldS?.models?.[m.slug]
    const n = newS.models[m.slug]
    const title = n?.title || o?.title || m.slug
    if (!o && n) { changes.push(`新增型号报价：${title}`); continue }
    if (o && !n) { changes.push(`型号从供应商表消失（暂停报价）：${title}`); continue }
    for (const ch of ['dom', 'eu']) {
      const os = o[ch] || null
      const ns = n[ch] || null
      const osJ = JSON.stringify(os)
      const nsJ = JSON.stringify(ns)
      if (osJ === nsJ) continue
      if (!os && ns) { changes.push(`${title}：新增${chLabel(ch)}报价（${fmtBrackets(ns)}）`); continue }
      if (os && !ns) { changes.push(`${title}：移除${chLabel(ch)}报价（原 ${fmtBrackets(os)}）`); continue }
      const om = bracketMap(os)
      const nm = bracketMap(ns)
      const parts = []
      const mins = [...new Set([...om.keys(), ...nm.keys()])].sort((a, b) => a - b)
      for (const min of mins) {
        const a = om.get(min)
        const b = nm.get(min)
        const cur = (b !== undefined ? ns.cur : os.cur) || ns.cur
        if (a === undefined) parts.push(`新增 ≥${min} 档 ${fmt(b)} ${cur}`)
        else if (b === undefined) parts.push(`取消 ≥${min} 档（原 ${fmt(a)} ${cur}）`)
        else if (a !== b) parts.push(`≥${min} 档 ${fmt(a)}→${fmt(b)} ${cur}`)
      }
      if (JSON.stringify(os.brackets.map(([min]) => min)) !== JSON.stringify(ns.brackets.map(([min]) => min)) && !parts.length) {
        parts.push(`档位变化：${fmtBrackets(os)} → ${fmtBrackets(ns)}`)
      }
      changes.push(`${title} ${chLabel(ch)}（${ns.cur}）：${parts.join('；') || '档位/价格变化'}`)
    }
    const on = JSON.stringify(o.notes || [])
    const nn = JSON.stringify(n.notes || [])
    if (on !== nn) changes.push(`${title}：备注变化 ${[...(o.notes || []), '→', ...(n.notes || [])].join(' / ')}`)
  }
  const obn = oldS?.brandNotes || {}
  for (const brand of new Set([...Object.keys(obn), ...Object.keys(newS.brandNotes || {})])) {
    if (JSON.stringify(obn[brand] || []) !== JSON.stringify(newS.brandNotes?.[brand] || [])) {
      changes.push(`${brand} 品牌备注变化：${(newS.brandNotes?.[brand] || ['（无）']).join('；')}`)
    }
  }
  return changes
}

function readJsonIfExists(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return null }
}

async function fetchSnapshot() {
  let tabs
  if (TABS_DIR) {
    tabs = {}
    for (const t of config.supplierDoc.tabs) {
      tabs[t] = JSON.parse(fs.readFileSync(path.join(TABS_DIR, `sheet_online_${t}.json`), 'utf8')).rows
    }
  } else {
    tabs = await fetchAllTabs(config.supplierDoc.docId, config.supplierDoc.tabs)
  }
  const snapshot = parseSupplier(tabs, config)
  if (SIMULATE) {
    const m = snapshot.models[SIMULATE]
    if (m?.dom?.brackets?.length) m.dom.brackets[0][1] = Math.round((Number(m.dom.brackets[0][1]) + 0.1) * 100) / 100
    else if (m?.eu?.brackets?.length) m.eu.brackets[0][1] = Math.round((Number(m.eu.brackets[0][1]) + 0.1) * 100) / 100
  }
  return snapshot
}

async function main() {
  const snapshot = await fetchSnapshot()
  if (snapshot.warnings.length) {
    for (const w of snapshot.warnings) console.error('WARN', w)
  }
  const canonical = canonicalSnapshot(snapshot)
  const canonicalStr = JSON.stringify(canonical)
  const stateHash = sha256(canonicalStr)
  const parsedModels = Object.keys(snapshot.models).length

  if (REPORT) {
    const oldSnap = readJsonIfExists(BASELINE_PATH)?.snapshot || null
    if (!oldSnap) { console.log('no local baseline at pricing/data/supplier-costs.json yet') }
    else {
      const changes = diffSnapshots(oldSnap, canonical, config)
      console.log(changes.length ? changes.join('\n') : 'no changes vs local baseline')
    }
    console.log(`fetched_at=${nowIso()} models=${parsedModels} warnings=${snapshot.warnings.length} state_hash=${stateHash.slice(0, 12)}`)
    return
  }

  const status = readJsonIfExists(STATUS_PATH) || { revision: 0 }
  fs.mkdirSync(OUT_DIR, { recursive: true })

  if (CI) {
    const prevHashPath = path.join(OUT_DIR, 'state.hash')
    const prevHash = fs.existsSync(prevHashPath) ? fs.readFileSync(prevHashPath, 'utf8').trim() : ''
    if (prevHash === stateHash && !FORCE_CHANGE) {
      console.log(`no supplier changes detected (${todayStr()}, models=${parsedModels})`)
      return
    }
    const revision = (status.revision || 0) + 1
    const updatedAt = todayStr()
    // public-key encryption only: CI has no private key and never sees plaintext costs
    const pub = fs.readFileSync(PUBLIC_KEY_PATH, 'utf8')
    const { buffer } = buildHandbook({ snapshot: canonical, config, flavors, updatedAt, changelog: null, revision })
    fs.writeFileSync(path.join(OUT_DIR, 'handbook.enc'), seal(buffer, pub))
    fs.writeFileSync(path.join(OUT_DIR, 'state.enc'), seal(Buffer.from(canonicalStr), pub))
    fs.writeFileSync(path.join(OUT_DIR, 'handbook.sha256'), sha256(buffer) + '\n')
    fs.writeFileSync(path.join(OUT_DIR, 'state.hash'), stateHash + '\n')
    syncPublicCopy(OUT_DIR)
    const newStatus = {
      schema: 1,
      doc_id: config.supplierDoc.docId,
      revision,
      last_scan_at: nowIso(),
      last_change_at: updatedAt,
      models: parsedModels,
      warnings: snapshot.warnings,
      state_hash: stateHash,
      handbook_sha256: sha256(buffer),
      note: 'Encrypted handbook+vault updated automatically (price/warehouse change detected). Open locally with pricing/open-handbook.cmd or online at https://vapesooo.com/pricing-vault',
    }
    fs.writeFileSync(path.join(PRICING_DIR, 'status.json'), JSON.stringify(newStatus, null, 2) + '\n')
    console.log(`CHANGED: handbook updated rev=${revision} updatedAt=${updatedAt} models=${parsedModels} (encrypted for public key, no plaintext written)`)
    return
  }

  // local mode
  const oldBaseline = readJsonIfExists(BASELINE_PATH)
  const oldSnap = oldBaseline?.snapshot || null
  const changes = oldSnap ? diffSnapshots(oldSnap, canonical, config) : []
  const changed = !oldSnap || changes.length > 0 || FORCE_CHANGE
  let revision = status.revision || 0
  if (oldBaseline?.revision) revision = Math.max(revision, oldBaseline.revision)
  if (changed) revision += 1
  const updatedAt = changed ? todayStr() : status.last_change_at || todayStr()
  const changelog = changed
    ? [
        ...(changes.length ? changes : [oldSnap ? '手动重新生成（供应商成本未变，规则/配置更新）' : '初版：依据供应商在线产品表生成']),
        ...(NOTE ? [NOTE] : []),
      ]
    : null
  const { buffer } = buildHandbook({ snapshot: canonical, config, flavors, updatedAt, changelog, revision })
  const handbookSha = sha256(buffer)
  fs.writeFileSync(path.join(OUT_DIR, 'handbook.enc'), seal(buffer, fs.readFileSync(PUBLIC_KEY_PATH, 'utf8')))
  fs.writeFileSync(path.join(OUT_DIR, 'state.enc'), seal(Buffer.from(canonicalStr), fs.readFileSync(PUBLIC_KEY_PATH, 'utf8')))
  fs.writeFileSync(path.join(OUT_DIR, 'handbook.sha256'), handbookSha + '\n')
  fs.writeFileSync(path.join(OUT_DIR, 'state.hash'), stateHash + '\n')
  syncPublicCopy(OUT_DIR)
  // local plaintext baseline + latest plaintext docx for convenience (both gitignored)
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(BASELINE_PATH, JSON.stringify({ baseline_date: todayStr(), revision, snapshot: canonical, changes: changelog }, null, 1) + '\n')
  const newStatus = {
    schema: 1,
    doc_id: config.supplierDoc.docId,
    revision,
    last_scan_at: nowIso(),
    last_change_at: updatedAt,
    models: parsedModels,
    warnings: snapshot.warnings,
    state_hash: stateHash,
    handbook_sha256: handbookSha,
    note: 'Encrypted handbook+vault. Open locally with pricing/open-handbook.cmd or online at https://vapesooo.com/pricing-vault',
  }
  fs.writeFileSync(STATUS_PATH, JSON.stringify(newStatus, null, 2) + '\n')
  console.log(`local scan done: changed=${changed} revision=${revision} updatedAt=${updatedAt} models=${parsedModels} docx=${(buffer.length / 1024).toFixed(1)}KB`)
  if (changes.length) console.log('changes:\n' + changes.map((c) => '  - ' + c).join('\n'))
  else if (oldSnap) console.log('no changes vs baseline')
}

main().catch((e) => {
  console.error('weekly-update error:', e.stack || e.message)
  process.exit(1)
})
