import { useBank } from '../lib/bank'
import type { Question } from '../types'
import { Markdown } from './Markdown'

/** "45 s", "1 min 20 s" */
function secs(n: number): string {
  if (n < 60) return `${n} s`
  const m = Math.floor(n / 60)
  const s = n % 60
  return s ? `${m} min ${s} s` : `${m} min`
}

/**
 * The Quick solve card (pipeline/QUICK-SOLVE-SPEC.md): the fastest sound route to the answer, shown after
 * answering, above the explanation. The explanation teaches the topic; this teaches the route. Never shown
 * before an answer is locked in or during a mock (only the answer panel renders it).
 */
export function QuickSolveCard({ q, took }: { q: Question; took?: number }) {
  const bank = useBank()
  const card = q.quick
  if (!card) return null
  const moves = card.moves.map((id) => bank.bank.solveMoves?.find((m) => m.id === id)).filter((m) => !!m)
  const headId = `qs-head-${q.id}`
  return (
    <section className="quick-solve" aria-labelledby={headId}>
      <h3 id={headId}>
        Quick solve <span className="tag">AI-written, checked by a second AI. Not an official method.</span>
      </h3>
      <p className="qs-start">
        <strong>Start with:</strong> <Markdown inline text={card.start} />
      </p>
      <ul className="qs-steps">
        {card.steps.map((s, i) => (
          <li key={i}>
            <Markdown inline text={s} />
          </li>
        ))}
      </ul>
      <p>
        <strong>You need to know:</strong> <Markdown inline text={card.needs} />
      </p>
      {card.watch && (
        <p>
          <strong>Watch for:</strong> <Markdown inline text={card.watch} />
        </p>
      )}
      {card.unsure && (
        <p>
          <strong>If you are not sure:</strong> <Markdown inline text={card.unsure} />
        </p>
      )}
      {card.time !== undefined && (
        <p className="qs-time">
          <strong>Time:</strong>{' '}
          {card.time === 'second-round'
            ? 'leave it for a second round, once the rest of the paper is done.'
            : `about ${secs(card.time)} with this method.`}
          {took !== undefined && took >= 3 && <> You took {secs(took)}.</>}
        </p>
      )}
      <div className="qs-moves">
        {moves.map((m) => (
          <details key={m.id} className="qs-move">
            <summary>
              <span>
                <span className="muted">Move:</span> {m.name}
              </span>
            </summary>
            <p>{m.how}</p>
            <p className="muted">When it fails: {m.fails}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
