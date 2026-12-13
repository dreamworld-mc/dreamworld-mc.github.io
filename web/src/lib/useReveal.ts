import { useEffect } from 'react'

// Плавно показывает элементы с классом .reveal, когда они попадают на экран.
// Следит и за элементами, которые появятся позже (например, подгруженные новости).
export function useReveal(dep: unknown) {
  useEffect(() => {
    const show = (el: Element) => el.classList.add('is-visible')
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.reveal').forEach(show)
      return
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            show(e.target)
            io.unobserve(e.target)
          }
        }),
      { rootMargin: '0px 0px -6% 0px' },
    )
    const scan = () => document.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => io.observe(el))
    scan()
    const mo = new MutationObserver(scan)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => {
      io.disconnect()
      mo.disconnect()
    }
  }, [dep])
}
