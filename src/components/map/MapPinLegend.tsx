import { LIVE_CAR_PATH } from '../../lib/googleMaps'
import {
  MAP_PIN_LEGEND_STATUSES,
  MAP_PIN_STATUS_ICON_PATHS,
  mapPinStatusClass,
  type MapPinStatusTone,
} from '../../lib/mapPinStatus'

function LegendStatusChip({
  tone,
  unavailable = false,
}: {
  tone: MapPinStatusTone
  unavailable?: boolean
}) {
  return (
    <span className={`user-map-legend__chip ${mapPinStatusClass(tone, unavailable)}`} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {MAP_PIN_STATUS_ICON_PATHS[tone].map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
    </span>
  )
}

export function MapPinLegend() {
  return (
    <div className="user-map-legend" role="note" aria-label="מקרא סיכות">
      <ul className="user-map-legend__list">
        {MAP_PIN_LEGEND_STATUSES.map(({ tone, label }) => (
          <li key={tone} className="user-map-legend__row">
            <LegendStatusChip tone={tone} />
            <span>{label}</span>
          </li>
        ))}
        <li className="user-map-legend__row">
          <LegendStatusChip tone="volunteer" unavailable />
          <span>לא זמין</span>
        </li>
        <li className="user-map-legend__row">
          <span className="user-map-legend__chip user-map-legend__chip--live" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={LIVE_CAR_PATH} />
              <circle cx="7" cy="17" r="2" />
              <path d="M9 17h6" />
              <circle cx="17" cy="17" r="2" />
            </svg>
          </span>
          <span>מתנדב במעקב חי · בדרך</span>
        </li>
      </ul>
    </div>
  )
}
