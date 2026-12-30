// Minimal RFC 7748 X25519 (Curve25519 ECDH) using BigInt — used by the browser-side pricing vault.
// Kept dependency-free so the vault page works in any modern browser without WebCrypto X25519 support.

const P = (1n << 255n) - 19n
const A24 = 121665n

const mod = (a) => {
  const r = a % P
  return r >= 0n ? r : r + P
}

const leToBig = (bytes) => {
  let n = 0n
  for (let i = 31; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i] | 0)
  return n
}

const bigToLe = (n) => {
  const out = new Uint8Array(32)
  let x = mod(n)
  for (let i = 0; i < 32; i++) {
    out[i] = Number(x & 0xffn)
    x >>= 8n
  }
  return out
}

const powMod = (base, exp) => {
  let result = 1n
  let b = mod(base)
  let e = exp
  while (e > 0n) {
    if (e & 1n) result = mod(result * b)
    b = mod(b * b)
    e >>= 1n
  }
  return result
}

/**
 * X25519 scalar multiplication.
 * @param {Uint8Array} scalar 32-byte scalar (clamped internally)
 * @param {Uint8Array} uBytes 32-byte u-coordinate
 * @returns {Uint8Array} 32-byte shared secret
 */
export function x25519(scalar, uBytes) {
  const k = new Uint8Array(scalar)
  k[0] &= 248
  k[31] &= 127
  k[31] |= 64
  const kBig = leToBig(k)

  // RFC 7748 decodeUCoordinate: mask the most significant bit of the final byte
  const u = new Uint8Array(uBytes)
  u[31] &= 127
  const x1 = mod(leToBig(u))

  let x2 = 1n
  let z2 = 0n
  let x3 = x1
  let z3 = 1n
  let swap = 0n

  for (let t = 254; t >= 0; t--) {
    const kt = (kBig >> BigInt(t)) & 1n
    swap ^= kt
    if (swap) {
      const tx = x2
      x2 = x3
      x3 = tx
      const tz = z2
      z2 = z3
      z3 = tz
    }
    swap = kt

    const A = mod(x2 + z2)
    const AA = mod(A * A)
    const B = mod(x2 - z2)
    const BB = mod(B * B)
    const E = mod(AA - BB)
    const C = mod(x3 + z3)
    const D = mod(x3 - z3)
    const DA = mod(D * A)
    const CB = mod(C * B)
    const sum = mod(DA + CB)
    const diff = mod(DA - CB)
    x3 = mod(sum * sum)
    z3 = mod(x1 * mod(diff * diff))
    x2 = mod(AA * BB)
    z2 = mod(E * mod(AA + mod(A24 * E)))
  }
  if (swap) {
    const tx = x2
    x2 = x3
    x3 = tx
    const tz = z2
    z2 = z3
    z3 = tz
  }
  return bigToLe(mod(x2 * powMod(z2, P - 2n)))
}
