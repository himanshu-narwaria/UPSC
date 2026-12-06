import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A box that scrolls sideways when its content is too wide (a table on a phone). While there is something
 * to scroll to, the keyboard can reach it with Tab and scroll it with the arrow keys, and a screen reader
 * names it; when everything fits it is not a Tab stop at all.
 */
export function ScrollArea({ label, className = 'table-wrap', children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  // whether the far edge has been reached: until then a line under the box says there is more to the side
  const [atEnd, setAtEnd] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => {
      setScrolls(el.scrollWidth > el.clientWidth + 1)
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2)
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    if (typeof ResizeObserver === 'undefined') return () => el.removeEventListener('scroll', check)
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', check)
    }
  }, [])
  return (
    <>
      <div
        ref={ref}
        className={className + (scrolls ? ' is-scrollable' : '') + (scrolls && !atEnd ? ' has-more' : '')}
        data-scroll-area=""
        tabIndex={scrolls ? 0 : undefined}
        role={scrolls ? 'region' : undefined}
        aria-label={scrolls ? `${label} (scrolls sideways)` : undefined}
      >
        {children}
      </div>
      {scrolls && (
        <p className={'scroll-hint' + (atEnd ? ' is-done' : '')} aria-hidden>
          {atEnd ? 'That is the whole table' : 'More to the right: scroll sideways →'}
        </p>
      )}
    </>
  )
}
