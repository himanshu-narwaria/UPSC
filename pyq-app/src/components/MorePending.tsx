import { retryBankMore, useBankMore } from '../lib/bankMore'

/**
 * Stands where an explanation, a statement's reason or a concept's notes will appear, for the moment between
 * the first screen and the arrival of the second part of the question bank (lib/bankMore.ts). Shows nothing
 * once that text is here, so it is safe to leave in place.
 *
 * `search`: the wording for the search box, which looks inside explanations too.
 */
export function MorePending({ search }: { search?: boolean }) {
  const status = useBankMore()
  if (status === 'ready') return null
  if (status === 'failed') {
    return (
      <p className="more-pending is-failed small" role="status">
        {search ? 'Explanations did not load, so the search is only looking in the questions.' : 'The explanations did not load.'} Check your
        connection.{' '}
        <button type="button" className="link" onClick={retryBankMore}>
          Try again
        </button>
      </p>
    )
  }
  return (
    <p className="more-pending small" role="status">
      <span className="more-dot" aria-hidden="true" />
      {search ? 'Loading explanations… the search will look inside them as soon as they arrive.' : 'Loading explanations…'}
    </p>
  )
}
