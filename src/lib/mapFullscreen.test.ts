import { describe, expect, it, vi } from 'vitest'
import { createMapFullscreen, type MapFullscreenPage } from './mapFullscreen'

/** A page with a real back stack. `native: false` is an iPhone: no browser fullscreen at all. */
function fakePage({ native = true, refuse = false } = {}) {
  const listeners = new Map<string, Set<() => void>>()
  const emit = (type: string) => [...(listeners.get(type) ?? [])].forEach((run) => run())
  const target = {
    addEventListener: (type: string, run: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(run)
    },
    removeEventListener: (type: string, run: () => void) => {
      listeners.get(type)?.delete(run)
    },
  }
  const entries: unknown[] = [{ page: 'before' }, { page: 'map' }]
  const history = {
    get state() {
      return entries.at(-1)
    },
    pushState: (state: unknown) => void entries.push(state),
    back: () => {
      entries.pop()
      emit('popstate')
    },
  }
  const document = {
    ...target,
    fullscreenElement: null as unknown,
    documentElement: {
      requestFullscreen: native
        ? async () => {
            if (refuse) throw new Error('refused')
            document.fullscreenElement = document.documentElement
            emit('fullscreenchange')
          }
        : undefined,
    },
    exitFullscreen: async () => {
      document.fullscreenElement = null
      emit('fullscreenchange')
    },
  }
  return {
    page: { window: target, document, history } as unknown as MapFullscreenPage,
    entries,
    document,
    history,
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createMapFullscreen', () => {
  it('opens and closes on an iPhone, which has no browser fullscreen', async () => {
    const { page, entries } = fakePage({ native: false })
    const onChange = vi.fn()
    const fullscreen = createMapFullscreen(page, onChange)
    fullscreen.open()
    await settle()
    expect(onChange.mock.calls).toEqual([[true]])
    fullscreen.close()
    expect(onChange.mock.calls).toEqual([[true], [false]])
    expect(entries).toEqual([{ page: 'before' }, { page: 'map' }])
  })

  it('closes on the back button and stays on the map page', () => {
    const { page, entries, history } = fakePage({ native: false })
    const onChange = vi.fn()
    createMapFullscreen(page, onChange).open()
    history.back()
    expect(onChange).toHaveBeenLastCalledWith(false)
    expect(entries.at(-1)).toEqual({ page: 'map' })
    expect(entries).toHaveLength(2)
  })

  it('also hides the browser bars where the browser allows it, and restores them', async () => {
    const { page, document } = fakePage()
    const fullscreen = createMapFullscreen(page, vi.fn())
    fullscreen.open()
    await settle()
    expect(document.fullscreenElement).not.toBeNull()
    fullscreen.close()
    await settle()
    expect(document.fullscreenElement).toBeNull()
  })

  it('closes when Android leaves browser fullscreen by itself, with no extra back step', async () => {
    const { page, document, entries } = fakePage()
    const onChange = vi.fn()
    createMapFullscreen(page, onChange).open()
    await settle()
    await document.exitFullscreen()
    expect(onChange.mock.calls).toEqual([[true], [false]])
    expect(entries).toHaveLength(2)
  })

  it('stays open over the page when the browser refuses fullscreen', async () => {
    const { page } = fakePage({ refuse: true })
    const onChange = vi.fn()
    createMapFullscreen(page, onChange).open()
    await settle()
    expect(onChange.mock.calls).toEqual([[true]])
  })

  it('leaves browser fullscreen that arrives after the map was already closed', async () => {
    const { page, document } = fakePage()
    let arrive = () => {}
    document.documentElement.requestFullscreen = () =>
      new Promise<void>((resolve) => {
        arrive = () => {
          document.fullscreenElement = document.documentElement
          resolve()
        }
      })
    const fullscreen = createMapFullscreen(page, vi.fn())
    fullscreen.open()
    fullscreen.close()
    arrive()
    await settle()
    expect(document.fullscreenElement).toBeNull()
  })

  it('ignores a second open, so one back press is enough', () => {
    const { page, entries } = fakePage({ native: false })
    const fullscreen = createMapFullscreen(page, vi.fn())
    fullscreen.open()
    fullscreen.open()
    expect(entries).toHaveLength(3)
  })

  it('when the page goes away, restores the browser and stops listening without going back', async () => {
    const { page, document, entries, listenerCount } = fakePage()
    const onChange = vi.fn()
    const fullscreen = createMapFullscreen(page, onChange)
    fullscreen.open()
    await settle()
    fullscreen.dispose()
    await settle()
    expect(document.fullscreenElement).toBeNull()
    expect(listenerCount()).toBe(0)
    expect(entries).toHaveLength(3)
    expect(onChange.mock.calls).toEqual([[true]])
  })
})
