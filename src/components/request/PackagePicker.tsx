'use client'

import type { ReactNode } from 'react'
import { includesVideoDesign, type IndividualPackage } from '@/lib/individual-packages'
import { packageFeatures } from '@/lib/package-features'
import CountUp from '@/components/motion/CountUp'
import styles from './PackagePicker.module.css'

// الأكثر طلباً فعلياً بين الطلبات المباشرة (ديسمبر 2026).
const MOST_ORDERED = 'v2_reach'

export const sar = (amount: number) => `${amount.toLocaleString('en-US')} ر.س`
export const instalment = (total: number) => `3 دفعات × ${sar(Math.ceil(total / 3))}`

function Check() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

export default function PackagePicker({ packages, selected, prices, videoSelected, campaign = false, availableChannels, onSelect, children }: {
  packages: IndividualPackage[]
  selected: string | null
  prices: Record<string, number | null>
  videoSelected: boolean
  campaign?: boolean
  availableChannels: string[]
  onSelect: (id: string) => void
  /** اختيار القنوات، ويظهر داخل الباقة المختارة. */
  children?: ReactNode
}) {
  if (!packages.length) return <p role="status">لا توجد باقة مناسبة لهذا الخبر حالياً.</p>

  return (
    <div className={styles.list} role="radiogroup" aria-label="الباقات">
      {packages.map(pkg => {
        const price = prices[pkg.id]
        const on = selected === pkg.id
        const usable = pkg.channels
          ? pkg.channels.every(channel => availableChannels.includes(channel))
          : availableChannels.length >= pkg.channelCount
        const features = packageFeatures(pkg)
        const addsVideo = videoSelected && !includesVideoDesign(pkg.id)
        return (
          <section key={pkg.id} className={styles.package} data-selected={on} data-package={pkg.id}>
            <label className={styles.choice}>
              <input
                type="radio"
                name="request-package"
                value={pkg.id}
                checked={on}
                disabled={!usable || (!campaign && price == null)}
                aria-label={`${pkg.name}${price == null ? '' : `، ${sar(price)}`}`}
                aria-describedby={`package-features-${pkg.id}`}
                onChange={() => onSelect(pkg.id)}
              />
              <span className={styles.head}>
                <span className={styles.name}>
                  <strong>{pkg.name}</strong>
                  {pkg.id === MOST_ORDERED && <em>الأكثر طلباً</em>}
                </span>
                <span className={styles.blurb}>{usable ? pkg.blurb : 'غير متاحة لقنوات الناشر حالياً'}</span>
              </span>
              <span className={styles.price}>
                {price == null
                  ? <small>{campaign ? 'السعر بعد تحديد المنشورات' : 'اختر نوع الخبر أولاً'}</small>
                  : <><strong><CountUp value={price} format={sar} /></strong><small>{instalment(price)}</small></>}
              </span>
              <ul id={`package-features-${pkg.id}`} className={styles.features}>
                {features.map(feature => (
                  <li key={feature.id} data-benefit-id={feature.id}>
                    <Check />
                    <span>{feature.label}{feature.value && <>{feature.id === 'channels' ? ' ' : ': '}<b>{feature.value}</b></>}</span>
                  </li>
                ))}
                {addsVideo && <li><Check /><span>تصميم فيديو: <b>أضفته لطلبك</b></span></li>}
              </ul>
            </label>
            {on && children}
          </section>
        )
      })}
    </div>
  )
}
