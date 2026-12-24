import { useEffect, useRef, useState } from 'react'
import { createMapFullscreen, type MapFullscreen } from './mapFullscreen'

export function useMapFullscreen(): { isFullscreen: boolean; toggleFullscreen: () => void } {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const fullscreenRef = useRef<MapFullscreen | null>(null)

  useEffect(() => {
    const fullscreen = createMapFullscreen({ window, document, history }, setIsFullscreen)
    fullscreenRef.current = fullscreen
    return () => fullscreen.dispose()
  }, [])

  function toggleFullscreen() {
    if (isFullscreen) fullscreenRef.current?.close()
    else fullscreenRef.current?.open()
  }

  return { isFullscreen, toggleFullscreen }
}
