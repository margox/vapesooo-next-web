#!/usr/bin/env node
// Vault helper: asymmetric encryption for the confidential pricing handbook.
// - Public key (pricing/vault/public-key.pem) is committed; CI / any machine can ENCRYPT.
// - Private key stays local (%USERPROFILE%/.config/vapesooo-pricing/private.pem or VAPESOOO_PRICING_KEY) and is needed to OPEN.
//
// Commands:
//   node pricing/scripts/vault.mjs keygen [--force]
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
      const privPath = privateKeyPath()
      if (fs.existsSync(privPath) && !force) {
        console.error(`private key already exists: ${privPath} (use --force to overwrite — existing encrypted files would become unreadable)`)
        process.exit(1)
      }
      const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519')
      fs.mkdirSync(path.dirname(privPath), { recursive: true })
      fs.mkdirSync(VAULT_DIR, { recursive: true })
      fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
      fs.writeFileSync(PUBLIC_KEY_PATH, publicKey.export({ type: 'spki', format: 'pem' }))
      console.log('private key :', privPath)
      console.log('public key  :', PUBLIC_KEY_PATH)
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
