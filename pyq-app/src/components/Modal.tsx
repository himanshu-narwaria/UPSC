import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A pop-up on the browser's own modal dialog: keyboard focus moves into it and stays there, Escape
 * closes it, the page behind can't be scrolled or clicked, screen readers treat the rest as hidden,
 * and focus goes back to the button that opened it. A tap outside the panel closes it too.
 */
export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const d = ref.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (d && !d.open) d.showModal()
    return () => {
      if (d?.open) d.close()
      opener?.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="modal-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        close.current()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close.current()
      }}
    >
      {children}
    </dialog>
  )
}
