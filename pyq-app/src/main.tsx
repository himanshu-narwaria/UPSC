import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BankContext, loadBank } from './lib/bank'
import { initAccount } from './lib/cloud/account'
import { setUpOffline } from './lib/offline'
import { loadOptProgress } from './lib/optionStore'
import { mockQuestions } from './lib/sections'
import { loadProgress, startMockClocks } from './lib/store'
import './styles.css'
import './styles/r3-data.css'
import './styles/r3-sync.css'
import './styles/r3-learning.css'
import './styles/r3-phone.css'
import './styles/r3-a11y.css'

setUpOffline()

const root = createRoot(document.getElementById('root')!)
root.render(<p className="boot">Loading the question bank…</p>)

// the options progress is small; loading it here means a backup always includes it
Promise.all([loadBank(), loadProgress(), loadOptProgress()])
  .then(([bank]) => {
    // a mock whose time ran out while the app was closed is scored now, before anything is shown
    startMockClocks((mock) => mockQuestions(bank, mock))
    // signing in and syncing are optional and run alongside; the app never waits for the network
    void initAccount(bank)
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
