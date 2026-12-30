import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, MoreVertical } from 'lucide-react'
import {
  OVERFLOW_MENU_MIN_HEIGHT,
  OVERFLOW_MENU_MIN_WIDTH,
  placeOverflowMenuPanel,
} from '../../lib/overflowMenuPlacement'

export type OverflowMenuItem = {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  /** Small line under the label, such as why the item is disabled. */
  hint?: string
  icon?: ReactNode
  /** For a menu that chooses one of its items: whether this is the chosen one. */
  checked?: boolean
}

/** scrollHeight leaves out the 1px border above and below. */
const PANEL_BORDER_HEIGHT = 2

type OverflowMenuProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: OverflowMenuItem[]
  label?: string
  /** Optional custom trigger; default is the 3-dot icon button. */
  trigger?: ReactNode
  triggerClassName?: string
  /** Fixed width of the panel. Without it, the panel is as wide as its items. */
  width?: number
  disabled?: boolean
}

export function OverflowMenu({
  open,
  onOpenChange,
  items,
  label = 'פעולות נוספות',
  trigger,
  triggerClassName = 'icon-btn',
  width,
  disabled,
}: OverflowMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null,
  )
  const placed = coords !== null

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setCoords(null)
      return
    }

    function place() {
      const triggerEl = triggerRef.current
      const panelEl = panelRef.current
      if (!triggerEl) return

      const rect = triggerEl.getBoundingClientRect()
      const unconstrained = panelEl
        ? panelEl.scrollHeight + PANEL_BORDER_HEIGHT
        : items.length * OVERFLOW_MENU_MIN_HEIGHT + 8
      setCoords(
        placeOverflowMenuPanel({
          trigger: { top: rect.top, bottom: rect.bottom, right: rect.right },
          viewport: { width: window.innerWidth, height: window.innerHeight },
          panelHeight: unconstrained,
          minWidth: width ?? OVERFLOW_MENU_MIN_WIDTH,
        }),
      )
    }

    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
    // `placed`: the first pass guesses the height, the second measures the drawn panel.
  }, [open, items.length, placed, width])

  // The panel is portaled to the end of <body>, so Tab from the trigger never reaches it.
  useEffect(() => {
    if (open && placed) panelRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [open, placed])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      onOpenChange(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false)
        triggerRef.current?.focus()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const buttons = [
        ...(panelRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []),
      ]
      if (buttons.length === 0) return
      event.preventDefault()
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const step = event.key === 'ArrowDown' ? 1 : -1
      buttons[(at + step + buttons.length) % buttons.length].focus()
    }

    // A click inside a frame, such as a report, never reaches this document. The window only loses the focus to it.
    // Read a moment later, because not every browser has named the frame by then.
    let frameCheck: number | undefined
    const onWindowBlur = () => {
      frameCheck = window.setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) onOpenChange(false)
      })
    }

    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(frameCheck)
      window.removeEventListener('blur', onWindowBlur)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onOpenChange])

  return (
    <div className="overflow-menu">
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => {
          event.stopPropagation()
          onOpenChange(!open)
        }}
      >
        {trigger ?? <MoreVertical size={20} strokeWidth={1.75} />}
      </button>

      {open && coords
        ? createPortal(
            <div
              ref={panelRef}
              id={menuId}
              className="overflow-menu__panel overflow-menu__panel--portal"
              role="menu"
              style={{ top: coords.top, left: coords.left, maxHeight: coords.maxHeight, width }}
            >
              {items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                  aria-checked={item.checked}
                  className={item.danger ? 'is-danger' : undefined}
                  aria-disabled={item.disabled || undefined}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (item.disabled) return
                    onOpenChange(false)
                    // Back to the trigger first, so a dialog the item opens returns focus there.
                    triggerRef.current?.focus()
                    item.onSelect()
                  }}
                >
                  {item.icon ? <span className="overflow-menu__icon">{item.icon}</span> : null}
                  <span className="overflow-menu__text">
                    {item.label}
                    {item.hint ? <span className="overflow-menu__hint t-caption text-muted">{item.hint}</span> : null}
                  </span>
                  {item.checked ? <Check className="overflow-menu__check" size={18} strokeWidth={2} aria-hidden="true" /> : null}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
