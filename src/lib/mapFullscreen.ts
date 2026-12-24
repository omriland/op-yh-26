export type MapFullscreenPage = {
  window: Pick<Window, 'addEventListener' | 'removeEventListener'>
  document: Pick<
    Document,
    | 'addEventListener'
    | 'removeEventListener'
    | 'documentElement'
    | 'fullscreenElement'
    | 'exitFullscreen'
  >
  history: Pick<History, 'state' | 'pushState' | 'back'>
}

export type MapFullscreen = {
  open: () => void
  close: () => void
  dispose: () => void
}

/**
 * Fullscreen for the map on phones. The page itself draws the map over everything, because an
 * iPhone has no browser fullscreen for page elements. Where the browser has it (Android), its
 * bars are hidden too. A history entry makes the phone's back button close the map only.
 */
export function createMapFullscreen(
  { window, document, history }: MapFullscreenPage,
  onChange: (isOpen: boolean) => void,
): MapFullscreen {
  let isOpen = false
  /** After closing, the browser still steps back and leaves fullscreen; until then, no reopening. */
  let isAwaitingBack = false

  function stopListening() {
    window.removeEventListener('popstate', handleBackButton)
    document.removeEventListener('fullscreenchange', handleBrowserFullscreenChange)
    document.removeEventListener('keydown', handleKeyDown)
  }

  function leaveBrowserFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
  }

  function enterBrowserFullscreen() {
    const root = document.documentElement
    if (!root.requestFullscreen) return
    root
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => {
        if (!isOpen) leaveBrowserFullscreen()
      })
      // Refused: the map still covers the page.
      .catch(() => undefined)
  }

  function finish() {
    isOpen = false
    stopListening()
    leaveBrowserFullscreen()
  }

  function stepBack() {
    isAwaitingBack = true
    window.addEventListener(
      'popstate',
      () => {
        isAwaitingBack = false
      },
      { once: true },
    )
    history.back()
  }

  function open() {
    if (isOpen || isAwaitingBack || document.fullscreenElement) return
    isOpen = true
    history.pushState(history.state, '')
    window.addEventListener('popstate', handleBackButton)
    document.addEventListener('fullscreenchange', handleBrowserFullscreenChange)
    document.addEventListener('keydown', handleKeyDown)
    enterBrowserFullscreen()
    onChange(true)
  }

  function close() {
    if (!isOpen) return
    finish()
    stepBack()
    onChange(false)
  }

  function dispose() {
    if (isOpen) finish()
  }

  function handleBackButton() {
    finish()
    onChange(false)
  }

  function handleBrowserFullscreenChange() {
    if (!document.fullscreenElement) close()
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') close()
  }

  return { open, close, dispose }
}
