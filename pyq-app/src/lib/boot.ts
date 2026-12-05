/**
 * The loading screen is written into index.html, so it shows before any script has arrived. A small script
 * there keeps three controls on `window.__pyqBoot`; these are the app's way to reach them. Each does nothing
 * if that script is missing (tests, or a page that embeds the app differently).
 */
interface Boot {
  done(): void
  fail(detail?: string): void
  theme(choice?: string): void
}

const boot = (): Boot | undefined => (typeof window === 'undefined' ? undefined : (window as { __pyqBoot?: Boot }).__pyqBoot)

/** The app's first screen is up: take the loading screen away. */
export function bootDone(): void {
  boot()?.done()
}

/** The app cannot start: say so on the loading screen, with the wording for where it is running and a Try again button. */
export function bootFailed(detail: string): void {
  boot()?.fail(detail)
}

/** The theme was changed in the app ('light', 'dark', or anything else for the phone's own): the browser bar's colour follows. */
export function bootTheme(choice: string): void {
  boot()?.theme(choice)
}
