// Builds the confidential Vapesooo sales-script + profit handbook as a .docx Buffer.
// No third-party dependencies: minimal WordprocessingML + ZIP writer.
import zlib from 'node:zlib'
import { computeState, summarizeProfit, fmt, eur, pct } from './pricing-calc.mjs'

// ---------- xml helpers ----------
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function runXml(text, st = {}) {
  const parts = String(text).split('\n')
  return parts
    .map(
      (t, i) =>
        (i ? '<w:r><w:br/></w:r>' : '') +
        `<w:r><w:rPr>${st.b ? '<w:b/>' : ''}${st.i ? '<w:i/>' : ''}${st.color ? `<w:color w:val="${st.color}"/>` : ''}${st.font ? `<w:rFonts w:ascii="${st.font}" w:hAnsi="${st.font}" w:eastAsia="${st.font}"/>` : ''}${st.sz ? `<w:sz w:val="${st.sz}"/><w:szCs w:val="${st.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
    )
    .join('')
}
function para(text, o = {}) {
  const pPr = []
  if (o.style) pPr.push(`<w:pStyle w:val="${o.style}"/>`)
  if (o.keepNext) pPr.push('<w:keepNext/>')
  if (o.pageBreakBefore) pPr.push('<w:pageBreakBefore/>')
  if (o.align) pPr.push(`<w:jc w:val="${o.align}"/>`)
  if (o.before != null || o.after != null) pPr.push(`<w:spacing w:before="${o.before || 0}" w:after="${o.after != null ? o.after : 80}" w:line="259" w:lineRule="auto"/>`)
  if (o.indent) pPr.push(`<w:ind w:left="${o.indent}"/>`)
  if (o.shd) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>`)
  if (o.leftBorder) pPr.push(`<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${o.leftBorder}"/></w:pBdr>`)
  const r = runXml(text, o.st || {})
  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''}${r}</w:p>`
}
function cellXml(text, w, o = {}) {
  const fill = o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''
  return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fill}<w:vAlign w:val="center"/></w:tcPr>${para(text, { after: 20, before: 20, st: { sz: o.sz || 16, b: o.b, color: o.color, font: o.font } })}</w:tc>`
}
function tableXml(rows, widths, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0)
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')
  const borders =
    '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/></w:tblBorders>'
  const trs = rows
    .map((r, ri) => {
      const isHead = ri === 0 && o.header !== false
      const cells = r
        .map((c, ci) => cellXml(c, widths[ci], { fill: isHead ? o.headFill || 'D9E2F3' : ri % 2 === 0 ? 'F7F9FC' : null, b: isHead, sz: o.sz || 16 }))
        .join('')
      return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells}</w:tr>`
    })
    .join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${borders}<w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>`
}

// ---------- zip writer ----------
const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function zip(files) {
  const chunks = []
  const central = []
  let offset = 0
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8')
    const data = Buffer.from(f.data, 'utf8')
    const comp = zlib.deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0x0800, 6)
    lh.writeUInt16LE(8, 8)
    lh.writeUInt16LE(0, 10)
    lh.writeUInt16LE(0x21, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(comp.length, 18)
    lh.writeUInt32LE(data.length, 22)
    lh.writeUInt16LE(name.length, 26)
    lh.writeUInt16LE(0, 28)
    chunks.push(lh, name, comp)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0x0800, 8)
    ch.writeUInt16LE(8, 10)
    ch.writeUInt16LE(0, 12)
    ch.writeUInt16LE(0x21, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(comp.length, 20)
    ch.writeUInt32LE(data.length, 24)
    ch.writeUInt16LE(name.length, 28)
    ch.writeUInt16LE(0, 30)
    ch.writeUInt16LE(0, 32)
    ch.writeUInt16LE(0, 34)
    ch.writeUInt16LE(0, 36)
    ch.writeUInt32LE(0, 38)
    ch.writeUInt32LE(offset, 42)
    central.push(ch, name)
    offset += 30 + name.length + comp.length
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cdSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, ...central, eocd])
}

// ---------- script text ----------
function tierLabel(min) {
  return min <= 1 ? 'All quantities' : `≥${min} pcs`
}
function scriptLines(m, flavors) {
  const lines = []
  const fl = flavors[m.slug] || []
  lines.push(m.title)
  const appendFlavors = () => {
    lines.push('====')
    fl.forEach((name, i) => lines.push(`${i + 1}. ${name}`))
  }
  if (m.quoteOnly || m.mode === 'none') {
    const moq = m.moqDom || 5000
    lines.push(`(ships from China warehouse only, MOQ ${moq} pcs, delivery 10~15 days)`)
    lines.push('Price: please contact us for a quote')
    appendFlavors()
    return lines.join('\n')
  }
  if (m.mode === 'both') {
    const same = m.eu.length === m.dom.length && m.eu.every((t, i) => Math.abs(t.quote - m.dom[i].quote) < 1e-9 && t.min === m.dom[i].min)
    lines.push('（free shipping！！！）')
    for (const t of m.eu) lines.push(`${tierLabel(t.min).padEnd(16)}${eur(t.quote)}`)
    if (same) {
      lines.push('(the same price can also be shipped from our China warehouse, delivery 10~15 days)')
    } else {
      lines.push('(if you can accept ship from China, the price will be cheaper, but need 10~15 days)')
      for (const t of m.dom) lines.push(`${tierLabel(t.min).padEnd(16)}${eur(t.quote)}`)
    }
  } else if (m.mode === 'eu') {
    lines.push('（free shipping！！！）')
    for (const t of m.eu) lines.push(`${tierLabel(t.min).padEnd(16)}${eur(t.quote)}`)
  } else {
    const moq = m.dom[0].min
    lines.push(
      moq <= 1
        ? '(ships from China warehouse only, no minimum order, delivery 10~15 days)'
        : `(ships from China warehouse only, MOQ ${moq} pcs, delivery 10~15 days)`
    )
    for (const t of m.dom) lines.push(`${tierLabel(t.min).padEnd(16)}${eur(t.quote)}`)
  }
  appendFlavors()
  return lines.join('\n')
}

function internalLines(m, config) {
  const out = []
  out.push('【内部核算·勿外发】只复制上方话术块（标题 → 口味清单），不要把本段发给客户')
  if (m.quoteOnly || m.mode === 'none') {
    out.push(`供应商表内未报价（仅中国仓，${m.moqDom || 5000} 只起订），需询价后补充成本与报价。`)
    return out.join('\n')
  }
  const ladderText = (config.pricingRule?.tiers || []).map(([q, p]) => `≥${q} +€${fmt(p)}`).join(' / ')
  for (const ch of ['eu', 'dom']) {
    const tiers = m[ch]
    if (!tiers) continue
    const shipNote = config.shippingNotes?.[m.brand]?.[ch] || ''
    out.push(`${ch === 'eu' ? '海外仓' : '中国仓'}（阶梯利润：${ladderText}${shipNote ? '；' + shipNote : ''}）：`)
    for (const t of tiers) {
      const priceText = `${fmt(t.rawCost)} ${t.cur}` + (t.cur !== 'EUR' ? ` ≈ ${eur(t.supplierEur)}` : '')
      const costText = t.freight
        ? `成本 ${eur(t.cost)}（拿货 ${priceText} + 运费估算 ${eur(t.freight)}）`
        : t.cur !== 'EUR'
          ? `成本 ${eur(t.cost)}（拿货 ${priceText}）`
          : `成本 ${eur(t.cost)}`
      const extra = Math.round((t.profit - t.tierProfit) * 100) / 100
      const extraText = extra > 0.001 ? ` + 取整 €${fmt(extra)}` : ''
      out.push(`  ${tierLabel(t.min)}：${costText} → 报价 ${eur(t.quote)} ｜ 每件加价利润 +${eur(t.profit)}（阶梯 €${fmt(t.tierProfit)}${extraText}；毛利率 ${pct(t.margin)}）`)
    }
  }
  if (m.notes.length) out.push('供应商备注：' + m.notes.join('；'))
  return out.join('\n')
}

// ---------- main builder ----------
export function buildHandbook({ snapshot, config, flavors, updatedAt, changelog = null, revision = 1 }) {
  const state = computeState(snapshot, config)
  const body = []
  const fx = config.fx

  body.push(para('Vapesooo 报价话术手册', { style: 'Title', align: 'center', after: 60 }))
  body.push(para(`Sales Scripts & Profit Workbook　·　v${config.version}　·　数据更新日期 ${updatedAt}　·　rev ${revision}`, { align: 'center', after: 40, st: { sz: 20, color: '2E75B6' } }))
  body.push(para('机密资料 · 仅内部使用 · 已加密存放于 git 仓库 pricing/vault/handbook.enc', { align: 'center', after: 120, st: { sz: 18, color: 'C00000', b: true } }))

  body.push(para('使用说明', { style: 'Heading2' }))
  const usage = [
    '1. 第一部分为【客户话术】：按品牌分页，每个型号给出可直接复制发送的话术（数量档报价：≥20 / ≥50 / ≥100 / ≥300 / ≥500 按供应商起订量截取、是否包邮、中国仓说明、带序号 1、2、3… 的口味清单）。价格 = 成本（含运费估算）+ 阶梯利润：≥20 加 €1.2 / ≥50 加 €1.0 / ≥100 加 €0.8 / ≥300 加 €0.6 / ≥500 加 €0.5，向上取整到 €0.1。底价不低于成本 +€0.5/件。',
    '2. 每个型号话术块下方有一段橙色【内部核算·勿外发】：逐档列出拿货成本、运费估算、报价、每件加价利润（€）和毛利率（%）。给客户发消息时只复制标题到口味清单，不要复制内部核算段。',
    '3. 查看方式：双击仓库里的 pricing\\open-handbook.cmd（或运行 node pricing/scripts/vault.mjs open），脚本用本机私钥解密并打开本手册；私钥在 %USERPROFILE%\\.config\\vapesooo-pricing\\private.pem，请自行备份，不要提交到 git。',
    '4. 自动更新：GitHub Actions 每周一 09:00（北京时间）自动抓取供应商在线产品表，对比价格、仓库（国内发/海外仓）和备注；有变化时自动重新生成本手册并加密提交到仓库（无需本机开机）。也可在本地随时运行 node pricing/scripts/weekly-update.mjs 立即扫描并查看变更明细。',
    '5. 运费口径：海外仓除特别注明外均为包邮到门；Fumot / Vozol 海外仓 10–49 只需另补运费，因此只报 ≥50 只的包邮价。中国仓：JNR / Fumot / Uwin / AL Fakher / RazzBar 供应商价含送合作货代/到门；VAPME（FOB）与 FIHP 国内拿货价不含运费，已在成本中加入每件运费估算（见第二部分说明）。',
  ]
  for (const u of usage) body.push(para(u, { after: 90, st: { sz: 18 } }))
  if (changelog && changelog.length) {
    body.push(para('本次更新内容（' + updatedAt + '）：', { after: 40, st: { sz: 18, b: true } }))
    for (const c of changelog) body.push(para('· ' + c, { after: 40, st: { sz: 18 } }))
  }

  // Part 1
  body.push(para('第一部分　客户报价话术（可直接复制发送）', { style: 'Heading1', pageBreakBefore: true }))
  const brandsOrder = []
  for (const m of state.models) if (!brandsOrder.includes(m.brand)) brandsOrder.push(m.brand)

  for (const brand of brandsOrder) {
    body.push(para(brand, { style: 'Heading1', pageBreakBefore: true }))
    body.push(para(config.brandIntros?.[brand] || '', { after: 100, st: { sz: 18, color: '595959' } }))
    const bn = state.brandNotes[brand]
    if (bn && bn.length) body.push(para('⚠ ' + bn.join('；'), { after: 120, st: { sz: 20, b: true, color: 'C00000' } }))
    const models = state.models.filter((m) => m.brand === brand)
    for (const m of models) {
      let tag
      if (m.mode === 'both') tag = `双渠道（海外仓 ≥${m.eu[0].min <= 1 ? 1 : m.eu[0].min} + 中国仓 ≥${m.dom[0].min <= 1 ? 1 : m.dom[0].min}）`
      else if (m.mode === 'eu') tag = '仅海外仓（包邮）'
      else if (m.mode === 'china') tag = `仅中国仓（${m.dom[0].min <= 1 ? '无起订量' : 'MOQ ' + m.dom[0].min + ' pcs'}）`
      else tag = `仅中国仓（MOQ ${m.moqDom || 5000} pcs，询价）`
      body.push(para(`${m.title}　【${tag}】`, { style: 'Heading2', keepNext: true }))
      body.push(para(scriptLines(m, flavors), { shd: 'F4F6F8', leftBorder: '2E75B6', after: 100, st: { font: 'Consolas', sz: 17 } }))
      body.push(para(internalLines(m, config), { shd: 'FFF4E5', leftBorder: 'C55A11', after: 200, st: { sz: 16, color: '843C0C' } }))
    }
  }

  // Appendix: original Hifancy sample
  body.push(para('附录　Hifancy 45K（按你给的原示例，未核算利润）', { style: 'Heading1', pageBreakBefore: true }))
  body.push(
    para(
      'Hifancy 45k\n（free shipping！！！）\n≥20          €10\n≥50          €8.30\n≥100         €7.40\n≥400         €7\n(if you can accept ship from China, the price will be cheaper, but need 10~15days)\n≥50          €7.8\n≥100         €7.1\n≥400         €6.7\n====\n1. Watermelon Ice\n2. Summer Dream  (grape+orange+lemon+redbull)\n3. Cola Ice\n4. Blue Razz Ice\n5. Strawberry Banana\n6. Strawberry Ice\n7. Peach Mango Watermelon\n8. Juicy Peach Ice\n9. Love 66 (watermelon+honeydew melon+passion fruit+mint)\n10. Lemon Lime\n11. Black Dragon Ice\n12. Blue Ranch Burst\n13. Cherry Pomegranate Cranberry\n14. Jager Red Energy\n15. Sangria\n16. Miami Mint',
      { shd: 'F4F6F8', leftBorder: 'BFBFBF', st: { font: 'Consolas', sz: 17 } }
    )
  )

  // ---------- Part 2 ----------
  body.push(para('第二部分　利润核算表（内部资料，请勿发给客户）', { style: 'Heading1', pageBreakBefore: true }))
  body.push(
    para(
      `核算口径：成本 = 供应商拿货价折欧元 + 运费估算（仅对供应商价不含运费的渠道，见下表）；汇率按 ${config.fxNote}；报价 = 成本 + 阶梯利润，再向上取整到 €0.1（取整多出的部分计入利润）。阶梯利润（每件，按订单数量档）：≥20 加 €1.2、≥50 加 €1.0、≥100 加 €0.8、≥300 加 €0.6、≥500 加 €0.5。每个数量档取供应商表内对应数量的拿货价：低于供应商起订量的档位不报（如 JNR 多数 50 起、VAPME 50 起、Uwin 部分 100 起、Fumot/Vozol 海外仓 50 起）；相邻档位取整后同价时只保留低档。单件加价利润 = 报价 − 成本；毛利率 = 利润 ÷ 报价。`,
      { after: 160, st: { sz: 18 } }
    )
  )
  const frParts = Object.entries(config.freight || {}).map(([b, v]) => `${b} 国内发 ${eur(v.dom)}/件（${v.note}）`)
  body.push(para('运费估算计入成本：' + (frParts.join('；') || '无') + '。', { after: 180, st: { sz: 18, color: '595959' } }))

  body.push(para('一、品牌/渠道利润汇总', { style: 'Heading2' }))
  const sumHead = ['品牌', '渠道', '型号数', '报价区间', '每件加价利润区间', '毛利率区间', '平均毛利率']
  const sumRows = [sumHead]
  for (const g of summarizeProfit(state.models)) {
    sumRows.push([
      g.brand,
      g.ch === 'dom' ? '中国仓/国内发' : '海外仓',
      String(g.models),
      `${eur(g.minQuote)} ~ ${eur(g.maxQuote)}`,
      `+${eur(g.minProfit)} ~ +${eur(g.maxProfit)}`,
      `${pct(g.minMargin)} ~ ${pct(g.maxMargin)}`,
      `${(g.avgMargin * 100).toFixed(1)}%`,
    ])
  }
  body.push(tableXml(sumRows, [1250, 1500, 700, 1700, 2000, 1500, 1300], { sz: 16 }))
  body.push(para('', { after: 160 }))

  body.push(para('二、逐型号逐档位利润明细', { style: 'Heading2' }))
  const detHead = ['品牌', '型号', '渠道', '数量档', '供应商拿货价', '运费估算(€)', '成本(€)', '报价(€)', '阶梯利润(€)', '加价利润(€)', '毛利率']
  const detRows = [detHead]
  for (const m of state.models) {
    if (m.quoteOnly || m.mode === 'none') {
      detRows.push([m.brand, m.title, '中国仓', `≥${m.moqDom || 5000}`, '需询价', '—', '—', '询价', '—', '—', '—'])
      continue
    }
    for (const ch of ['eu', 'dom']) {
      if (!m[ch]) continue
      for (const t of m[ch]) {
        detRows.push([
          m.brand,
          m.title,
          ch === 'eu' ? '海外仓' : '中国仓',
          t.min <= 1 ? '不限' : `≥${t.min}`,
          `${fmt(t.rawCost)} ${t.cur}`,
          t.freight ? fmt(t.freight) : '0（含）',
          t.cost.toFixed(2),
          fmt(t.quote),
          fmt(t.tierProfit),
          '+' + t.profit.toFixed(2),
          `${(t.margin * 100).toFixed(1)}%`,
        ])
      }
    }
  }
  body.push(tableXml(detRows, [700, 1580, 580, 560, 900, 680, 620, 620, 700, 740, 620], { sz: 14 }))
  body.push(para('', { after: 160 }))

  body.push(para('三、运费与口径说明', { style: 'Heading2' }))
  const notes = [
    '1. 海外仓（欧洲仓）：Fumot / Vozol 供应商规定 10–49 只需另补运费（按国家 €5–20/单，见供应商表），50 只及以上才包邮到门，因此话术只报 ≥50 的档位；Uwin / RazzBar / FIHP 为门到门含运费；AL Fakher / Rock me / CloudX 为欧洲包邮到门。偏远地区附加费客户自理。',
    '2. 中国仓（国内发）：JNR（包邮到沃达丰）、Fumot（含送合作货代沃达丰/明鸿）、Uwin（到合作货代沃达丰/聚禾致远/明鸿）、AL Fakher（包邮到指定货代，非指定 +$0.1/支+本地费）、RazzBar（到门含运费）供应商价已含国内段运费；发非合作货代可能加收本地运费/货拉拉，由客户承担。',
    '3. 供应商未含运费、已计入成本的渠道：VAPME 国内发为 FOB 价不含运费 → +€1.00/件 运费估算；FIHP 国内发拿货价未含运费 → +€0.80/件 运费估算。实际运费随地址/重量波动，若单票运费明显超出估算，请把差额计入让价底线。',
    '4. 备注：VAPME 加拿大不可发货；RazzBar 60K Crystal 出法国每只 +€0.3；海外仓物流无售后（退件销毁/不重发），下单前让客户核对地址；国内发时效约 10~15 天，海外仓约 3~7 天；报价均为欧元，客户要美元可按 1 EUR ≈ 1.16 USD 折算。',
    '5. 汇率与加价系数在 pricing/config.json 中维护；供应商成本由脚本自动解析（pricing/scripts/parse-supplier.mjs），如供应商表结构大改导致解析失败，GitHub Actions 会报错并在 Actions 页面显示告警，届时手动处理。',
  ]
  for (const n of notes) body.push(para(n, { after: 80, st: { sz: 17 } }))

  body.push(para('四、变更记录', { style: 'Heading2' }))
  if (changelog && changelog.length) {
    for (const c of changelog) body.push(para('· ' + c, { after: 50, st: { sz: 17 } }))
  } else {
    body.push(para(`· ${updatedAt}：由自动扫描（GitHub Actions）发现供应商价格/仓库/备注变化后重新生成（rev ${revision}）。本地运行 node pricing/scripts/weekly-update.mjs --report 可对比历史版本查看具体变更。`, { after: 50, st: { sz: 17 } }))
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="80" w:line="259" w:lineRule="auto"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="140"/><w:outlineLvl w:val="0"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="2E75B6"/></w:pBdr></w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="2E75B6"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>
</w:styles>`

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`

  const docx = zip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/_rels/document.xml.rels', data: docRels },
  ])
  return { buffer: docx, state }
}

export function plainTextFromDocx(buffer) {
  // extracts readable text from word/document.xml inside the zip (only used for local sanity checks)
  const zlibLocal = zlib
  const idx = buffer.indexOf(Buffer.from('word/document.xml'))
  if (idx < 0) return ''
  const lh = idx - 30
  if (lh < 0 || buffer.readUInt32LE(lh) !== 0x04034b50) return ''
  const compLen = buffer.readUInt32LE(lh + 18)
  const nameLen = buffer.readUInt16LE(lh + 26)
  const extraLen = buffer.readUInt16LE(lh + 28)
  const dataStart = lh + 30 + nameLen + extraLen
  const xml = zlibLocal.inflateRawSync(buffer.subarray(dataStart, dataStart + compLen)).toString('utf8')
  return xml
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
}
