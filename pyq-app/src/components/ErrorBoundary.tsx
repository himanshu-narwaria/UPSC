import { Component, type ReactNode } from 'react'
import { rawSavedData } from '../lib/store'

interface Props {
  children: ReactNode
  /** changes on every route, so moving to another screen clears the error */
  resetKey: string
}
interface State {
  error: Error | null
}

/**
 * If a screen fails to render, show a way out instead of a blank page: go back to Today, reload, or
 * download the raw saved progress so nothing is lost even if the app cannot read it.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  download = () => {
    const url = URL.createObjectURL(new Blob([rawSavedData()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `prelims-pyq-raw-data-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page page-narrow">
        <div className="card summary" role="alert">
          <h2>This screen could not be shown</h2>
          <p>Your progress is still saved. Try another screen, or reload the app.</p>
          <div className="row gap wrap">
            <a className="btn" href="#/">
              Go to Today
            </a>
            <button className="btn btn-quiet" onClick={() => location.reload()}>
              Reload
            </button>
            <button className="btn btn-quiet" onClick={this.download}>
              Download my saved data
            </button>
          </div>
          <p className="muted small">Details: {this.state.error.message}</p>
        </div>
      </div>
    )
  }
}
