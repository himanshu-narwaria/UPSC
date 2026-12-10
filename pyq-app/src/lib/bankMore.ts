import { useSyncExternalStore } from 'react'
import type { Bank, Concept, QuickSolve, Theme } from '../types'
import type { BankIndex } from './bank'

/**
 * The question bank comes in two files so that a phone on a weak connection reaches the first screen sooner.
 * data/bank.js (loaded by index.html) has everything needed to choose, show and mark questions. This module
 * fetches the rest, data/bank-more.js, once the first screen is up: the reading that only matters after a
 * question is answered or a concept is opened. pipeline/build_bank.py makes both files.
 *
 * When the second file arrives its text is put onto the very same question and concept objects, so nothing
 * that already holds a question needs to be told. The app is re-rendered once (see main.tsx) so that whatever
 * is on screen picks the text up; until then `MorePending` says the explanations are still loading.
 */
export interface BankMore {
  builtAt: string
  /** question id to its explanation */
  explanations: Record<string, string>
  /** question id to its Quick solve card (absent in files built before Quick solve) */
  quick?: Record<string, QuickSolve>
  /** statement-question id to the reason for each of its items, in the items' order */
  why: Record<string, string[]>
  /** concept id to [what UPSC keeps testing, how they changed it] */
  concepts: Record<string, [string, string]>
  /** theme id to its summary */
  themes: Record<string, string>
}

export type MoreStatus = 'ready' | 'loading' | 'failed'

/** In a first-part bank, set the text that is still to come to '' so every reader sees the shape it expects. */
export function blankMore(bank: Bank): Bank {
  if (!bank.lean) return bank
  for (const q of bank.questions) for (const item of q.statements?.items ?? []) item.why ??= ''
  for (const t of bank.concepts ?? []) {
    t.summary ??= ''
    for (const c of t.concepts) {
      c.core ??= ''
      c.twist ??= ''
    }
  }
  return bank
}

/** Put the second file's text onto the bank's own objects and onto the copies of concepts the index made. */
export function applyMore(index: BankIndex, more: BankMore): void {
  for (const q of index.questions) {
    const explanation = more.explanations[q.id]
    if (typeof explanation === 'string') q.explanation = explanation
    const quick = more.quick?.[q.id]
    if (quick) q.quick = quick
    const why = more.why[q.id]
    if (why && q.statements) {
      q.statements.items.forEach((item, i) => {
        if (typeof why[i] === 'string') item.why = why[i]
      })
    }
  }
  const concept = (c: Concept) => {
    const notes = more.concepts[c.id]
    if (!notes) return
    c.core = notes[0]
    c.twist = notes[1]
  }
  const theme = (t: Theme) => {
    const summary = more.themes[t.id]
    if (typeof summary === 'string') t.summary = summary
    t.concepts.forEach(concept)
  }
  ;(index.bank.concepts ?? []).forEach(theme)
  index.themes.forEach(theme)
}

const GLOBAL = '__PYQ_BANK_MORE__'
/** waits before trying again by itself; after these the student is offered a button */
const RETRY_MS = [2000, 6000, 15000]

let target: BankIndex | null = null
let status: MoreStatus = 'ready'
let inFlight = false
let tries = 0
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
let settle: () => void = () => {}
let settled: Promise<void> = Promise.resolve()

function set(next: MoreStatus) {
  if (next === status) return
  status = next
  if (next !== 'loading') settle()
  for (const l of listeners) l()
}

/**
 * Call before the first render: says whether there is a second file to wait for, so the first screen
 * already knows the explanations are on their way. The download itself starts with `loadBankMore`.
 */
export function expectBankMore(index: BankIndex): void {
  if (!index.bank.lean || target) return
  target = index
  settled = new Promise((resolve) => (settle = resolve))
  set('loading')
  window.addEventListener('online', () => {
    if (status === 'failed') retryBankMore()
  })
}

/**
 * Fetch the second file with a script tag (not fetch, so it also works when the app is opened straight from
 * a folder). Safe to call more than once. A failed download is tried again a few times by itself.
 */
export function loadBankMore(): void {
  if (!target || status === 'ready' || inFlight) return
  const arrived = () => (window as unknown as Record<string, BankMore | undefined>)[GLOBAL]
  const finish = (more: BankMore) => {
    applyMore(target!, more)
    set('ready')
  }
  const failed = () => {
    if (tries < RETRY_MS.length) timer = setTimeout(loadBankMore, RETRY_MS[tries++])
    else set('failed')
  }
  const have = arrived()
  if (have) return finish(have)
  inFlight = true
  const s = document.createElement('script')
  s.src = import.meta.env.BASE_URL + 'data/bank-more.js'
  const done = (ok: boolean) => {
    inFlight = false
    s.remove()
    // a download cut off halfway still "loads" but leaves nothing behind
    const more = ok ? arrived() : undefined
    if (more) finish(more)
    else failed()
  }
  s.onload = () => done(true)
  s.onerror = () => done(false)
  document.head.appendChild(s)
}

/** The student asked to try again after the automatic tries ran out. */
export function retryBankMore(): void {
  if (!target || status === 'ready') return
  clearTimeout(timer)
  tries = 0
  set('loading')
  loadBankMore()
}

/** Resolves when the second file has arrived or has been given up on (at once when there is none). */
export function bankMoreSettled(): Promise<void> {
  return settled
}

export function bankMoreStatus(): MoreStatus {
  return status
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether the explanations and concept notes are here yet; re-renders the caller when that changes. */
export function useBankMore(): MoreStatus {
  return useSyncExternalStore(subscribe, bankMoreStatus, bankMoreStatus)
}
