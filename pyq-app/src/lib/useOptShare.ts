import { useEffect, useState } from 'react'
import { loadOptionBank, type OptionIndex } from './optionBank'
import { optShareToday, type OptShare } from './optionPlan'
import type { OptProgress } from './optionStore'

/**
 * Today's share of the option-question revision queue, counting only questions that still exist.
 * A question that was rewritten gets a new id, so revision saved under its old id points at nothing;
 * counting it would promise "10 due" and then open fewer. The option bank is a separate file, so it is
 * fetched only when something is due, and until it arrives the count is left out rather than guessed.
 */
export function useOptShare(opt: OptProgress, today?: number): OptShare & { ready: boolean } {
  const raw = optShareToday(opt, today)
  const needed = raw.due.length > 0
  const [bank, setBank] = useState<OptionIndex | null>(null)
  useEffect(() => {
    if (!needed || bank) return
    let live = true
    loadOptionBank().then(
      (b) => live && setBank(b),
      () => undefined, // the file could not be loaded: the queue stays hidden, and From the options says why
    )
    return () => {
      live = false
    }
  }, [needed, bank])
  if (!needed) return { ...raw, ready: true }
  if (!bank) return { due: [], doneToday: raw.doneToday, share: [], ready: false }
  return { ...optShareToday(opt, today, undefined, (id) => bank.byId.has(id)), ready: true }
}
