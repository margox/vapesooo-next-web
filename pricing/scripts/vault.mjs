#!/usr/bin/env node
// Vault helper: asymmetric encryption for the confidential pricing handbook.
// - Public key (pricing/vault/public-key.pem) is committed; CI / any machine can ENCRYPT.
// - Private key stays local (%USERPROFILE%/.config/vapesooo-pricing/private.pem or VAPESOOO_PRICING_KEY) and is needed to OPEN.
//
// The repo key pair is derived from the master passphrase (SHA-256(passphrase) → X25519 scalar), so the
// same passphrase works in the browser viewer at https://vapesooo.com/pricing-vault and can rebuild private.pem
// on any computer. The public key is committed; only the passphrase / private key can open.
//
// Commands:
//   node pricing/scripts/vault.mjs keygen [--force] [--passphrase <p> | --passphrase-file <f>]
//   node pricing/scripts/vault.mjs derive-key "<passphrase>" [--check]
//   node pricing/scripts/vault.mjs open [--out <file>] [--no-open]
//   node pricing/scripts/vault.mjs decrypt <in.enc> <out>
//   node pricing/scripts/vault.mjs seal <in> <out>        (uses committed public key)
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const PRICING_DIR = path.resolve(__dirname, '..')
export const VAULT_DIR = path.join(PRICING_DIR, 'vault')
export const PUBLIC_KEY_PATH = path.join(VAULT_DIR, 'public-key.pem')
export const HANDBOOK_ENC_PATH = path.join(VAULT_DIR, 'handbook.enc')
export const STATE_ENC_PATH = path.join(VAULT_DIR, 'state.enc')
export const ALG = 'x25519-hkdf-sha256-aes-256-gcm'
const HKDF_INFO = Buffer.from('vapesooo-pricing-v1')
const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex')

export function privateKeyPath() {
  if (process.env.VAPESOOO_PRICING_KEY) return process.env.VAPESOOO_PRICING_KEY
  return path.join(os.homedir(), '.config', 'vapesooo-pricing', 'private.pem')
}

// The vault key pair is derived deterministically from a master passphrase:
//   scalar = SHA-256(UTF-8 passphrase)  →  X25519 private key (RFC 7748 clamping is applied inside X25519)
// The same passphrase can re-create private.pem on any computer ("vault.mjs derive-key <passphrase>")
// and lets the web viewer at /pricing-vault decrypt the handbook in the browser.
const PKCS8_X25519_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex')
export function scalarFromPassphrase(passphrase) {
  return crypto.createHash('sha256').update(String(passphrase), 'utf8').digest()
}
export function keypairFromPassphrase(passphrase) {
  const d = scalarFromPassphrase(passphrase)
  const privateKey = crypto.createPrivateKey({ key: Buffer.concat([PKCS8_X25519_PREFIX, d]), format: 'der', type: 'pkcs8' })
  const publicKey = crypto.createPublicKey(privateKey)
  return { privateKey, publicKey }
}

function deriveKey(shared, salt) {
  return Buffer.from(crypto.hkdfSync('sha256', shared, salt, HKDF_INFO, 32))
}

export function seal(plaintext, publicKeyPem) {
  const recipientPub = crypto.createPublicKey(publicKeyPem)
  const eph = crypto.generateKeyPairSync('x25519')
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: recipientPub })
  const salt = crypto.randomBytes(16)
  const iv = crypto.randomBytes(12)
  const key = deriveKey(shared, salt)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()])
  const tag = cipher.getAuthTag()
  const epk = eph.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)
  return (
    JSON.stringify(
      {
        v: 1,
        alg: ALG,
        epk: epk.toString('base64'),
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: ct.toString('base64'),
      },
      null,
      1
    ) + '\n'
  )
}

export function sealWithRepoKey(plaintext) {
  const pub = fs.readFileSync(PUBLIC_KEY_PATH, 'utf8')
  return seal(plaintext, pub)
}

export function openSealed(envText, privateKeyPem) {
  const env = JSON.parse(envText)
  if (env.v !== 1 || env.alg !== ALG) throw new Error('unsupported vault envelope')
  const epkRaw = Buffer.from(env.epk, 'base64')
  const pub = crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, epkRaw]), format: 'der', type: 'spki' })
  const priv = crypto.createPrivateKey(privateKeyPem)
  const shared = crypto.diffieHellman({ privateKey: priv, publicKey: pub })
  const key = deriveKey(shared, Buffer.from(env.salt, 'base64'))
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'))
  d.setAuthTag(Buffer.from(env.tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()])
}

export function openWithLocalKey(envText) {
  const kp = privateKeyPath()
  if (!fs.existsSync(kp)) {
    throw new Error(`private key not found at ${kp}\n  Run "node pricing/scripts/vault.mjs keygen" on the machine that should be able to open the handbook, or set VAPESOOO_PRICING_KEY.`)
  }
  return openSealed(envText, fs.readFileSync(kp, 'utf8'))
}

// ---------- CLI ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'keygen') {
      const force = rest.includes('--force')
      const passIdx = rest.indexOf('--passphrase')
      const passphrase = passIdx >= 0 ? rest[passIdx + 1] : null
      const passFileIdx = rest.indexOf('--passphrase-file')
      const passFromFile = passFileIdx >= 0 ? fs.readFileSync(rest[passFileIdx + 1], 'utf8').trim() : null
      const pw = passphrase || passFromFile
      const privPath = privateKeyPath()
      if (fs.existsSync(privPath) && !force) {
        console.error(`private key already exists: ${privPath} (use --force to overwrite — existing encrypted files would become unreadable unless you keep the same passphrase)`)
        process.exit(1)
      }
      const { publicKey, privateKey } = pw ? keypairFromPassphrase(pw) : crypto.generateKeyPairSync('x25519')
      fs.mkdirSync(path.dirname(privPath), { recursive: true })
      fs.mkdirSync(VAULT_DIR, { recursive: true })
      fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
      fs.writeFileSync(PUBLIC_KEY_PATH, publicKey.export({ type: 'spki', format: 'pem' }))
      if (pw) fs.writeFileSync(path.join(path.dirname(privPath), 'passphrase.txt'), pw + '\n', { mode: 0o600 })
      console.log('private key :', privPath)
      console.log('public key  :', PUBLIC_KEY_PATH, pw ? '(derived from passphrase — web vault compatible)' : '(random key — local-only, web vault will NOT work with this key)')
    } else if (cmd === 'derive-key') {
      // Re-create the private key + public key check on another computer from the master passphrase.
      const passphrase = rest[0] || (rest.includes('--file') ? fs.readFileSync(rest[rest.indexOf('--file') + 1], 'utf8').trim() : null)
      if (!passphrase) throw new Error('usage: vault.mjs derive-key "<passphrase>"')
      const { privateKey, publicKey } = keypairFromPassphrase(passphrase)
      const pubPem = publicKey.export({ type: 'spki', format: 'pem' })
      const repoPub = fs.existsSync(PUBLIC_KEY_PATH) ? fs.readFileSync(PUBLIC_KEY_PATH, 'utf8') : ''
      const matches = pubPem.trim() === repoPub.trim()
      const privPath = privateKeyPath()
      if (!rest.includes('--check') && matches) {
        fs.mkdirSync(path.dirname(privPath), { recursive: true })
        fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
        console.log('private key written →', privPath)
      }
      console.log('passphrase matches repo public key:', matches ? 'YES' : 'NO')
      if (!matches) process.exit(1)
    } else if (cmd === 'open') {
      let out = path.join(os.homedir(), 'Desktop', 'Vapesooo报价话术手册.docx')
      const outIdx = rest.indexOf('--out')
      if (outIdx >= 0 && rest[outIdx + 1]) out = rest[outIdx + 1]
      const buf = openWithLocalKey(fs.readFileSync(HANDBOOK_ENC_PATH, 'utf8'))
      fs.mkdirSync(path.dirname(out), { recursive: true })
      fs.writeFileSync(out, buf)
      console.log('handbook decrypted →', out, `(${(buf.length / 1024).toFixed(1)} KB)`)
      if (!rest.includes('--no-open') && process.platform === 'win32') {
        spawnSync('cmd', ['/c', 'start', '', out], { stdio: 'ignore', detached: true })
      }
    } else if (cmd === 'decrypt') {
      const [inp, outp] = rest
      if (!inp || !outp) throw new Error('usage: vault.mjs decrypt <in.enc> <out>')
      const buf = openWithLocalKey(fs.readFileSync(inp, 'utf8'))
      fs.writeFileSync(outp, buf)
      console.log('decrypted →', outp, `(${(buf.length / 1024).toFixed(1)} KB)`)
    } else if (cmd === 'seal') {
      const [inp, outp] = rest
      if (!inp || !outp) throw new Error('usage: vault.mjs seal <in> <out>')
      fs.writeFileSync(outp, sealWithRepoKey(fs.readFileSync(inp)))
      console.log('sealed →', outp)
    } else {
      console.log('usage: vault.mjs <keygen|open|decrypt|seal> ...')
    }
  } catch (e) {
    console.error('vault error:', e.message)
    process.exit(1)
  }
}
