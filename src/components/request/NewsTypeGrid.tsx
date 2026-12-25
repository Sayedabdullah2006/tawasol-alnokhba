'use client'

import type { DBCategory } from '@/lib/hooks'
import styles from './RequestWizard.module.css'

const ICONS: Record<string, string> = {
  inventions: 'M9 18h6M10 21h4M8.5 15c-1.6-1.2-2.5-3-2.5-5a6 6 0 0 1 12 0c0 2-.9 3.8-2.5 5zM12 15v-4M10 9.5l2 1.5 2-1.5',
  competitions: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.5 5M17 6h3c0 3-1 5-3.5 5M12 14v4M8 21h8M9.5 18h5',
  award: 'M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM8.5 14L7 21l5-2.5L17 21l-1.5-7M12 6.5l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z',
  graduation: 'M2 9l10-5 10 5-10 5zM6 11.2V16c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-4.8M21 9.5V15',
  graduation_project: 'M4 20L15 9l3-3 2 2-3 3zM4 20h16M4 20V8M4 12h2M4 16h2M8 20v-2M14 10l2 2',
  appointment: 'M4 8h16v11H4zM9 8V5h6v3M4 12.5c5 2.6 11 2.6 16 0M12 13v2',
  certs: 'M4 4h16v11h-7M4 4v11h3M8 8h8M8 11h4M10 13.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM8.7 18l-.7 3 2-1 2 1-.7-3',
  research: 'M9 3h6M10 3v6L5 18.5A1.7 1.7 0 0 0 6.5 21h11a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9',
  books: 'M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14',
  cv: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c.6-4 3.8-6 8-6s7.4 2 8 6',
  product: 'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10',
  events: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  charity: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  government: 'M3 9l9-5 9 5zM5 9v9M10 9v9M14 9v9M19 9v9M3 20h18',
}
const FALLBACK_ICON = 'M12 3l2.6 6 6.4.6-4.8 4.3 1.4 6.3L12 17l-5.6 3.2 1.4-6.3L3 9.6 9.4 9z'

export default function NewsTypeGrid({ categories, selected, note, onSelect }: {
  categories: DBCategory[]
  selected: string | null
  /** السطر الثاني في كل خيار: السعر الابتدائي أو طريقة التسعير. */
  note: (category: DBCategory) => string | null
  onSelect: (id: string) => void
}) {
  return (
    <div className={styles.newsTypes} role="radiogroup" aria-label="نوع الخبر">
      {categories.map(category => {
        const detail = note(category)
        return (
          <label key={category.id} data-selected={selected === category.id}>
            <input type="radio" name="request-news-category" value={category.id} checked={selected === category.id} onChange={() => onSelect(category.id)} />
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={ICONS[category.id] ?? FALLBACK_ICON} />
            </svg>
            <span><strong>{category.name_ar}</strong>{detail && <small>{detail}</small>}</span>
          </label>
        )
      })}
    </div>
  )
}
