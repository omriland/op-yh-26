import { useEffect, useId, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { sheetAboveKeyboard, shouldScrollFocusedField } from '../../lib/appViewport'
import { escapeBelongsToPopup, shouldDismissDialogBackdrop } from '../../lib/dialogDismiss'
import { dialogStack } from '../../lib/dialogStack'
import { useIsDesktop } from '../../lib/useMediaQuery'

type DialogProps = {
  open: boolean
  title: string
  /** Left out for a blocking dialog: no close button, Escape or backdrop dismissal. */
  onClose?: () => void
  children: ReactNode
  footer?: ReactNode
  /** Wider form dialog (640 on desktop). */
  form?: boolean
  /** Event-media viewer: `--content-max` on desktop. */
  wide?: boolean
  dir?: 'ltr' | 'rtl'
  lang?: string
  closeLabel?: string
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function Dialog({
  open,
  title,
  onClose,
  children,
  footer,
  form = false,
  wide = false,
  dir,
  lang,
  closeLabel = 'סגירה',
}: DialogProps) {
  const isDesktop = useIsDesktop()
  // Unique per instance: a hardcoded id makes aria-labelledby ambiguous the moment
  // two dialogs are mounted at once.
  const titleId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const restoreTo = useRef<HTMLElement | null>(null)
  // Form dialogs pass an inline onClose that changes every keystroke. Keep the
  // latest callback here so the trap effect only re-runs when `open` changes —
  // otherwise focus jumps to the first control (the X) on every letter.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const backdropPointerDown = useRef(false)
  const windowFocusedAt = useRef(0)

  useEffect(() => {
    if (!open) return
    const onFocus = () => {
      windowFocusedAt.current = Date.now()
    }
    const onHide = () => {
      if (document.visibilityState !== 'visible') backdropPointerDown.current = false
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [open])

  function onBackdropPointerDown(event: PointerEvent<HTMLDivElement>) {
    backdropPointerDown.current =
      document.visibilityState === 'visible' && event.target === event.currentTarget
  }

  function onBackdropClick(event: MouseEvent<HTMLDivElement>) {
    const pointerDownOnBackdrop = backdropPointerDown.current
    backdropPointerDown.current = false
    if (
      !shouldDismissDialogBackdrop({
        pointerDownOnBackdrop,
        clickTargetIsBackdrop: event.target === event.currentTarget,
        documentVisible: document.visibilityState === 'visible',
        millisSinceWindowFocus: Date.now() - windowFocusedAt.current,
      })
    ) {
      return
    }
    onCloseRef.current?.()
  }

  /**
   * `aria-modal="true"` is a promise about behavior. Without a trap it is a lie to
   * assistive tech, so the focus management below is what makes the attribute true:
   * focus enters on open, Tab cycles inside, Escape closes, focus returns to the
   * control that opened it — 08-accessibility.md.
   */
  useEffect(() => {
    if (!open) return

    restoreTo.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const node = dialogRef.current
    const first = node?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? node)?.focus()

    const stackEntry = {}
    const removeFromStack = dialogStack.add(stackEntry)

    function onKeyDown(event: KeyboardEvent) {
      if (!dialogStack.isTop(stackEntry)) return
      if (event.key === 'Escape') {
        if (escapeBelongsToPopup(event.target)) return
        event.stopPropagation()
        onCloseRef.current?.()
        return
      }
      if (event.key !== 'Tab') return

      const scope = dialogRef.current
      if (!scope) return
      const focusable = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      )
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }
      const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1]
      if (document.activeElement === edge) {
        event.preventDefault()
        ;(event.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus()
        return
      }
      if (!scope.contains(document.activeElement)) {
        event.preventDefault()
        focusable[0].focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      removeFromStack()
      restoreTo.current?.focus?.()
    }
  }, [open])

  // The sheet is position:fixed to the layout viewport, which does not shrink
  // when the mobile keyboard opens, so a focused field stays behind the keys.
  // Lift the overlay by the visualViewport overlap and scroll that field into
  // the sheet. Desktop never takes this path.
  useEffect(() => {
    if (!open || isDesktop) return
    const root = rootRef.current
    const sheet = dialogRef.current
    const vv = window.visualViewport
    if (!root || !sheet || !vv) return

    const place = () => {
      const lift = sheetAboveKeyboard(window.innerHeight, vv.offsetTop, vv.height)
      root.style.bottom = lift.rootBottom
      sheet.style.maxHeight = lift.sheetMaxHeight
      return Boolean(lift.rootBottom)
    }

    // Reveal only on focus or a viewport resize, never on a viewport scroll:
    // scrollIntoView pans the visual viewport, which fires another scroll, and
    // with appViewport's scroll reset that loops and flickers on iOS.
    const placeAndReveal = () => {
      if (!place()) return
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !sheet.contains(active)) return
      if (!shouldScrollFocusedField(active)) return
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }

    const onFocusIn = () => {
      placeAndReveal()
      requestAnimationFrame(placeAndReveal)
    }

    place()
    vv.addEventListener('resize', placeAndReveal)
    vv.addEventListener('scroll', place)
    sheet.addEventListener('focusin', onFocusIn)
    return () => {
      vv.removeEventListener('resize', placeAndReveal)
      vv.removeEventListener('scroll', place)
      sheet.removeEventListener('focusin', onFocusIn)
      root.style.bottom = ''
      sheet.style.maxHeight = ''
    }
  }, [open, isDesktop])

  if (!open) return null

  // Body portal escapes .appbar / .tabbar stacking (both z-index 20). In-tree
  // sheets from the avatar menu sat under the mobile tab bar.
  return createPortal(
    <div ref={rootRef} className="dialog-root" role="presentation">
      {/* Backdrop dismissal stays available to pointers but leaves the tab order to
          the dialog's own controls, which the close button already covers. */}
      <div
        className="dialog-backdrop"
        onPointerDown={onBackdropPointerDown}
        onClick={onBackdropClick}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        dir={dir}
        lang={lang}
        className={[
          'dialog',
          form ? 'dialog--form' : '',
          wide ? 'dialog--wide' : '',
          isDesktop ? 'dialog--desktop' : 'dialog--sheet',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {!isDesktop ? <div className="dialog__handle" aria-hidden="true" /> : null}
        <header className="dialog__header">
          <h2 id={titleId} className="t-section">
            {title}
          </h2>
          {onClose ? (
            <button type="button" className="icon-btn" aria-label={closeLabel} onClick={onClose}>
              <X size={20} strokeWidth={1.75} />
            </button>
          ) : null}
        </header>
        <div className="dialog__body">{children}</div>
        {footer ? <footer className="dialog__footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  )
}
