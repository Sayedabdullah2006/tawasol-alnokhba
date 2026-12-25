'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import './motion.css'

const EASE = 'cubic-bezier(.2, .8, .2, 1)'
const PRESSABLE = 'button, a.bg-green, a.portal-primary, .portal-launcher'

export function motionAllowed() {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** موجة ذهبية تنطلق من نقطة اللمس. طبقة مستقلة فوق الزر، فلا تغيّر محتواه ولا قياسه. */
function ripple(event: PointerEvent) {
  if (event.button !== 0 || !(event.target instanceof Element)) return
  const target = event.target.closest<HTMLElement>(PRESSABLE)
  if (!target || target.matches(':disabled') || target.closest('[data-no-ripple]') || !motionAllowed()) return
  const box = target.getBoundingClientRect()
  if (box.height > 220) return

  const clip = document.createElement('span')
  clip.setAttribute('aria-hidden', 'true')
  Object.assign(clip.style, {
    position: 'fixed', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
    borderRadius: getComputedStyle(target).borderRadius, overflow: 'hidden', pointerEvents: 'none', zIndex: '110',
  })
  const x = event.clientX - box.left
  const y = event.clientY - box.top
  const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y))
  const wave = document.createElement('span')
  Object.assign(wave.style, {
    position: 'absolute', left: `${x - radius}px`, top: `${y - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`,
    borderRadius: '50%', border: '2px solid #C9A961', background: 'rgba(201, 169, 97, .22)',
  })
  clip.append(wave)
  // النوافذ المعروضة بـ showModal أعلى من الصفحة كلها، فتوضع الموجة داخلها.
  ;(target.closest('dialog') ?? document.body).append(clip)
  const animation = wave.animate(
    [{ transform: 'scale(.08)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }],
    { duration: 520, easing: EASE },
  )
  // الزر قد يتحرك تحت الموجة إن انتقلت الصفحة، فتُزال فورًا.
  const remove = () => { clip.remove(); window.removeEventListener('scroll', remove, true) }
  window.addEventListener('scroll', remove, true)
  animation.onfinish = animation.oncancel = remove
}

/** موجات الأزرار وانتقال المحتوى بين الصفحات، لكل واجهات الموقع. */
export default function MotionLayer() {
  const pathname = usePathname()
  const previous = useRef(pathname)

  useEffect(() => {
    document.addEventListener('pointerdown', ripple, { passive: true })
    return () => document.removeEventListener('pointerdown', ripple)
  }, [])

  // المحتوى وحده يتحرك، والترويسة والتنقل ثابتان. أول تحميل للصفحة بلا حركة كي لا يتأخر ظهورها.
  useLayoutEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (!motionAllowed()) return
    const content = [...document.querySelectorAll('[data-page-content]')].at(-1) ?? document.querySelector('main')
    content?.animate?.(
      [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 340, easing: EASE },
    )
  }, [pathname])

  return null
}
