import { calculateAutoQuote, CAMPAIGN_DISCOUNT_PCT } from '../auto-quote'
import { packagePrice, type IndividualPackage } from '../individual-packages'
import { activePackages, newsPrice, type CatalogDocument } from './model'

export function campaignPackages(catalog: CatalogDocument) {
  return activePackages(catalog).filter(pkg => !pkg.requiredCategory)
}

export function campaignPackagePrice(
  catalog: CatalogDocument,
  pkg: IndividualPackage,
  posts: { category: string; subOption: unknown }[],
) {
  const beforeCampaignDiscount = posts.reduce((sum, { category, subOption }) => {
    // Campaigns already support this category, which has no public single-news rate.
    const base = category === 'Others'
      ? calculateAutoQuote({ category, clientType: 'individual', selectedExtras: [], channelCount: 1 }).singleChannelBase
      : newsPrice(catalog, category, subOption)
    return sum + Math.round(packagePrice(base, pkg, category) * 100)
  }, 0)
  const advertising = Math.round(pkg.sponsoredCampaignBudget * 100) * posts.length
  const campaignDiscount = Math.round((beforeCampaignDiscount - advertising) * CAMPAIGN_DISCOUNT_PCT / 100)
  return { beforeCampaignDiscount, campaignDiscount, advertising, subtotal: beforeCampaignDiscount - campaignDiscount }
}
