'use client'

import { useLayoutEffect, useRef } from 'react'

/** خلفية القسم الحالي: تنزلق من القسم السابق إلى الجديد. توضع داخل حاوية التنقل مباشرة. */
export default function NavGlider({ active = '[aria-current="page"], [data-active="true"]' }: { active?: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  // بلا قائمة اعتماد عمدًا: أي إعادة رسم للتنقل (صفحة جديدة، طيّ قسم) قد تغيّر موضع العنصر.
  useLayoutEffect(() => {
    const glider = ref.current
    const container = glider?.parentElement
    if (!glider || !container) return
    const place = () => {
      const target = container.querySelector<HTMLElement>(active)
      if (!target?.offsetWidth) {
        glider.style.opacity = '0'
        delete container.dataset.glider
        return
      }
      const from = container.getBoundingClientRect()
      const to = target.getBoundingClientRect()
      const x = to.left - from.left - container.clientLeft + container.scrollLeft
      const y = to.top - from.top - container.clientTop + container.scrollTop
      glider.style.width = `${target.offsetWidth}px`
      glider.style.height = `${target.offsetHeight}px`
      glider.style.transform = `translate(${x}px, ${y}px)`
      glider.style.opacity = '1'
      container.dataset.glider = 'on'
    }
    place()
    // الموضع الأول يُضبط فورًا، والانزلاق يبدأ من التنقل التالي.
    const ready = setTimeout(() => { glider.dataset.ready = '' }, 400)
    const observer = new ResizeObserver(place)
    observer.observe(container)
    const target = container.querySelector(active)
    if (target) observer.observe(target)
    return () => { clearTimeout(ready); observer.disconnect() }
  })

  return <span ref={ref} aria-hidden="true" className="nav-glider" />
}
