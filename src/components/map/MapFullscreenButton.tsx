import { Maximize, X } from 'lucide-react'

type MapFullscreenButtonProps = {
  isFullscreen: boolean
  onToggle: () => void
}

export function MapFullscreenButton({ isFullscreen, onToggle }: MapFullscreenButtonProps) {
  const Icon = isFullscreen ? X : Maximize
  return (
    <button
      type="button"
      className="icon-btn user-map__layers-btn user-map__fullscreen-btn"
      aria-label={isFullscreen ? 'יציאה ממסך מלא' : 'מפה במסך מלא'}
      onClick={onToggle}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
