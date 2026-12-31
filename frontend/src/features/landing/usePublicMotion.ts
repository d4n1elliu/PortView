import { useLayoutEffect, useRef } from 'react'

import './publicMotion.css'

export function usePublicMotion() {
  const page = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!page.current || typeof IntersectionObserver === 'undefined') return
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return

    // Let each section play once, including when a visitor starts at a deep link.
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        target.removeAttribute('data-waiting')
        observer.unobserve(target)
      }
    })
    for (const section of page.current.querySelectorAll('[data-reveal]')) {
      section.setAttribute('data-waiting', '')
      observer.observe(section)
    }
    return () => observer.disconnect()
  }, [])
  return page
}
