import { readingHeight } from '@/scripts/reading'

export const reveal =
  'motion-safe:not-print:data-pending:not-data-in:translate-y-fade motion-safe:not-print:data-pending:not-data-in:opacity-0 motion-safe:data-in:transition motion-safe:data-in:duration-640'

export const stagger = 'motion-safe:data-in:nth-2:delay-90 motion-safe:data-in:nth-3:delay-180'

export function observeReveals() {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)')
  if (!motion.matches) return
  const show = (block: Element) => {
    if (!block.hasAttribute('data-pending') || block.hasAttribute('data-in')) return
    block.toggleAttribute('data-in', true)
    blocks.unobserve(block)
    // The reveal's duration and delays would otherwise slow the block's hover transitions.
    void Promise.allSettled(block.getAnimations({ subtree: true }).map((a) => a.finished)).then(
      () => {
        block.removeAttribute('data-pending')
        block.removeAttribute('data-in')
      },
    )
  }
  // While the page scrolls, a block plays once it rises high enough to be watched.
  const blocks = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) show(entry.target)
      }
    },
    { rootMargin: '0px 0px -15% 0px' },
  )
  const rest = () => {
    const limit = innerHeight - readingHeight()
    for (const block of document.querySelectorAll('[data-pending]')) {
      const { top, bottom } = block.getBoundingClientRect()
      if (top < limit && bottom > 0) show(block)
    }
  }
  let resting: ReturnType<typeof setTimeout> | undefined
  const settle = () => {
    clearTimeout(resting)
    resting = setTimeout(rest, 150)
  }
  // Once the footer shows, the scroll can no longer lift the last blocks to that line.
  const end = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    end.disconnect()
    for (const block of document.querySelectorAll('[data-pending]')) show(block)
  })
  for (const block of document.querySelectorAll('[data-reveal]')) {
    if (block.getBoundingClientRect().top <= innerHeight) continue
    block.toggleAttribute('data-pending', true)
    blocks.observe(block)
  }
  // scrollend is recent, and Playwright's Firefox wheel ends without one: a quiet spell also counts.
  document.addEventListener('scrollend', rest)
  addEventListener('scroll', settle, { passive: true })
  const footer = document.querySelector('footer')
  if (footer) end.observe(footer)
  document.addEventListener('focusin', ({ target }) => {
    const block = (target as Element).closest('[data-pending]')
    if (block) show(block)
  })
  // Starting from no-preference, the first change is to reduce: stop and show every block.
  motion.addEventListener(
    'change',
    () => {
      blocks.disconnect()
      end.disconnect()
      document.removeEventListener('scrollend', rest)
      removeEventListener('scroll', settle)
      clearTimeout(resting)
      for (const block of document.querySelectorAll('[data-pending]')) {
        block.removeAttribute('data-pending')
        block.removeAttribute('data-in')
      }
    },
    { once: true },
  )
}
