import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BankContext, loadBank } from './lib/bank'
import { loadProgress } from './lib/store'
import './styles.css'

const root = createRoot(document.getElementById('root')!)
root.render(<p className="boot">Loading the question bank…</p>)

Promise.all([loadBank(), loadProgress()])
  .then(([bank]) => {
    root.render(
      <StrictMode>
        <BankContext.Provider value={bank}>
          <App />
        </BankContext.Provider>
      </StrictMode>,
    )
  })
  .catch((err: unknown) => {
    root.render(
      <div className="boot">
        <p>
          <strong>The question bank could not be loaded.</strong>
        </p>
        <p>
          Open the file <strong>Open Prelims PYQ.html</strong> in the app's folder. If you changed any code or data, run{' '}
          <code>npm run build</code> first.
        </p>
        <p className="muted small">{String(err)}</p>
      </div>,
    )
  })
