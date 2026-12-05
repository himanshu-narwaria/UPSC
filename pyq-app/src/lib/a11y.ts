import { useEffect, useRef, type RefObject } from 'react'

/**
 * Help for people who use a screen reader or only the keyboard, shared by every question screen:
 * one place that speaks short messages, and focus that follows what just happened.
 */

/** id of the message area that App keeps in the page at all times (see `announce`) */
export const LIVE_REGION_ID = 'live-region'

let pending: ReturnType<typeof setTimeout> | undefined

/**
 * Have the screen reader say a short message without moving focus. The message area is in the page from
 * the start and only its text changes: screen readers often skip a status element that is added to the
 * page together with its text. It is emptied first, so saying the same thing twice is still heard twice.
 */
export function announce(text: string): void {
  if (typeof document === 'undefined') return
  const el = document.getElementById(LIVE_REGION_ID)
  if (!el) return
  el.textContent = ''
  clearTimeout(pending)
  pending = setTimeout(() => {
    el.textContent = text.replace(/\s+/g, ' ').trim()
  }, 60)
}

const NATIVELY_FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]'

/**
 * Move keyboard and screen-reader focus to an element (a heading, the verdict) without scrolling the page.
 * Text that cannot normally take focus is made focusable by script only, so it never becomes a Tab stop.
 */
export function focusOn(target: Element | string | null | undefined, root: ParentNode = document): boolean {
  const el = typeof target === 'string' ? root.querySelector(target) : target
  if (!(el instanceof HTMLElement)) return false
  if (!el.matches(NATIVELY_FOCUSABLE)) el.tabIndex = -1
  el.focus({ preventScroll: true })
  return document.activeElement === el
}

const HEADING_ATTR = 'data-q-heading'
/**
 * Spread onto the heading of the question on screen (`<h2 tabIndex={-1} {...QUESTION_HEADING}>`): focus goes
 * to it on every new question.
 */
export const QUESTION_HEADING = { [HEADING_ATTR]: '' }
export const QUESTION_HEADING_SELECTOR = `[${HEADING_ATTR}]`

/**
 * Focus for one question at a time (practice, mocks, From the options). `body` is the question's
 * `.q-body`, inside its `.q-card`.
 * - A new question: focus goes to its heading, so reading and Tab both start at the question.
 * - The answer is revealed: focus goes to the verdict and its text is spoken. Before this, the option
 *   that had focus was disabled and focus fell back to the top of the page.
 */
export function useQuestionFocus(body: RefObject<HTMLElement | null>, qid: string, revealed: boolean): void {
  const last = useRef<{ qid: string; revealed: boolean } | null>(null)
  useEffect(() => {
    const was = last.current
    last.current = { qid, revealed }
    const card = body.current?.closest('.q-card') ?? body.current
    if (!card) return
    if (!was || was.qid !== qid) {
      focusOn(card.querySelector(QUESTION_HEADING_SELECTOR))
      return
    }
    if (revealed && !was.revealed) {
      const verdict = card.querySelector('.answer-panel .verdict')
      if (!verdict) return
      announce(verdict.textContent ?? '')
      focusOn(verdict)
    }
  }, [body, qid, revealed])
}

/**
 * For screens that change in place after a button or key press (the statement drill): returns a function
 * that asks for focus to move to `selector` as soon as the change is on screen. Call it in the handler that
 * makes the change, so focus only ever moves as the result of something the student did.
 */
export function useFocusAfterRender(): (selector: string) => void {
  const wanted = useRef<{ selector: string; until: number } | null>(null)
  useEffect(() => {
    const w = wanted.current
    if (!w) return
    // kept until the element is there (the change can take more than one render), but not for long
    if (focusOn(w.selector) || Date.now() > w.until) wanted.current = null
  })
  return (selector) => {
    wanted.current = { selector, until: Date.now() + 1000 }
  }
}
