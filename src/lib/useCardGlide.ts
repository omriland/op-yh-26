import { useLayoutEffect, useRef, type RefObject } from 'react'

/** Matches --duration-base and --ease-standard. */
const GLIDE: KeyframeAnimationOptions = { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }

type Place = { left: number; top: number }

/** How far a card must slide from, or null when it did not move (or was not there before). */
export function glideOffset(before: Place | undefined, after: Place): { x: number; y: number } | null {
  if (!before) return null
  const x = before.left - after.left
  const y = before.top - after.top
  return Math.abs(x) < 1 && Math.abs(y) < 1 ? null : { x, y }
}

/**
 * Slides every `[data-card-id]` in the container from its last place to its new one
 * after a render. Offsets ignore a running slide, so a card moved twice stays true.
 * A resize moves everything at once, so the render after it only records places.
 */
export function useCardGlide(container: RefObject<HTMLElement | null>): void {
  const places = useRef(new Map<string, Place>())
  const lastWidth = useRef(0)

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const resized = root.clientWidth !== lastWidth.current
    lastWidth.current = root.clientWidth
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = new Map<string, Place>()
    for (const card of root.querySelectorAll<HTMLElement>('[data-card-id]')) {
      const id = card.dataset.cardId
      const column = card.offsetParent
      if (!id || !(column instanceof HTMLElement)) continue
      const place = {
        left: column.offsetLeft + card.offsetLeft,
        top: column.offsetTop + card.offsetTop,
      }
      next.set(id, place)
      const from = resized || still ? null : glideOffset(places.current.get(id), place)
      if (from) card.animate([{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: 'none' }], GLIDE)
    }
    places.current = next
  })
}
