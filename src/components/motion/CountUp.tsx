'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { motionAllowed } from './MotionLayer'

const DURATION = 650
const neverChanges = () => () => {}
const plain = (value: number) => value.toLocaleString('en-US')

/**
 * رقم يعدّ إلى قيمته الجديدة. `intro` يبدأ العدّ من الصفر عند أول ظهور،
 * ومن دونه تتحرك القيمة عند تغيّرها فقط (مناسب للأسعار).
 */
export default function CountUp({ value, format = plain, intro = false }: {
  value: number
  format?: (value: number) => string
  intro?: boolean
}) {
  // أثناء hydration نعرض الرقم كما أرسله الخادم، فلا يومض إلى الصفر.
  const mountedInBrowser = useSyncExternalStore(neverChanges, () => true, () => false)
  const [shown, setShown] = useState(() => (intro && mountedInBrowser && motionAllowed() ? 0 : value))
  const current = useRef(shown)

  useEffect(() => {
    const from = current.current
    if (from === value) return
    const show = (next: number) => { current.current = next; setShown(next) }
    const animated = motionAllowed() && !document.hidden
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - start) / DURATION)
      const next = from + (value - from) * (1 - (1 - progress) ** 3)
      show(progress === 1 ? value : Number.isInteger(value) ? Math.round(next) : next)
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    if (animated) frame = requestAnimationFrame(step)
    // يضمن القيمة النهائية حتى لو أوقف المتصفح الإطارات في تبويب مخفي.
    const settle = setTimeout(() => { cancelAnimationFrame(frame); show(value) }, animated ? DURATION + 150 : 0)
    return () => { cancelAnimationFrame(frame); clearTimeout(settle) }
  }, [value])

  return <>{format(shown)}</>
}
