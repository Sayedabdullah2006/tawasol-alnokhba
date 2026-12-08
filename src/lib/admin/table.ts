// مساعدات جدول بحتة (قابلة للاختبار) — الفرز واتجاه الخلية.

export type SortDir = 'asc' | 'desc'

const ARABIC_DIGIT = /[٠-٩۰-۹]/ // أرقام عربية-هندية تُعرض ltr
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/
const LATIN_OR_DIGIT = /[A-Za-z0-9+]/

/**
 * اتجاه عرض الخلية من أول محرف قوي:
 * رقم (لاتيني أو عربي-هندي)/لاتيني/+ → ltr، حرف عربي → rtl، وإلا ltr افتراضيًا.
 */
export function cellDir(value: string): 'rtl' | 'ltr' {
  for (const ch of String(value ?? '')) {
    if (ARABIC_DIGIT.test(ch)) return 'ltr'
    if (ARABIC.test(ch)) return 'rtl'
    if (LATIN_OR_DIGIT.test(ch)) return 'ltr'
  }
  return 'ltr'
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const sa = a == null ? '' : String(a)
  const sb = b == null ? '' : String(b)
  const na = Number(sa)
  const nb = Number(sb)
  if (sa !== '' && sb !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
  return sa.localeCompare(sb, 'ar')
}

/** فرز مستقر غير مُغيِّر للمدخل حسب مفتاح واتجاه. */
export function sortRows<T>(rows: readonly T[], key: keyof T, dir: SortDir): T[] {
  const factor = dir === 'desc' ? -1 : 1
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      const c = compare(x.row[key], y.row[key])
      return c !== 0 ? c * factor : x.index - y.index
    })
    .map(entry => entry.row)
}
