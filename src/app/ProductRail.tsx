'use client'

import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import styles from './home.module.css'

export default function ProductRail({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const id = useId()
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  useEffect(() => {
    const element = track.current
    if (!element) return

    const updateEdges = () => {
      const position = Math.abs(element.scrollLeft)
      const start = position <= 2
      const end = position >= element.scrollWidth - element.clientWidth - 2
      setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end })
    }

    const observer = new ResizeObserver(updateEdges)
    observer.observe(element)
    element.addEventListener('scroll', updateEdges, { passive: true })
    updateEdges()
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', updateEdges)
    }
  }, [])

  function move(direction: 'previous' | 'next') {
    const element = track.current
    const firstCard = element?.firstElementChild
    if (!element || !firstCard || (direction === 'previous' ? edges.start : edges.end)) return

    const gap = parseFloat(getComputedStyle(element).columnGap)
    const step = firstCard.getBoundingClientRect().width + gap
    element.scrollBy({ left: direction === 'previous' ? step : -step })
  }

  return (
    <>
      <div className={styles.productRailHeading}>
        {heading}
        <div className={styles.productRailControls}>
          <button type="button" aria-controls={id} aria-disabled={edges.start} aria-label="المنتج السابق" onClick={() => move('previous')}>
            <span aria-hidden="true" dir="ltr">→</span>
          </button>
          <button type="button" aria-controls={id} aria-disabled={edges.end} aria-label="المنتج التالي" onClick={() => move('next')}>
            <span aria-hidden="true" dir="ltr">←</span>
          </button>
        </div>
      </div>
      <div id={id} ref={track} className={styles.products} role="region" aria-label="بطاقات المنتجات" tabIndex={0}>
        {children}
      </div>
    </>
  )
}
