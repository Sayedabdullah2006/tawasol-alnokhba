'use client'

import Image from 'next/image'
import { useEffect, useState, useSyncExternalStore } from 'react'
import styles from './home.module.css'

const slides = [
  {
    id: 'publishing',
    topic: 'خدمات النشر',
    heading: ['إنجازك يستحق', 'أن يراه الجميع'],
    description: 'نحوّل خبرك إلى محتوى وتصميم وخطة نشر متكاملة، وتراجع المحتوى وتعتمده قبل وصوله إلى الجمهور.',
    image: '/landing-media-story.png',
    primary: { href: '/request', label: 'اطلب النشر' },
    secondary: { href: '#work', label: 'شاهد أعمالنا' },
  },
  {
    id: 'agents',
    topic: 'حلول الذكاء الاصطناعي',
    heading: ['وكلاء ذكاء اصطناعي', 'لخدمة منشأتك'],
    description: 'نبني وكلاء أذكياء يجيبون من مصادر المعرفة المعتمدة، ويساعدون فرقك في متابعة الطلبات وأتمتة المهام المتكررة.',
    image: '/brands/portfolio/hero-agents.webp',
    primary: { href: '#contact', label: 'ناقش احتياجك' },
    secondary: { href: '#expertise', label: 'استكشف خدماتنا' },
  },
  {
    id: 'platforms',
    topic: 'شركة سعودية للمنتجات والحلول الرقمية',
    heading: ['نبني منصات', 'تُسهّل العمل.'],
    description: 'نطوّر منصات تساعد المؤسسات والفرق على إدارة أعمالها، ونقدّم الاستشارات التقنية وحلول الذكاء الاصطناعي والتسويق الرقمي.',
    image: '/brands/portfolio/hero.webp',
    primary: { href: '#products', label: 'استكشف منتجاتنا' },
    secondary: { href: '#expertise', label: 'تعرّف على خدماتنا' },
  },
]

const delay = 2000
const motionQuery = '(prefers-reduced-motion: reduce)'

function subscribeToMotion(listener: () => void) {
  const preference = window.matchMedia(motionQuery)
  preference.addEventListener('change', listener)
  return () => preference.removeEventListener('change', listener)
}

function reducedMotion() {
  return window.matchMedia(motionQuery).matches
}

export default function HomeHero() {
  const [active, setActive] = useState(0)
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const prefersReduced = useSyncExternalStore(subscribeToMotion, reducedMotion, () => true)

  useEffect(() => {
    if (prefersReduced || keyboardFocus) return

    const timer = window.setInterval(() => {
      if (!document.hidden) setActive(index => (index + 1) % slides.length)
    }, delay)

    return () => window.clearInterval(timer)
  }, [active, keyboardFocus, prefersReduced])

  function selectSlide(index: number) {
    setActive(index)
    setAnnouncement(`الشريحة ${index + 1} من ${slides.length}، ${slides[index].topic}`)
  }

  return (
    <section
      className={styles.hero}
      aria-label="أبرز خدمات ومنتجات تواصل النخبة"
      aria-roledescription="عارض شرائح"
      onFocusCapture={event => setKeyboardFocus(event.target.matches(':focus-visible'))}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false)
      }}
    >
      <div className={styles.heroControls} role="group" aria-label="اختيار الشريحة">
        {slides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            aria-label={slide.topic}
            aria-current={active === index ? 'true' : undefined}
            onClick={() => selectSlide(index)}
          />
        ))}
      </div>
      <div className={styles.heroSlides}>
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="شريحة"
            aria-label={`${index + 1} من ${slides.length}`}
            className={styles.heroSlide}
            data-active={active === index}
            data-slide={slide.id}
            inert={active !== index}
          >
            <div className={styles.heroCopy}>
              <p className={styles.kicker}><span aria-hidden="true" />{slide.topic}</p>
              <h1>{slide.heading[0]}<br />{slide.heading[1]}</h1>
              <p className={styles.heroDescription}>{slide.description}</p>
              <div className={styles.actions}>
                <a href={slide.primary.href} className={styles.primary}>
                  {slide.primary.label}<span aria-hidden="true" className={styles.arrow}>←</span>
                </a>
                <a href={slide.secondary.href} className={styles.secondary}>{slide.secondary.label}</a>
              </div>
            </div>
            <div className={styles.heroArt} aria-hidden="true">
              <Image
                src={slide.image}
                alt=""
                fill
                loading="eager"
                fetchPriority={index === 0 ? 'high' : 'low'}
                sizes="100vw"
              />
            </div>
          </div>
        ))}
      </div>
      <p className="sr-only" role="status">{announcement}</p>
    </section>
  )
}
