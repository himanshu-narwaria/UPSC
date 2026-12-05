import { actions, useProgress } from '../lib/store'

/** The Me screen's switch for the letter and number shortcut keys (see `shortcutsOn` in lib/keys). */
export function ShortcutsSetting() {
  const progress = useProgress()
  return (
    <label className="check-row">
      <input
        type="checkbox"
        checked={progress.settings?.shortcuts !== false}
        onChange={(e) => actions.setSettings({ shortcuts: e.target.checked })}
      />
      <span>
        <strong>Keyboard shortcuts.</strong> With a keyboard, press A–D to pick an option, 1–3 to lock it in, and T or F in
        the statement drill. Turn this off if you use a screen reader or voice typing and stray letters pick answers. The
        arrow keys, Enter and Space keep working.
      </span>
    </label>
  )
}
