'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { sortRows, cellDir, type SortDir } from '@/lib/admin/table'
import EmptyState from '@/components/ui/EmptyState'
import Skeleton from './Skeleton'
import Icon from './Icon'

export interface Column<T> {
  key: keyof T & string
  header: ReactNode
  render?: (row: T) => ReactNode
  sortable?: boolean
  align?: 'start' | 'center' | 'end'
  dir?: 'rtl' | 'ltr' | 'auto'
  className?: string
  hideOnMobile?: boolean
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  loading?: boolean
  empty?: ReactNode
  getRowKey: (row: T, index: number) => string
  onRowClick?: (row: T) => void
  className?: string
}

const ALIGN: Record<string, string> = { start: 'text-start', center: 'text-center', end: 'text-end' }

function resolveDir<T>(col: Column<T>, row: T): 'rtl' | 'ltr' | undefined {
  if (!col.dir) return undefined
  if (col.dir !== 'auto') return col.dir
  const v = row[col.key]
  return typeof v === 'string' ? cellDir(v) : undefined
}

export default function DataTable<T>({ columns, rows, loading, empty, getRowKey, onRowClick, className }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: keyof T & string; dir: SortDir } | null>(null)

  const sorted = useMemo(() => (sort ? sortRows(rows, sort.key, sort.dir) : rows), [rows, sort])

  const toggleSort = (key: keyof T & string) =>
    setSort(prev => (prev?.key === key ? (prev.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' }))

  if (loading) {
    return (
      <div className={cn('space-y-2', className)}>
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    )
  }

  if (!rows.length) {
    return <div className={className}>{empty ?? <EmptyState title="لا توجد بيانات" />}</div>
  }

  return (
    <div className={className}>
      {/* سطح المكتب: جدول */}
      <div className="hidden overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--hairline)] md:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[var(--surface-2)] text-[var(--muted)]">
              {columns.map(col => (
                <th
                  key={col.key}
                  className={cn('px-4 py-3 text-xs font-bold', ALIGN[col.align ?? 'start'], col.sortable && 'cursor-pointer select-none')}
                  onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                  aria-sort={sort?.key === col.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.header}
                    {col.sortable && (
                      <Icon name="chevron-down" size={12} className={cn('opacity-40 transition', sort?.key === col.key && 'opacity-90', sort?.key === col.key && sort.dir === 'asc' && 'rotate-180')} />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, i) => (
              <tr
                key={getRowKey(row, i)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn('border-t border-[var(--hairline)] transition-colors', onRowClick && 'cursor-pointer hover:bg-[var(--surface-2)]')}
              >
                {columns.map(col => (
                  <td key={col.key} dir={resolveDir(col, row)} className={cn('px-4 py-3 text-[var(--dark)]', ALIGN[col.align ?? 'start'], col.className)}>
                    {col.render ? col.render(row) : String(row[col.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* الجوال: بطاقات */}
      <div className="space-y-3 md:hidden">
        {sorted.map((row, i) => (
          <div
            key={getRowKey(row, i)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={cn('rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]', onRowClick && 'cursor-pointer')}
          >
            {columns.filter(c => !c.hideOnMobile).map(col => (
              <div key={col.key} className="flex items-start justify-between gap-3 py-1 text-sm">
                <span className="shrink-0 text-xs font-bold text-[var(--muted)]">{col.header}</span>
                <span dir={resolveDir(col, row)} className="min-w-0 text-end text-[var(--dark)]">
                  {col.render ? col.render(row) : String(row[col.key] ?? '')}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
