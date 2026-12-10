import { StrictMode, useEffect, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { BankContext, loadBank, type BankIndex } from './lib/bank'
import { bankMoreSettled, expectBankMore, loadBankMore, useBankMore } from './lib/bankMore'
import { bootDone, bootFailed } from './lib/boot'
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
import './styles/quick-solve.css'

/**
 * The app, around the first part of the question bank. Once it has drawn, the loading screen from index.html
 * is taken away and the second part of the bank (explanations and concept notes) is fetched. That text is
 * put onto the same question objects, so nothing is recomputed when it arrives: `useBankMore` just draws the
 * app once more, and whatever is on screen picks it up.
 */
function Root({ bank }: { bank: BankIndex }) {
  useBankMore()
  // before the browser paints, so the loading screen and the app are never on screen together
  useLayoutEffect(bootDone, [])
  useEffect(loadBankMore, [])
  return (
    <BankContext.Provider value={bank}>
      <App />
    </BankContext.Provider>
  )
}

// Until the bank is here the page shows the loading screen written into index.html.
// The options progress is small; loading it here means a backup always includes it.
Promise.all([loadBank(), loadProgress(), loadOptProgress()])
  .then(([bank]) => {
    // a mock whose time ran out while the app was closed is scored now, before anything is shown
    startMockClocks((mock) => mockQuestions(bank, mock))
    // signing in and syncing are optional and run alongside; the app never waits for the network
    void initAccount(bank)
    expectBankMore(bank)
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Root bank={bank} />
      </StrictMode>,
    )
    // keeping the app for offline use downloads every file again in the background, so on a first visit it
    // waits its turn behind the explanations
    setUpOffline(bankMoreSettled())
  })
  .catch((err: unknown) => bootFailed(err instanceof Error ? err.message : String(err)))
