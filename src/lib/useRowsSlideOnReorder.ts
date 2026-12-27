import { useLayoutEffect, useRef, type RefObject } from 'react'

/** `--duration-base` and `--ease-standard` from the motion guide. */
const SLIDE_MS = 180
const SLIDE_EASING = 'cubic-bezier(0.2, 0, 0, 1)'

/**
 * Slides list items to their new places when `rows` changes their order, so a list that
 * re-sorts by itself can be followed. Each item needs a `data-row-key`.
 */
export function useRowsSlideOnReorder(
  listRef: RefObject<HTMLElement | null>,
  rows: readonly unknown[],
): void {
  const previousTops = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    const isMotionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tops = new Map<string, number>()
    for (const item of listRef.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []) {
      const key = item.dataset.rowKey ?? ''
      const top = item.offsetTop
      tops.set(key, top)
      const previousTop = previousTops.current.get(key)
      if (isMotionReduced || previousTop === undefined || previousTop === top) continue
      item.animate(
        [{ transform: `translateY(${previousTop - top}px)` }, { transform: 'none' }],
        { duration: SLIDE_MS, easing: SLIDE_EASING },
      )
    }
    previousTops.current = tops
  }, [listRef, rows])
}
