/** What a manager is told about the events of a map: how many are on it, and how many have no point (נ.צ). */
import { formatNumber } from '../format'

/** One map of a report, by the name of its query. */
export type MapCoverage = { label: string; total: number; onMap: number }

export const isLacking = ({ total, onMap }: MapCoverage) => onMap < total

export function mapNote({ total, onMap }: Omit<MapCoverage, 'label'>): string {
  if (total === 0) return 'אין אירועים להציג על המפה.'
  const missing = total - onMap
  if (missing === 0) return total === 1 ? 'אירוע אחד על המפה.' : `כל ${formatNumber(total)} האירועים על המפה.`
  if (onMap === 0) {
    const events = total === 1 ? 'לאירוע' : `לאף אחד מ-${formatNumber(total)} האירועים`
    return `אי אפשר להציג מפה, כי ${events} שביקשת אין נ.צ.`
  }
  const shown = onMap === 1 ? `אירוע אחד מתוך ${formatNumber(total)}` : `${formatNumber(onMap)} מתוך ${formatNumber(total)} אירועים`
  return `מציג רק ${shown}, כי ${missing === 1 ? 'לאירוע אחד' : `ל-${formatNumber(missing)}`} אין נ.צ.`
}

/** Said in the chat beside a new version: only what is missing, and only what was not said about the version before. */
export function newMapNotes(maps: MapCoverage[], mapsBefore: MapCoverage[]): string[] {
  const noteOf = (map: MapCoverage) => (maps.length > 1 ? `„${map.label}”: ${mapNote(map)}` : mapNote(map))
  const wasSaid = (map: MapCoverage) => mapsBefore.some((before) => before.label === map.label && before.total === map.total && before.onMap === map.onMap)
  return maps.filter((map) => isLacking(map) && !wasSaid(map)).map(noteOf)
}
