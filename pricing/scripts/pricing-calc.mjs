// Pricing calculations: supplier cost snapshot + config → quote tiers with profit breakdown.

export const round2 = (x) => Math.round(x * 100) / 100
export const round4 = (x) => Math.round(x * 10000) / 10000
export const fmt = (x) => (Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : String(round2(x)))
export const eur = (x) => '€' + fmt(x)
export const pct = (x) => (x * 100).toFixed(0) + '%'

export function toEur(amount, cur, fx) {
  const rate = fx[cur]
  if (rate == null) throw new Error('unknown currency ' + cur)
  return round4(amount * rate)
}

export function roundPrice(x, cost, rounding = {}) {
  // legacy multiplier rounding kept for compatibility; cost+profit ladder uses roundUpTo directly
  const under10Step = rounding.under10Step || 0.1
  const over10Step = rounding.over10Step || 0.5
  const minProfit = rounding.minProfit ?? 0.5
  let v
  if (x < 10) v = Math.ceil(x / under10Step - 1e-9) * under10Step
  else v = Math.ceil(x / over10Step - 1e-9) * over10Step
  if (v - cost < minProfit - 1e-9) v = Math.ceil((cost + minProfit) / under10Step - 1e-9) * under10Step
  return round2(v)
}

// Cost+profit ladder (config.pricingRule):
//   quote = supplier cost (converted to EUR) + channel freight estimate + tier profit for the order quantity
//   tier profit: ≥20 → +1.20, ≥50 → +1.00, ≥100 → +0.80, ≥300 → +0.60, ≥500 → +0.50 (prices rounded UP to €0.1)
function costAtQty(brackets, qty) {
  let cost = null
  let bestMin = -1
  for (const [min, c] of brackets) {
    if (qty >= min && min > bestMin) {
      bestMin = min
      cost = c
    }
  }
  return cost
}

function calcChannel(model, ch, snapshot, config) {
  const snap = snapshot.models[model.slug]
  const spec = snap?.[ch]
  if (!spec || !spec.brackets?.length) return null
  const rule = config.pricingRule
  const fx = config.fx
  const step = rule.roundUpTo || 0.1
  const freightPerUnit = config.freight?.[model.brand]?.[ch] || 0
  const minQtyFreeEu = ch === 'eu' ? config.freeShippingEuMin?.[model.brand] || 0 : 0
  // brackets usable for quoting (e.g. Fumot/Vozol EU: <50 pcs needs a freight surcharge, so only ≥50 brackets are quoted)
  const brackets = spec.brackets.filter(([min]) => !(minQtyFreeEu && min < minQtyFreeEu))
  if (!brackets.length) return null
  const effMoq = Math.min(...brackets.map(([min]) => min))
  const tiers = []
  for (const [minQty, addProfit] of rule.tiers) {
    if (minQty < effMoq) continue
    const rawCost = costAtQty(brackets, minQty)
    if (rawCost === null) continue
    const supplierEur = toEur(rawCost, spec.cur, fx)
    const cost = round4(supplierEur + freightPerUnit)
    const quote = round2(Math.ceil((cost + addProfit) / step - 1e-9) * step)
    // skip a tier whose rounded quote equals the previous tier (looks odd in the script)
    if (tiers.length && Math.abs(tiers[tiers.length - 1].quote - quote) < 1e-9) continue
    const profit = round2(quote - cost)
    tiers.push({
      min: minQty,
      rawCost,
      cur: spec.cur,
      supplierEur,
      freight: freightPerUnit,
      cost,
      quote,
      profit,
      margin: profit / quote,
      tierProfit: addProfit,
    })
  }
  return tiers.length ? tiers : null
}

export function computeState(snapshot, config) {
  const models = []
  const list = [...config.models]
  for (const [slug, meta] of Object.entries(config.quoteOnlyModels || {})) {
    list.push({ slug, brand: meta.brand, title: meta.title, moqDom: meta.moqDom })
  }
  for (const m of list) {
    const snap = snapshot.models[m.slug]
    const dom = calcChannel(m, 'dom', snapshot, config)
    const eu = calcChannel(m, 'eu', snapshot, config)
    let mode = 'none'
    if (dom && eu) mode = 'both'
    else if (dom) mode = 'china'
    else if (eu) mode = 'eu'
    const notes = [...(snap?.notes || [])]
    models.push({
      slug: m.slug,
      brand: m.brand,
      title: m.title,
      quoteOnly: !!snap?.quoteOnly,
      moqDom: m.moqDom || (dom ? dom[0].min : snap?.moqDom),
      dom,
      eu,
      mode,
      notes: [...new Set(notes)],
    })
  }
  return { models, brandNotes: snapshot.brandNotes || {}, warnings: snapshot.warnings || [] }
}

export function summarizeProfit(models) {
  const groups = {}
  for (const m of models) {
    for (const ch of ['dom', 'eu']) {
      if (!m[ch]) continue
      const key = m.brand + '|' + ch
      if (!groups[key]) groups[key] = { brand: m.brand, ch, rows: [], modelSet: new Set() }
      groups[key].rows.push(...m[ch])
      groups[key].modelSet.add(m.slug)
    }
  }
  return Object.values(groups).map((g) => {
    const quotes = g.rows.map((r) => r.quote)
    const profits = g.rows.map((r) => r.profit)
    const margins = g.rows.map((r) => r.margin)
    return {
      brand: g.brand,
      ch: g.ch,
      models: g.modelSet.size,
      minQuote: Math.min(...quotes),
      maxQuote: Math.max(...quotes),
      minProfit: Math.min(...profits),
      maxProfit: Math.max(...profits),
      minMargin: Math.min(...margins),
      maxMargin: Math.max(...margins),
      avgMargin: margins.reduce((a, b) => a + b, 0) / margins.length,
    }
  })
}
