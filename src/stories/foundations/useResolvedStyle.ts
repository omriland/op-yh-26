import { useLayoutEffect, useRef, useState } from 'react'

type ResolvedProperty =
  | 'backgroundColor'
  | 'width'
  | 'borderRadius'
  | 'boxShadow'
  | 'transitionDuration'
  | 'transitionTimingFunction'

// Reads the browser's computed value of a style property, so the page shows
// what the CSS variable really resolves to in the current theme.
export function useResolvedStyle<T extends HTMLElement>(property: ResolvedProperty) {
  const ref = useRef<T>(null)
  const [value, setValue] = useState('')

  useLayoutEffect(() => {
    if (ref.current) setValue(getComputedStyle(ref.current)[property])
  }, [property])

  return { ref, value }
}
