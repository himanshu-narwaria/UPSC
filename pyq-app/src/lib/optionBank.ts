import { useEffect, useState } from 'react'
import type { Choice, Question } from '../types'
import { assetUrl } from './bank'

/** One AI-written practice question made from an option, statement or pair UPSC printed. */
export interface OptionQuestion {
  id: string
  /** the source paper's year */
  year: number
  /** the UPSC question whose option it comes from, e.g. 2026-gs-020 */
  sourceQid: string
  /** which option letter or statement/pair label */
  item: string
  itemText: string
  role: 'wrong-option' | 'correct-option' | 'true-statement' | 'false-statement'
  /** older papers where the same item also appeared (UPSC question ids) */
  alsoIn?: string[]
  subject: string
  topic: string
  format: string
  stem: string
  options: Record<Choice, string>
  answer: Choice
  explanation: string
  facts: { claim: string; basis: string }[]
  asOf?: string | null
  status: 'checked' | 'checked-web'
}

export interface OptionBank {
  builtAt: string
  questions: OptionQuestion[]
}

export interface OptionIndex {
  bank: OptionBank
  questions: OptionQuestion[]
  byId: Map<string, OptionQuestion>
  /** newest first */
  years: number[]
}

const GLOBAL = '__PYQ_OPTIONS__'
let loading: Promise<OptionIndex> | null = null

/**
 * Loads data/options-bank.js with a script tag, only when the section is first opened. A script tag
 * (not fetch) so it works when the app is opened straight from a folder.
 */
export function loadOptionBank(): Promise<OptionIndex> {
  if (loading) return loading
  loading = new Promise<OptionIndex>((resolve, reject) => {
    const ready = () => {
      const bank = (window as unknown as Record<string, OptionBank | undefined>)[GLOBAL]
      if (!bank) return reject(new Error('The practice questions file is missing. Run the build again.'))
      const questions = bank.questions
      resolve({
        bank,
        questions,
        byId: new Map(questions.map((q) => [q.id, q])),
        years: [...new Set(questions.map((q) => q.year))].sort((a, b) => b - a),
      })
    }
    if ((window as unknown as Record<string, unknown>)[GLOBAL]) return ready()
    const s = document.createElement('script')
    s.src = assetUrl('data/options-bank.js')
    s.onload = ready
    s.onerror = () => {
      loading = null
      reject(new Error('The practice questions file could not be loaded.'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** The option bank once loaded; null while loading; an Error if it failed. */
export function useOptionBank(): OptionIndex | null | Error {
  const [value, setValue] = useState<OptionIndex | null | Error>(null)
  useEffect(() => {
    let live = true
    loadOptionBank().then(
      (v) => live && setValue(v),
      (e: unknown) => live && setValue(e instanceof Error ? e : new Error(String(e))),
    )
    return () => {
      live = false
    }
  }, [])
  return value
}

/** Shaped as a Question so the shared question and option components can show it. Never added to the UPSC bank. */
export function asQuestion(q: OptionQuestion): Question {
  return {
    id: q.id,
    year: q.year,
    paper: 'gs',
    number: 0,
    page: 0,
    passageId: null,
    stem: q.stem,
    options: q.options,
    answer: q.answer,
    answerStatus: 'unverified',
    subject: q.subject,
    topic: q.topic,
    format: q.format,
    explanation: q.explanation,
  }
}

/** "2026 GS Q20" from a UPSC id like 2026-gs-020. */
export function sourceLabel(qid: string): string {
  const m = qid.match(/^(\d{4})-(gs|csat)-(\d+)$/)
  return m ? `${m[1]} ${m[2] === 'gs' ? 'GS' : 'CSAT'} Q${Number(m[3])}` : qid
}

/** How the source item is described: "option (c)" or "statement 2". */
export function itemLabel(q: OptionQuestion): string {
  return q.role.endsWith('option') ? `option (${q.item})` : /^\d+$|^[IVX]+$/.test(q.item) ? `statement ${q.item}` : q.item
}
