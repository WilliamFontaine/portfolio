// Safari before 26.2 fires no scrollend: a quiet spell after the last scroll event also counts.
export function afterScroll(settled: () => void) {
  let quiet: ReturnType<typeof setTimeout> | undefined
  const end = () => {
    clearTimeout(quiet)
    settled()
  }
  const wait = () => {
    clearTimeout(quiet)
    quiet = setTimeout(end, 150)
  }
  addEventListener('scroll', wait, { passive: true })
  document.addEventListener('scrollend', end)
  return () => {
    clearTimeout(quiet)
    removeEventListener('scroll', wait)
    document.removeEventListener('scrollend', end)
  }
}
