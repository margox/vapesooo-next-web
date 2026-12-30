import type { NextConfig } from 'next'
import fs from 'fs'
import path from 'path'

const PREFIXED_LOCALES = ['fr', 'es', 'de', 'it', 'pt', 'ru', 'pl']

type LegacyRedirect = { source: string; destination: string; statusCode: 301 }

const loadLegacyRedirects = (): LegacyRedirect[] => {
  try {
    const file = path.join(process.cwd(), 'src/data/articles/legacy-redirects.json')
    const map = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>
    const redirects: LegacyRedirect[] = []
    for (const [oldPath, newPath] of Object.entries(map)) {
      for (const source of [oldPath, `${oldPath}/`]) {
        redirects.push({ source, destination: newPath, statusCode: 301 })
        for (const locale of PREFIXED_LOCALES) {
          redirects.push({ source: `/${locale}${source}`, destination: `/${locale}${newPath}`, statusCode: 301 })
        }
      }
    }
    return redirects
  } catch {
    return []
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  images: {
    remotePatterns: [
      {
        hostname: 'vapesooo.com',
      },
      {
        hostname: 'vapesooo-1318551956.cos.accelerate.myqcloud.com',
      },
      {
        hostname: 'hifancyvape.com',
      },
    ],
  },
  async redirects() {
    return loadLegacyRedirects()
  },
}

export default nextConfig
