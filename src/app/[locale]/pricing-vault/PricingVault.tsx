'use client'

import { useMemo, useRef, useState } from 'react'
import { x25519 } from './x25519.js'

const enc = new TextEncoder()
const dec = new TextDecoder()

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Same envelope as pricing/scripts/vault.mjs:
// X25519(ephemeral, recipient) → HKDF-SHA256(salt, "vapesooo-pricing-v1") → AES-256-GCM
// Recipient private key = SHA-256(UTF-8 passphrase), clamped inside X25519.
async function decryptEnvelope(passphrase: string, env: { epk: string; salt: string; iv: string; tag: string; data: string }): Promise<ArrayBuffer> {
  const scalar = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(passphrase)))
  const epk = b64ToBytes(env.epk)
  const shared = x25519(scalar, epk)
  const hk = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: b64ToBytes(env.salt), info: enc.encode('vapesooo-pricing-v1') },
    hk,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )
  const ct = b64ToBytes(env.data)
  const tag = b64ToBytes(env.tag)
  const combined = new Uint8Array(ct.length + tag.length)
  combined.set(ct)
  combined.set(tag, ct.length)
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv), tagLength: 128 }, key, combined)
  } catch {
    throw new Error('DECRYPT_FAILED')
  }
}

async function extractDocumentXml(docx: ArrayBuffer): Promise<string> {
  const dv = new DataView(docx)
  const u8 = new Uint8Array(docx)
  let eocd = -1
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('bad docx (no EOCD)')
  const cdOffset = dv.getUint32(eocd + 16, true)
  const cdCount = dv.getUint16(eocd + 10, true)
  let p = cdOffset
  for (let n = 0; n < cdCount; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true)
    const compSize = dv.getUint32(p + 20, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const localOff = dv.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen))
    if (name === 'word/document.xml') {
      const lNameLen = dv.getUint16(localOff + 26, true)
      const lExtraLen = dv.getUint16(localOff + 28, true)
      const dataStart = localOff + 30 + lNameLen + lExtraLen
      const comp = u8.slice(dataStart, dataStart + compSize)
      if (method === 0) return dec.decode(comp)
      const ds = new DecompressionStream('deflate-raw')
      const stream = new Blob([comp]).stream().pipeThrough(ds)
      return await new Response(stream).text()
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  throw new Error('word/document.xml not found')
}

function docxXmlToHtml(xmlText: string): { html: string; nav: { id: string; title: string }[] } {
  const dom = new DOMParser().parseFromString(xmlText, 'application/xml')
  const body = dom.getElementsByTagName('w:body')[0]
  if (!body) throw new Error('empty document')
  const nav: { id: string; title: string }[] = []
  let html = ''
  const kids = Array.from(body.children)
  for (const el of kids) {
    const tag = el.tagName
    if (tag === 'w:p') {
      const style = el.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || ''
      const shd = el.getElementsByTagName('w:shd')[0]
      const fill = (shd?.getAttribute('w:fill') || '').toUpperCase()
      const jc = el.getElementsByTagName('w:jc')[0]?.getAttribute('w:val') || ''
      let inner = ''
      for (const r of Array.from(el.children)) {
        if (r.tagName !== 'w:r') continue
        const rPr = r.getElementsByTagName('w:rPr')[0]
        let text = ''
        for (const node of Array.from(r.children)) {
          if (node.tagName === 'w:t') text += node.textContent || ''
          else if (node.tagName === 'w:br') text += '\n'
        }
        if (!text) continue
        let st = ''
        if (rPr?.getElementsByTagName('w:b').length) st += 'font-weight:700;'
        if (rPr?.getElementsByTagName('w:i').length) st += 'font-style:italic;'
        const color = rPr?.getElementsByTagName('w:color')[0]?.getAttribute('w:val')
        const sz = rPr?.getElementsByTagName('w:sz')[0]?.getAttribute('w:val')
        const font = rPr?.getElementsByTagName('w:rFonts')[0]?.getAttribute('w:ascii')
        if (color) st += `color:#${color};`
        if (sz) st += `font-size:${Number(sz) / 2}pt;`
        if (font === 'Consolas') st += 'font-family:ui-monospace,SFMono-Regular,Consolas,monospace;'
        const safe = esc(text).replace(/\n/g, '<br/>')
        inner += st ? `<span style="${st}">${safe}</span>` : safe
      }
      if (!inner.trim()) {
        html += '<div class="pv-gap"></div>'
        continue
      }
      if (style === 'Title') {
        html += `<h1 class="pv-title">${inner}</h1>`
      } else if (style === 'Heading1') {
        const title = (el.textContent || '').trim()
        const id = `sec-${nav.length}`
        if (title && !/^第[一二]部分/.test(title) && !/^附录/.test(title)) nav.push({ id, title })
        html += `<h2 class="pv-h1" id="${id}">${inner}</h2>`
      } else if (style === 'Heading2') {
        html += `<h3 class="pv-h2">${inner}</h3>`
      } else if (fill === 'FFF4E5') {
        html += `<div class="pv-block pv-internal" data-internal="1">${inner}</div>`
      } else if (fill === 'F4F6F8') {
        html += `<div class="pv-block pv-script">${inner}</div>`
      } else {
        html += `<p class="pv-p${jc === 'center' ? ' pv-center' : ''}">${inner}</p>`
      }
    } else if (tag === 'w:tbl') {
      const rows = Array.from(el.children).filter((c) => c.tagName === 'w:tr')
      html += '<div class="pv-tablewrap"><table class="pv-table">'
      rows.forEach((tr, ri) => {
        html += '<tr>'
        for (const tc of Array.from(tr.children).filter((c) => c.tagName === 'w:tc')) {
          const text = Array.from(tc.getElementsByTagName('w:t'))
            .map((t) => t.textContent || '')
            .join('')
          html += ri === 0 ? `<th>${esc(text)}</th>` : `<td>${esc(text)}</td>`
        }
        html += '</tr>'
      })
      html += '</table></div>'
    }
  }
  return { html, nav }
}

const VAULT_CSS = `
.pv-doc { color:#1f2937; line-height:1.5; }
.pv-title { font-size:26px; font-weight:800; color:#1f3864; margin:8px 0 4px; text-align:center; }
.pv-h1 { font-size:20px; font-weight:800; color:#1f3864; margin:28px 0 10px; padding-bottom:6px; border-bottom:2px solid #2e75b6; scroll-margin-top:16px; }
.pv-h2 { font-size:15px; font-weight:700; color:#2e75b6; margin:18px 0 6px; }
.pv-p { margin:6px 0; font-size:13px; }
.pv-center { text-align:center; }
.pv-gap { height:8px; }
.pv-block { margin:8px 0 12px; padding:10px 12px; border-radius:6px; font-size:12.5px; white-space:pre-wrap; word-break:break-word; }
.pv-script { background:#f4f6f8; border-left:4px solid #2e75b6; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; line-height:1.45; }
.pv-internal { background:#fff4e5; border-left:4px solid #c55a11; color:#843c0c; }
.pv-hide-internal .pv-internal { display:none; }
.pv-tablewrap { overflow-x:auto; margin:8px 0 14px; }
.pv-table { border-collapse:collapse; width:100%; font-size:11px; }
.pv-table th, .pv-table td { border:1px solid #d0d7de; padding:3px 6px; text-align:left; vertical-align:middle; }
.pv-table th { background:#d9e2f3; font-weight:700; }
.pv-table tr:nth-child(even) td { background:#f7f9fc; }
`

export default function PricingVault() {
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [doc, setDoc] = useState<{ html: string; nav: { id: string; title: string }[] } | null>(null)
  const [docx, setDocx] = useState<ArrayBuffer | null>(null)
  const [meta, setMeta] = useState<{ rev?: string; updatedAt?: string }>({})
  const [hideInternal, setHideInternal] = useState(false)
  const [jump, setJump] = useState('')
  const docRef = useRef<HTMLDivElement>(null)
  const unlocked = !!doc

  async function unlock(e: React.FormEvent) {
    e.preventDefault()
    if (!pass.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/pricing-vault/handbook.enc', { cache: 'no-store' })
      if (!res.ok) throw new Error('FETCH_FAILED_' + res.status)
      const env = await res.json()
      const buf = await decryptEnvelope(pass, env)
      const xmlText = await extractDocumentXml(buf)
      const parsed = docxXmlToHtml(xmlText)
      const plain = xmlText.replace(/<[^>]+>/g, ' ')
      const rev = plain.match(/rev\s+(\d+)/)?.[1]
      const updatedAt = plain.match(/数据更新日期\s*([\d-]+)/)?.[1]
      setMeta({ rev, updatedAt })
      setDocx(buf)
      setDoc(parsed)
      setPass('')
    } catch (err) {
      console.error('vault unlock error', err)
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'DECRYPT_FAILED') setError('密码不对，请检查大小写与符号（Wrong passphrase）')
      else setError('解密失败：' + msg)
    } finally {
      setBusy(false)
    }
  }

  function downloadDocx() {
    if (!docx) return
    const blob = new Blob([docx], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Vapesooo报价话术手册-${meta.updatedAt || 'latest'}.docx`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  function lock() {
    setDoc(null)
    setDocx(null)
    setMeta({})
    setJump('')
  }

  const navOptions = useMemo(() => doc?.nav || [], [doc])

  return (
    <div className="container mx-auto max-w-5xl px-4 py-10">
      <style>{VAULT_CSS}</style>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-white">Vapesooo Pricing Vault</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">机密 · 内部报价话术手册（加密）— 输入口令在浏览器本地解密，口令不会上传。</p>
        </div>
      </div>

      {!unlocked ? (
        <form onSubmit={unlock} className="mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <label htmlFor="pv-pass" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200">
            访问口令 / Passphrase
          </label>
          <input
            id="pv-pass"
            type="password"
            autoComplete="off"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            placeholder="输入口令"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 outline-none focus:border-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy || !pass.trim()}
            className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? '解密中…' : '解锁 / Unlock'}
          </button>
          <p className="mt-4 text-xs text-gray-500">
            在任意电脑或手机上打开本页输入同一口令即可查看；也可在电脑上运行 <code>pricing\open-handbook.cmd</code> 查看 Word 版。
          </p>
        </form>
      ) : (
        <div>
          <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white/95 p-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
              已解锁{meta.updatedAt ? ` · 数据更新日期 ${meta.updatedAt}` : ''}{meta.rev ? ` · rev ${meta.rev}` : ''}
            </span>
            <select
              value={jump}
              onChange={(e) => {
                setJump(e.target.value)
                if (e.target.value) document.getElementById(e.target.value)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
            >
              <option value="">跳转到品牌…</option>
              {navOptions.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
              <input type="checkbox" checked={hideInternal} onChange={(e) => setHideInternal(e.target.checked)} />
              隐藏【内部核算】段
            </label>
            <button onClick={downloadDocx} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
              下载 Word (.docx)
            </button>
            <button onClick={() => window.print()} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200">
              打印 / 存 PDF
            </button>
            <button onClick={lock} className="ml-auto rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200">
              锁定
            </button>
          </div>
          <div
            ref={docRef}
            className={`pv-doc rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 ${hideInternal ? 'pv-hide-internal' : ''}`}
            dangerouslySetInnerHTML={{ __html: doc!.html }}
          />
        </div>
      )}
    </div>
  )
}
