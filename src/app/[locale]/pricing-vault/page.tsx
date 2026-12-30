import type { Metadata } from 'next'
import PricingVault from './PricingVault'

export const metadata: Metadata = {
  title: 'Pricing Vault',
  description: 'Vapesooo internal pricing vault',
  robots: { index: false, follow: false, nocache: true },
}

export default function PricingVaultPage() {
  return <PricingVault />
}
