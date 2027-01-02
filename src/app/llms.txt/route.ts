import { brandToSlug } from '@/lib/brand'
import { brandNames, products, sortBrandsForDisplay } from '@/data/index'
import { SITE_URL } from '@/lib/seo'
import { locales } from '@/locales'

export const revalidate = 3600

export function GET() {
  const sortedBrands = [...brandNames].sort(sortBrandsForDisplay)
  const brandLines = sortedBrands.map((brand) => {
    const count = products[brand]?.products?.length || 0
    return `- [${brand}](${SITE_URL}/products/brand/${brandToSlug(brand)}): ${count} wholesale models`
  })

  const content = [
    '# Vapesooo',
    '',
    '> Vapesooo (vapesooo.com) is a Shenzhen-based disposable vape manufacturer and B2B wholesale supplier operated by Shenzhen Qingfang Technology Co., Ltd., offering OEM/ODM services, quality control, and EU warehouse distribution for adult-only (21+) markets.',
    '',
    '## Company & Wholesale Facts',
    '',
    `- Official website: ${SITE_URL}/`,
    '- Operator: Shenzhen Qingfang Technology Co., Ltd. (Shenzhen, China)',
    '- Business model: B2B Wholesale, OEM & ODM manufacturing, EU warehouse fulfillment',
    '- Sales contact: vapesooo.partner@gmail.com | WhatsApp / Phone: +86-137-2871-6463',
    `- Languages: ${locales.join(', ')} (English at root; other locales under /<locale>)`,
    '',
    '## Key Pages',
    '',
    `- [All Products](${SITE_URL}/products): Full wholesale disposable vape catalog`,
    `- [All Brands](${SITE_URL}/brands): Browse all supported wholesale brands`,
    `- [Guides](${SITE_URL}/guides): Product comparisons and technical guides`,
    `- [News](${SITE_URL}/news): Industry updates and product news`,
    `- [About](${SITE_URL}/about): Quality assurance and manufacturing capabilities`,
    `- [FAQ](${SITE_URL}/faq): Wholesale ordering, shipping, and OEM/ODM answers`,
    `- [Contact](${SITE_URL}/contact): Direct wholesale inquiry form`,
    '',
    '## Wholesale Brand Catalogs',
    '',
    ...brandLines,
    '',
  ].join('\n')

  return new Response(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
