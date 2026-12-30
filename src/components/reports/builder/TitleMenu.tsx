import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronDown, Copy, Link, Pencil } from 'lucide-react'
import { OverflowMenu } from '../../ui/OverflowMenu'
import type { OverflowMenuItem } from '../../ui/OverflowMenu'

const MAX_TITLE_CHARS = 70

/** `byKey`: Enter or Escape ended the writing, and not a click elsewhere. */
type TitleFieldProps = { title: string; onDone: (title: string, byKey: boolean) => void }
/** Written on Enter or on leaving the field, and Escape leaves the name as it was. */
function TitleField({ title, onDone }: TitleFieldProps) {
  const [written, setWritten] = useState(title)
  const fieldRef = useRef<HTMLInputElement>(null)
  // Leaving the field ends the writing too, and it is left once more when Enter or Escape removes it.
  const isDone = useRef(false)
  useEffect(() => {
    fieldRef.current?.focus()
    fieldRef.current?.select()
  }, [])

  function finish(chosen: string, byKey: boolean) {
    if (isDone.current) return
    isDone.current = true
    onDone(chosen, byKey)
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      // The keyboard goes back to the name, and the same press would open its menu.
      event.preventDefault()
      finish(written, true)
    }
    if (event.key === 'Escape') finish(title, true)
  }
  return (
    <input
      ref={fieldRef}
      className="report-toolbar__title t-body-strong"
      aria-label="שם הדוח"
      maxLength={MAX_TITLE_CHARS}
      value={written}
      onChange={(event) => setWritten(event.target.value)}
      onBlur={() => finish(written, false)}
      onKeyDown={onKey}
    />
  )
}

type TitleMenuProps = {
  title: string
  isSomeoneElses: boolean
  isSaved: boolean
  isBusy: boolean
  onRename: (title: string) => void
  onCopy: () => void
  onCopyLink: () => void
}

/** The name of the report, and behind it what can be done with the report as a whole. */
export function TitleMenu({ title, isSomeoneElses, isSaved, isBusy, onRename, onCopy, onCopyLink }: TitleMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const placeRef = useRef<HTMLDivElement>(null)
  const isKeyboardOwed = useRef(false)

  // The field that had the keyboard is gone, so it goes back to the name.
  useEffect(() => {
    if (isKeyboardOwed.current) placeRef.current?.querySelector('button')?.focus()
    isKeyboardOwed.current = false
  }, [isRenaming])

  function finishRenaming(written: string, byKey: boolean) {
    isKeyboardOwed.current = byKey
    setIsRenaming(false)
    const next = written.trim()
    if (next && next !== title && !isBusy) onRename(next)
  }

  const items: OverflowMenuItem[] = [
    ...(isSomeoneElses ? [] : [{ label: 'שינוי שם', icon: <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />, disabled: isBusy, onSelect: () => setIsRenaming(true) }]),
    ...(isSaved
      ? [
          { label: 'העתקת קישור', icon: <Link size={18} strokeWidth={1.75} aria-hidden="true" />, onSelect: onCopyLink },
          { label: 'יצירת עותק', icon: <Copy size={18} strokeWidth={1.75} aria-hidden="true" />, disabled: isBusy, onSelect: onCopy },
        ]
      : []),
  ]
  return (
    <div className="report-toolbar__name" ref={placeRef}>
      {isRenaming ? (
        <TitleField title={title} onDone={finishRenaming} />
      ) : (
        <OverflowMenu
          open={isOpen}
          onOpenChange={setIsOpen}
          label={`${title}, אפשרויות הדוח`}
          triggerClassName="report-menu t-body-strong"
          width={220}
          trigger={
            <>
              <span className="report-menu__text">{title}</span>
              <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
            </>
          }
          items={items}
        />
      )}
    </div>
  )
}
