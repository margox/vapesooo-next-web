// Fetches the supplier online price table (Tencent Docs spreadsheet) tabs as row arrays.
// Pure Node built-ins (https, zlib, url) — no dependencies.
import https from 'node:https'
import zlib from 'node:zlib'
import { URL } from 'node:url'

const API = 'https://docs.qq.com/dop-api/opendoc'
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function pbVarint(buf, i) {
  let shift = 0
  let result = 0n
  while (i < buf.length) {
    const byte = buf[i++]
    result |= BigInt(byte & 0x7f) << BigInt(shift)
    if (!(byte & 0x80)) return [Number(result), i]
    shift += 7
    if (shift > 63) return [null, i]
  }
  return [null, i]
}

function pbFields(buf) {
  const out = []
  let i = 0
  while (i < buf.length) {
    let key
    ;[key, i] = pbVarint(buf, i)
    if (key === null) return out
    const field = Math.floor(key / 8)
    const wire = key & 7
    if (field === 0 || ![0, 1, 2, 5].includes(wire)) return out
    if (wire === 0) {
      let v
      ;[v, i] = pbVarint(buf, i)
      out.push([field, 'v', v])
    } else if (wire === 2) {
      let len
      ;[len, i] = pbVarint(buf, i)
      if (len === null || i + len > buf.length) return out
      out.push([field, 'l', buf.slice(i, i + len)])
      i += len
    } else if (wire === 5) {
      out.push([field, 'f32', buf.readFloatLE(i)])
      i += 4
    } else {
      out.push([field, 'f64', buf.readDoubleLE(i)])
      i += 8
    }
  }
  return out
}

function pbMsg(buf, field, minlen = 0) {
  for (const [num, kind, value] of pbFields(buf)) {
    if (num === field && kind === 'l' && value.length >= minlen) return value
  }
  return null
}

function poolText(inner) {
  for (const [f, k, v] of pbFields(inner)) if (f === 1 && k === 'l') return v.toString('utf8')
  return ''
}

function poolRich(inner) {
  const parts = []
  for (const [f, k, v] of pbFields(inner)) {
    if (f !== 3 || k !== 'l') continue
    for (const [f2, k2, v2] of pbFields(v)) {
      if (f2 !== 3 || k2 !== 'l') continue
      for (const [f3, k3, v3] of pbFields(v2)) if (f3 === 1 && k3 === 'l') parts.push(v3.toString('utf8'))
    }
  }
  return parts.join('')
}

const POOL_MIN_LEN = 10000

function decodeBlock(relatedB64) {
  const raw = zlib.inflateSync(Buffer.from(relatedB64, 'base64'))
  const top = pbMsg(raw, 1)
  if (!top) throw new Error('bad block')
  let big = null
  for (const [f, k, v] of pbFields(top)) if (f === 5 && k === 'l' && v.length > POOL_MIN_LEN) big = v
  if (!big) throw new Error('no big pool')
  const node = pbMsg(big, 19)
  if (!node) throw new Error('no f19')
  const fields = pbFields(node)
  let pool = null
  for (const [f, k, v] of fields) if (f === 5 && k === 'l') { pool = v; break }
  if (!pool) throw new Error('no pool')
  const texts = []
  const rich = []
  const nums = []
  let i = 0
  while (i < pool.length) {
    let key
    ;[key, i] = pbVarint(pool, i)
    if (key === null) break
    const field = Math.floor(key / 8)
    const wire = key & 7
    if (field === 0 || ![0, 1, 2, 5].includes(wire)) break
    if (wire === 2) {
      let len
      ;[len, i] = pbVarint(pool, i)
      if (len === null || i + len > pool.length) break
      const inner = pool.slice(i, i + len)
      i += len
      if (field === 1) texts.push(poolText(inner))
      else if (field === 2) rich.push(poolRich(inner))
      else if (field === 3) { const sub = pbFields(inner); nums.push(sub.length ? sub[0][2] : null) }
    } else if (wire === 0) {
      let _
      ;[_, i] = pbVarint(pool, i)
    } else if (wire === 5) i += 4
    else i += 8
  }
  const cells = []
  for (const [f, k, v] of fields) {
    if (f !== 6 || k !== 'l') continue
    let row = 0
    let col = 0
    let tp = null
    let idx = null
    for (const [f2, k2, v2] of pbFields(v)) {
      if (f2 === 1 && k2 === 'v') row = v2
      else if (f2 === 2 && k2 === 'v') col = v2
      else if (f2 === 3 && k2 === 'l') {
        for (const [f3, k3, v3] of pbFields(v2)) {
          if (f3 === 1 && k3 === 'v') tp = v3
          else if (f3 === 2 && k3 === 'l') { const sub = pbFields(v3); idx = sub.length ? sub[0][2] : 0 }
        }
      }
    }
    cells.push([row, col, tp, idx])
  }
  return { cells, texts, rich, nums }
}

function cellValue(tp, idx, texts, rich, nums) {
  if (idx === null || idx === undefined) return null
  if (tp === 4) return idx >= 0 && idx < texts.length ? texts[idx] : null
  if (tp === 6) return idx >= 0 && idx < rich.length ? rich[idx] : null
  if (tp === 2) {
    let value
    if (idx < 129) value = idx
    else {
      const pos = idx - 129
      if (pos >= nums.length || nums[pos] === null) return null
      value = nums[pos]
    }
    if (typeof value === 'number' && Number.isInteger(value)) return String(value)
    return String(value)
  }
  if (tp === 5) return String(idx + 1)
  return null
}

function httpGetText(url, headers, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', (c) => (data += c))
      res.on('end', () => resolve(data))
    })
    req.setTimeout(timeoutMs, () => req.destroy(new Error('request timeout')))
    req.on('error', reject)
  })
}

async function fetchInfo(docid, tabid, startRow, endRow, endCol = 63) {
  const q = new URLSearchParams({
    tab: tabid || '',
    id: docid,
    u: '',
    noEscape: '1',
    enableSmartsheetSplit: '1',
    needSheetState: '1',
    sliceStates: '1',
    block_start_col: '0',
    block_start_row: String(startRow),
    block_end_col: String(endCol),
    block_end_row: String(endRow),
    startrow: '0',
    endrow: '1000',
    normal: '1',
    outformat: '1',
    wb: '1',
    nowb: '0',
    callback: 'clientVarsCallback',
    xsrf: '',
  })
  const text = await httpGetText(`${API}?${q.toString()}`, {
    'User-Agent': UA,
    Referer: `https://docs.qq.com/sheet/${docid}`,
  })
  const m = text.match(/^[^(]*\(([\s\S]*)\)\s*$/)
  if (!m) throw new Error('bad jsonp: ' + text.slice(0, 160))
  let inner = m[1].trim()
  if (inner.startsWith('"')) {
    inner = JSON.parse(inner)
    inner = inner
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&apos;/g, "'")
  }
  const payload = JSON.parse(inner)
  return payload.clientVars.collab_client_vars.initialAttributedText.text[0]
}

export async function fetchTabRows(docid, tabid) {
  const probe = await fetchInfo(docid, tabid, 0, 0)
  const maxRow = probe.max_row
  const maxCol = probe.max_col
  const grid = {}
  const done = new Set()
  const CHUNK = 512
  let start = 0
  while (start < maxRow) {
    const end = Math.min(start + CHUNK - 1, maxRow - 1)
    let info = await fetchInfo(docid, tabid, start, end, Math.max(maxCol + 1, 63))
    if (start === 0 && maxRow > 1 && maxRow <= 512) {
      info = await fetchInfo(docid, tabid, 0, maxRow - 1, Math.max(maxCol + 1, 63))
    }
    const blocks = info.block_datas || []
    for (const block of blocks) {
      if (!block.related_sheet) continue
      let dec
      try {
        dec = decodeBlock(block.related_sheet)
      } catch {
        continue
      }
      for (const [row, col, tp, idx] of dec.cells) {
        const key = row + ',' + col
        if (done.has(key)) continue
        const val = cellValue(tp, idx, dec.texts, dec.rich, dec.nums)
        if (val !== null) grid[key] = val
        done.add(key)
      }
    }
    start = end + 1
  }
  let nrow = 0
  let ncol = 0
  for (const k of Object.keys(grid)) {
    const [r, c] = k.split(',').map(Number)
    nrow = Math.max(nrow, r + 1)
    ncol = Math.max(ncol, c + 1)
  }
  const rows = []
  for (let r = 0; r < nrow; r++) {
    const row = []
    for (let c = 0; c < ncol; c++) row.push(grid[r + ',' + c] || '')
    rows.push(row)
  }
  return { docid, tabid, maxRow, maxCol, rows }
}

export async function fetchAllTabs(docid, tabIds, { delayMs = 300 } = {}) {
  const out = {}
  for (const tabid of tabIds) {
    let lastErr = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetchTabRows(docid, tabid)
        out[tabid] = res.rows
        lastErr = null
        break
      } catch (e) {
        lastErr = e
        await new Promise((r) => setTimeout(r, 1000 * attempt))
      }
    }
    if (lastErr) throw new Error(`failed to fetch tab ${tabid}: ${lastErr.message}`)
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
  }
  return out
}
