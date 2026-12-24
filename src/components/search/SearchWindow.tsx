import { useLayoutEffect, useRef, useState } from 'react'
import { SearchCombobox, type SearchComboboxProps } from './SearchCombobox'

type SearchWindowProps = Omit<
  SearchComboboxProps,
  'variant' | 'query' | 'onQueryChange' | 'onDismiss' | 'autoFocus'
> & { onClose: () => void }

/**
 * The desktop search, over any screen. A modal <dialog>, so the browser keeps focus
 * inside and gives it back to the control that opened it. Mounted only while open.
 */
export function SearchWindow({ onClose, ...search }: SearchWindowProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const pressedBackdrop = useRef(false)

  // Layout effect: close() must run while the dialog is still in the page to return focus.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="search-window"
      aria-label="חיפוש"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        // The content covers the whole box of the dialog, so the dialog itself is the backdrop.
        pressedBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) onClose()
      }}
    >
      <SearchCombobox
        {...search}
        variant="window"
        query={query}
        onQueryChange={setQuery}
        onDismiss={onClose}
        autoFocus
      />
    </dialog>
  )
}
