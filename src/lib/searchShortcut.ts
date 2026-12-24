import { useEffect } from 'react'

/** ⌘K / Ctrl+K. `ל` is the K key on the Hebrew layout. */
export function isSearchShortcut(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'isComposing'>,
): boolean {
  if (e.isComposing || e.altKey || e.shiftKey) return false
  if (!e.metaKey && !e.ctrlKey) return false
  const key = e.key.toLowerCase()
  return key === 'k' || key === 'ל'
}

/** The shortcut as this computer's keyboard shows it. */
export function searchShortcutLabel(platform: string): string {
  return /mac/i.test(platform) ? '⌘K' : 'Ctrl K'
}

/**
 * Ignored while a form Dialog is open: a result would leave the page and drop what was
 * typed, and the Dialog's focus trap would fight the search window.
 */
export function useSearchShortcut(enabled: boolean, open: () => void): void {
  useEffect(() => {
    if (!enabled) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || !isSearchShortcut(e)) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      open()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled, open])
}
