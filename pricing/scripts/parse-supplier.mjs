// Parses supplier sheet tabs into a normalized cost snapshot.
// Snapshot shape: { schema, doc_id, models: { slug: { brand, title, dom, eu, notes } }, brandNotes, warnings }
// dom/eu = { cur: 'EUR'|'USD'|'RMB', brackets: [[minQty, cost], ...] } | null

const clean = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
const num = (v) => {
  const s = clean(v)
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}
const round4 = (x) => Math.round(x * 10000) / 10000

function parseQtyMin(text) {
  const s = clean(text)
  let m = s.match(/^(\d+)\s*[-~～]\s*\d+/)
  if (m) return Number(m[1])
  m = s.match(/^(\d+)\s*\+/)
  if (m) return Number(m[1])
  return null
}

function normBrackets(list) {
  const map = new Map()
  for (const [min, cost] of list) {
    if (!Number.isFinite(min) || !Number.isFinite(cost) || cost <= 0) continue
    if (!map.has(min) || cost < map.get(min)) map.set(min, round4(cost))
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0])
}

function evalRulesAt(rules, qty) {
  // lt rules apply when qty < lt (e.g. "＜50 28"); ge rules apply when qty >= ge, pick largest ge <= qty.
  for (const r of rules) {
    if (r.type === 'lt' && qty < r.n) return r.cost
  }
  let best = null
  for (const r of rules) {
    if (r.type === 'ge' && qty >= r.n) {
      if (!best || r.n > best.n) best = r
    }
  }
  return best ? best.cost : null
}

function parseThresholdRules(text) {
  const idx = text.search(/贸易商拿货价/)
  const t = idx >= 0 ? text.slice(idx) : text
  const rules = []
  const re = /([＜<≤>≥]*)\s*(\d+)(?:\s*[-~～]\s*\d+)?\s*[：:]?\s*(\d+(?:\.\d+)?)/g
  let m
  while ((m = re.exec(t))) {
    const prefix = m[1] || ''
    const n = Number(m[2])
    const cost = Number(m[3])
    rules.push({ type: /[＜<]/.test(prefix) ? 'lt' : 'ge', n, cost })
  }
  return rules
}

function bracketsFromRules(rules, tiers) {
  const moq = tiers.length ? Math.min(...tiers) : 50
  const base = evalRulesAt(rules, moq)
  if (base === null) return []
  const out = [[moq, base]]
  const geThresholds = [...new Set(rules.filter((r) => r.type === 'ge' && r.n > moq).map((r) => r.n))].sort((a, b) => a - b)
  for (const n of geThresholds) {
    const cost = evalRulesAt(rules, n)
    if (cost === null) continue
    if (out[out.length - 1][1] === cost) continue
    out.push([n, cost])
  }
  return normBrackets(out)
}

// ---- brand parsers ----
const FUMOT_MAP = [
  [/Digital Box 12000/i, 'fumot-digital-box-12000'],
  [/Digital Box 22000/i, 'fumot-digital-box-22000'],
  [/Tornado 15000/i, 'fumot-tornado-15000'],
  [/Tornado 20000/i, 'fumot-tornado-20000'],
  [/Leopard 40K/i, 'fumot-leopard-40k'],
  [/ECO 2in1 50K/i, 'fumot-eco-2in1-50k'],
  [/ECO 4in1 80K/i, 'fumot-eco-4in1-80k'],
  [/Throne 70k/i, 'fumot-throne-70k-shisha'],
]

function parseFumot(rows, out, warnings) {
  for (const row of rows) {
    const c0 = clean(row[0])
    const hit = FUMOT_MAP.find(([re]) => re.test(c0))
    if (!hit) continue
    const slug = hit[1]
    const domText = clean(row[3])
    const euText = clean(row[4])
    // domestic: EXW brackets or single price
    let dom = null
    if (domText && !/暂无|无$/.test(domText)) {
      const br = []
      const reRange = /(\d+)\s*-\s*(\d+)\s+([\d.]+)\s*EUR/g
      const rePlus = /(\d+)\+\s*([\d.]+)\s*EUR/g
      let m
      while ((m = reRange.exec(domText))) br.push([Number(m[1]), Number(m[3])])
      while ((m = rePlus.exec(domText))) br.push([Number(m[1]), Number(m[2])])
      if (!br.length) {
        const single = domText.match(/([\d.]+)\s*(?:EUR|欧)/)
        if (single) br.push([1, Number(single[1])])
      }
      if (br.length) dom = { cur: 'EUR', brackets: normBrackets(br) }
    }
    // european warehouse
    let eu = null
    const notes = []
    if (/暂无海外仓|暂无库存/.test(euText)) {
      notes.push('海外仓暂无库存/暂不发货')
    } else if (euText) {
      const br = []
      const reRange = /(\d+)\s*-\s*(\d+)\s*pcs\s*([\d.]+)/gi
      const rePlus = /(\d+)\s*\+\s*([\d.]+)\s*(?:€|EUR)?/gi
      let m
      while ((m = reRange.exec(euText))) br.push([Number(m[1]), Number(m[3])])
      if (!br.length) while ((m = rePlus.exec(euText))) br.push([Number(m[1]), Number(m[2])])
      if (br.length) eu = { cur: 'EUR', brackets: normBrackets(br) }
    }
    if (!dom && !eu) warnings.push(`Fumot ${slug}: no price parsed (dom="${domText.slice(0, 40)}" eu="${euText.slice(0, 40)}")`)
    out[slug] = { dom, eu, notes: notes.length ? notes : undefined }
  }
}

const JNR_MAP = [
  [/Falcon-X/i, 'jnr-falcon-x'],
  [/Falcon 16000/i, 'jnr-falcon'],
  [/Rage Gorilla/i, 'jnr-ragegorilla'],
  [/shisha max/i, 'jnr-shisha-max-22k'],
  [/lira kiss/i, 'jnr-lila-kiss'],
  [/SHISHA HOOKAH 70K/i, 'jnr-shisha-hookah-70k'],
  [/Crown ShiSha/i, 'jnr-crown-shisha'],
  [/Alien 10000/i, 'jnr-alien'],
  [/Tank pro/i, 'jnr-tank-pro'],
  [/Mega Box/i, 'jnr-mega-box'],
  [/SHISHA ULTRA/i, 'jnr-shisha-ultra'],
  [/120k/i, 'jnr-hexafuse-6in1-120k'],
  [/WindWhip/i, 'jnr-windwhip-44000-puffs'],
  [/FOX 10K/i, 'jnr-fox-10k'],
]

function parseJnr(rows, out, warnings, config) {
  const moqBySlug = Object.fromEntries(config.models.map((m) => [m.slug, m.moqDom || 50]))
  for (const row of rows) {
    const c0 = clean(row[0])
    if (!c0 || /^型号$/.test(c0)) continue
    const hit = JNR_MAP.find(([re]) => re.test(c0))
    if (!hit) continue
    const slug = hit[1]
    const priceText = clean(row[4])
    if (/停产|独代|私聊|询价/.test(priceText)) {
      warnings.push(`JNR ${slug}: price not available (${priceText.slice(0, 30)})`)
      out[slug] = { dom: null, eu: null, notes: ['供应商表内未报价'] }
      continue
    }
    const m = priceText.match(/单价\s*([\d.]+)\s*usd/i)
    if (!m) {
      warnings.push(`JNR ${slug}: price parse failed ("${priceText.slice(0, 40)}")`)
      continue
    }
    const moq = moqBySlug[slug] || 50
    out[slug] = { dom: { cur: 'USD', brackets: [[moq, Number(m[1])]] }, eu: null }
  }
}

const UWIN_DOM_MAP = [
  [/SHISHA HOOKAH Crystal/i, 'uwin-shisha-hookah-crystal-20000'],
  [/Twins\s+Crystal/i, 'uwin-twins-crystal-40k'],
  [/Tornado Beat/i, 'uwin-tornado-beat-35k'],
  [/Tornado Triple/i, 'uwin-tornado-triple-60k'],
  [/Tornado\s+15000/i, 'uwin-tornado-15000'],
  [/Digital Box\s+12000/i, 'uwin-digital-box-12000'],
  [/Digital box 200K/i, 'uwin-digital-box-200k'],
  [/Shisha 100K/i, 'uwin-shisha-100k'],
  [/Shisha 300K/i, 'uwin-shisha-300k'],
  [/crystal\s+10000/i, 'uwin-crystal-10000'],
  [/Mesh 08/i, 'uwin-mesh-08-25000'],
]

function parseUwinDomestic(rows, out, warnings) {
  let slug = null
  let block = []
  const flush = () => {
    if (!slug || !block.length) return
    const tiers = []
    const numericRows = []
    let rules = null
    for (const r of block) {
      const q = parseQtyMin(r[4])
      const s = num(r[5])
      const c6 = clean(r[6])
      if (q !== null && s !== null) tiers.push(q)
      if (/贸易商拿货价/.test(c6)) rules = parseThresholdRules(c6)
      else if (q !== null && num(c6) !== null) numericRows.push([q, num(c6)])
    }
    let brackets = []
    if (rules && tiers.length) brackets = bracketsFromRules(rules, tiers)
    else if (numericRows.length) brackets = normBrackets(numericRows)
    if (!brackets.length) warnings.push(`Uwin dom ${slug}: no cost brackets parsed`)
    else out[slug] = { dom: { cur: 'RMB', brackets }, eu: null }
  }
  for (const row of rows) {
    const c0 = clean(row[0])
    if (c0 && /^Uwin/i.test(c0)) {
      const hit = UWIN_DOM_MAP.find(([re]) => re.test(c0))
      flush()
      slug = hit ? hit[1] : null
      block = hit ? [row] : []
      continue
    }
    if (slug) {
      const q = parseQtyMin(row[4])
      if (q !== null) block.push(row)
    }
  }
  flush()
}

const UWIN_EU_MAP = [
  [/Twins Crystal/i, 'uwin-twins-crystal-40k'],
  [/Tornado Beat/i, 'uwin-tornado-beat-35k'],
  [/Digital Box 12000/i, 'uwin-digital-box-12000'],
  [/Tornado 15000/i, 'uwin-tornado-15000'],
  [/Shisha 300K/i, 'uwin-shisha-300k'],
  [/Shisha 100K/i, 'uwin-shisha-100k'],
  [/crystal\s+10000/i, 'uwin-crystal-10000'],
]

function parseUwinOverseas(rows, out, warnings) {
  let slug = null
  const blocks = new Map()
  for (const row of rows) {
    const c0 = clean(row[0])
    if (c0 && /^Uwin/i.test(c0)) {
      const hit = UWIN_EU_MAP.find(([re]) => re.test(c0))
      slug = hit ? hit[1] : null
      continue
    }
    if (!slug) continue
    const q = parseQtyMin(row[5])
    const cost = num(row[6])
    if (q === null || cost === null) continue
    if (!blocks.has(slug)) blocks.set(slug, [])
    blocks.get(slug).push([q, cost])
  }
  for (const [slug, list] of blocks) {
    if (!out[slug]) out[slug] = { dom: null, eu: null }
    out[slug].eu = { cur: 'EUR', brackets: normBrackets(list) }
  }
  if (!blocks.size) warnings.push('Uwin overseas: no blocks parsed')
}

const VAPME_MAP = [
  [/SHISHA 50K/i, 'vapme-shisha-50k'],
  [/6in1 180K/i, 'vapme-6in1-180k'],
  [/CRYSTAL 80000/i, 'vapme-crystal-80000'],
  [/CRYSTAL 15000/i, 'vapme-crystal-15000'],
  [/CRYSTAL 48000/i, 'vapme-crystal-48000'],
  [/CRYSTAL 30000/i, 'vapme-crystal-30000'],
  [/DIGITAL 30000/i, 'vapme-digital-30000'],
  [/CRYSTAL 20000/i, 'vapme-crystal-20000'],
  [/CRYSTAL 7000/i, 'vapme-crystal-7000'],
  [/SHISHA 30000/i, 'vapme-shisha-30000'],
  [/DIGITAL 50000/i, 'vapme-digital-50000'],
]

function parseVapme(rows, out, warnings) {
  let slug = null
  for (const row of rows) {
    const c0 = clean(row[0])
    if (/^VAPME/i.test(c0)) {
      const hit = VAPME_MAP.find(([re]) => re.test(c0))
      if (hit) slug = hit[1]
      // header row can itself carry qty + cost in the same row — do not skip it
    }
    if (!slug) continue
    const c7 = clean(row[7])
    const q = parseQtyMin(row[5])
    const m = c7.match(/贸易商拿货价\s*[：:]\s*([\d.]+)/)
    if (m && q !== null) {
      out[slug] = { dom: { cur: 'RMB', brackets: [[q, Number(m[1])]] }, eu: null }
    }
  }
  for (const [, slug] of VAPME_MAP) {
    if (!out[slug]?.dom) warnings.push(`VAPME ${slug}: no cost parsed`)
  }
}

const FIHP_MAP = [
  [/FIHP 30k/i, 'fihp-30k'],
  [/8in1 200k/i, 'fihp-8in1-200k'],
  [/90000 3in1/i, 'fihp-90000-3in1'],
  [/600k 6in1/i, 'fihp-600k-6in1'],
  [/60000 3in1/i, 'fihp-60000-3in1'],
  [/40000 Double/i, 'fihp-40000-double-flavors'],
]

function parseFihp(rows, out, warnings) {
  let slug = null
  let domList = []
  let euList = []
  let euUnavailable = false
  const flush = () => {
    if (!slug) return
    out[slug] = {
      dom: domList.length ? { cur: 'USD', brackets: normBrackets(domList) } : null,
      eu: !euUnavailable && euList.length ? { cur: 'EUR', brackets: normBrackets(euList) } : null,
      notes: euUnavailable ? ['海外仓等待上线（仅中国仓）'] : undefined,
    }
    domList = []
    euList = []
    euUnavailable = false
  }
  for (const row of rows) {
    const c0 = clean(row[0])
    if (/^FIHP/i.test(c0) && !/^FIHP 国内/.test(c0) && c0 !== 'FIHP') {
      // header row may itself carry the first qty tier + prices (10-49), so flush before switching and keep processing this row
      if (FIHP_MAP.some(([re]) => re.test(c0))) {
        flush()
        slug = FIHP_MAP.find(([re]) => re.test(c0))[1]
      }
    }
    if (!slug) continue
    const q = parseQtyMin(row[5])
    if (q === null) continue
    const d = num(row[6])
    const e = num(row[7])
    const eText = clean(row[7])
    if (d !== null) domList.push([q, d])
    if (e !== null) euList.push([q, e])
    if (/等待上线|敬请期待/.test(eText)) euUnavailable = true
  }
  flush()
}

const VOZOL_MAP = [
  [/Gear Ice/i, 'vozol-gear-ice-sweet-50k'],
  [/Star Click/i, 'vozol-star-click-50k'],
  [/Gear Hookah/i, 'vozol-gear-hookah-40k'],
  [/Star 20k/i, 'vozol-star-20000'],
  [/Star 40k/i, 'vozol-star-40000'],
  [/Rave 40k/i, 'vozol-rave-40000'],
  [/Vista 40k/i, 'vozol-vista-40000'],
  [/Neon 60k/i, 'vozol-neon-60000'],
]

function parseVozol(rows, out, warnings) {
  for (const row of rows) {
    const c0 = clean(row[0])
    if (!/^Vozol/i.test(c0)) continue
    const hit = VOZOL_MAP.find(([re]) => re.test(c0))
    if (!hit) continue
    const slug = hit[1]
    const euText = clean(row[5])
    if (/停售|国内发货|起订/.test(euText) || !/\d/.test(euText)) {
      out[slug] = { dom: null, eu: null, notes: ['欧洲仓停售，仅国内发货（5000 只起订，价格需询价）'] }
      continue
    }
    const br = []
    const reRange = /(\d+)\s*-\s*(\d+)\s*pcs\s*([\d.]+)/gi
    let m
    while ((m = reRange.exec(euText))) br.push([Number(m[1]), Number(m[3])])
    const br2 = normBrackets(br)
    if (!br2.length) warnings.push(`Vozol ${slug}: EU price parse failed ("${euText.slice(0, 50)}")`)
    out[slug] = { dom: null, eu: br2.length ? { cur: 'EUR', brackets: br2 } : null }
  }
}

const RAZZ_MAP = [
  [/Razz bar 100K/i, 'razz-bar-100k'],
  [/40000puffs/i, 'razz-bar-40000-puffs'],
  [/带屏40K/i, 'razz-bar-40k-with-screen'],
  [/60k PUFFS Crystal/i, 'razz-bar-60k-crystal'],
  [/30K\+/i, 'razz-bar-30k-plus'],
  [/65K\+/i, 'razz-bar-65k-plus'],
  [/160K/i, 'razz-bar-160k-3in1'],
]

export function parseRazzPrice(text) {
  let t = clean(text)
  if (!t) return null
  const items = []
  // Currency symbols in the sheet are sometimes mis-decoded (e.g. "€" → "?"), so allow up to 4 non-digit chars after the colon.
  // ranges: "50~99 pcs: €7.7" / "100~399pcs:€7.2" / "50-99 pcs: €8.9"
  t = t.replace(/(\d+)\s*[~\-]\s*(\d+)\s*pcs?\s*[：:]\s*[^\d]{0,4}?([\d.]+)/gi, (_, a, b, c) => {
    items.push([Number(a), Number(c)])
    return ' '
  })
  // over: "over 400pcs:€6.7" / "over 400pcs:单询"
  t = t.replace(/over\s*(\d+)\s*pcs?\s*[：:]\s*[^\d]{0,4}?([\d.]+)/gi, (_, a, c) => {
    items.push([Number(a), Number(c)])
    return ' '
  })
  // singles: "50pcs:€8.5 100pcs:€8 200pcs:€7.8 400pcs:€7.5"
  t.replace(/(\d+)\s*pcs?\s*[：:]\s*[^\d]{0,4}?([\d.]+)/gi, (_, a, c) => {
    items.push([Number(a), Number(c)])
    return ' '
  })
  if (!items.length) return null
  return { cur: 'EUR', brackets: normBrackets(items) }
}

function parseRazz(rows, out, warnings, brandNotes) {
  for (const row of rows) {
    const c0 = clean(row[0])
    if (/^Razz/i.test(c0) && /30000puffs/i.test(c0)) continue
    const hit = RAZZ_MAP.find(([re]) => re.test(c0))
    if (!hit || /停产/.test(c0.slice(0, 12))) continue
    const slug = hit[1]
    const eu = parseRazzPrice(row[4])
    const domText = clean(row[5])
    const dom = /目前只有欧洲/.test(domText) ? null : parseRazzPrice(domText)
    const note = clean(row[7])
    if (note && /暂停接单/.test(note)) {
      const cleanNote = /恢复时间待定/.test(note)
        ? '供应商备注：RazzBar 暂停接单，恢复时间待定'
        : '供应商备注：RazzBar 暂停接单'
      brandNotes.RazzBar = brandNotes.RazzBar || []
      if (!brandNotes.RazzBar.includes(cleanNote)) brandNotes.RazzBar.push(cleanNote)
    }
    // Some non-model rows in this tab (e.g. the shipping table row "30k+ 与 65k") match the name regex
    // but carry no price cells — skip them and never overwrite an already parsed model.
    if (!eu && !dom) {
      if (out[slug]) continue
      warnings.push(`RazzBar ${slug}: no price parsed`)
    }
    out[slug] = { dom, eu }
  }
}

function parseAlDomesticPrice(text) {
  const t = clean(text)
  const baseM = t.match(/(\d+)\s*支起\s*单价\s*([\d.]+)\s*USD/i)
  if (!baseM) return null
  const baseMin = Number(baseM[1])
  const baseCost = Number(baseM[2])
  const items = [[baseMin, baseCost]]
  const re = /(\d+)\s*支到\s*(\d+)\s*支\s*单价\+([\d.]+)\s*USD/gi
  let m
  while ((m = re.exec(t))) {
    const start = Math.max(Number(m[1]), 10)
    items.push([start, round4(baseCost + Number(m[3]))])
  }
  return { cur: 'USD', brackets: normBrackets(items) }
}

function parseAlEuPrice(text) {
  let t = clean(text)
  const items = []
  let cur = null
  const grab = (re, fn) => {
    t = t.replace(re, (...args) => {
      const r = fn(...args)
      if (r) {
        items.push([r.min, r.cost])
        if (r.cur) cur = r.cur
      }
      return ' '
    })
  }
  // "10~20只：单价13.5EUR" / "21~49只：单价12.5EUR" / "10~20只：单价12EUR"
  grab(/(\d+)\s*[~～]\s*(\d+)\s*只\s*[：:]\s*单价\s*([\d.]+)\s*(EUR|USD)/gi, (_, a, b, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  // "50支到99支 单价 11 EUR" / "100支到199支 单价 10.7EUR"
  grab(/(\d+)\s*支到\s*(\d+)\s*支?\s*[：:]?\s*单价\s*([\d.]+)\s*(EUR|USD)/gi, (_, a, b, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  // "50支起 单价 10 EUR" / "100支起 单价 10.7EUR"
  grab(/(\d+)\s*支起\s*[：:]?\s*单价\s*([\d.]+)\s*(EUR|USD)/gi, (_, a, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  // cloudX style: "10支 16.5USD" "20支 15.2USD"
  grab(/(\d+)\s*支\s*([\d.]+)\s*(USD|EUR)/gi, (_, a, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  // "30-40 14.3USD" "50-90 13.8USD"
  grab(/(\d+)\s*-\s*(\d+)\s*([\d.]+)\s*(USD|EUR)/gi, (_, a, b, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  // "100+ 13.2USD"
  grab(/(\d+)\s*\+\s*([\d.]+)\s*(USD|EUR)/gi, (_, a, c, u) => ({ min: Number(a), cost: Number(c), cur: u.toUpperCase() }))
  if (!items.length) return null
  return { cur: cur || 'EUR', brackets: normBrackets(items) }
}

const AL_EU_MAP = [
  [/Mega Max/i, 'al-fakher-mega-max-40k'],
  [/cloudX/i, 'al-fakher-cloudx-60k'],
  [/Rock me/i, 'rock-me-50k'],
]

function parseAl(rows, out, warnings) {
  for (const row of rows) {
    const c0 = clean(row[0])
    const c7 = clean(row[7])
    if (/liq\s*30ml/i.test(c0)) {
      const dom = parseAlDomesticPrice(row[4])
      if (!dom) warnings.push('AL liq 30ml: domestic parse failed')
      out['al-fakher-e-liquid-30ml'] = { dom, eu: null }
    } else if (/liq\s*10ml/i.test(c0)) {
      const dom = parseAlDomesticPrice(row[4])
      if (!dom) warnings.push('AL liq 10ml: domestic parse failed')
      out['al-fakher-e-liquid-10ml'] = { dom, eu: null }
    }
    if (c7) {
      const hit = AL_EU_MAP.find(([re]) => re.test(c7))
      if (hit) {
        const eu = parseAlEuPrice(row[11])
        if (!eu) warnings.push(`AL/Rock ${hit[1]}: EU parse failed ("${clean(row[11]).slice(0, 50)}")`)
        const existing = out[hit[1]] || { dom: null, eu: null }
        existing.eu = eu
        out[hit[1]] = existing
      }
    }
  }
  for (const slug of ['al-fakher-mega-max-40k', 'al-fakher-cloudx-60k', 'rock-me-50k', 'al-fakher-e-liquid-30ml', 'al-fakher-e-liquid-10ml']) {
    if (!out[slug] || (!out[slug].dom && !out[slug].eu)) warnings.push(`${slug}: missing parsed prices`)
  }
}

export function parseSupplier(tabs, config) {
  const byTab = {
    '000002': (r) => parseFumot(r, out, warnings),
    '000003': (r) => parseJnr(r, out, warnings, config),
    '000004': (r) => parseUwinDomestic(r, out, warnings),
    '000005': (r) => parseUwinOverseas(r, out, warnings),
    '000006': (r) => parseVapme(r, out, warnings),
    '000007': (r) => parseFihp(r, out, warnings),
    '000008': (r) => parseAl(r, out, warnings),
    '000009': (r) => parseVozol(r, out, warnings),
    '00000a': (r) => parseRazz(r, out, warnings, brandNotes),
  }
  const out = {}
  const warnings = []
  const brandNotes = {}
  for (const [tab, fn] of Object.entries(byTab)) {
    if (!tabs[tab]) {
      warnings.push(`tab ${tab} missing from fetch`)
      continue
    }
    fn(tabs[tab])
  }
  // attach brand/title + normalize
  const models = {}
  for (const m of config.models) {
    const p = out[m.slug]
    if (!p) {
      warnings.push(`model ${m.slug} not found in supplier sheet`)
      continue
    }
    const entry = { brand: m.brand, title: m.title, dom: p.dom || null, eu: p.eu || null }
    const notes = [...(p.notes || [])]
    if (notes.length) entry.notes = [...new Set(notes)]
    if (!entry.dom && !entry.eu) warnings.push(`model ${m.slug}: no prices parsed`)
    models[m.slug] = entry
  }
  for (const [slug, meta] of Object.entries(config.quoteOnlyModels || {})) {
    models[slug] = {
      brand: meta.brand,
      title: meta.title,
      dom: null,
      eu: null,
      quoteOnly: true,
      moqDom: meta.moqDom,
      notes: ['仅中国仓，供应商表内未报价，需询价'],
    }
  }
  return { schema: 1, doc_id: config.supplierDoc.docId, models, brandNotes, warnings }
}
