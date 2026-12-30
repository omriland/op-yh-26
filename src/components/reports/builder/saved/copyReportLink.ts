import { reportLink } from '../../../../lib/reportBuilder/reportLink'

type Tell = (message: string) => void
export async function copyReportLink(id: string, onNotice: Tell, onProblem: Tell): Promise<void> {
  try {
    await navigator.clipboard.writeText(reportLink(window.location.origin, id))
    onNotice('הקישור הועתק. הוא נפתח רק אצל מי שהדוח משותף איתו.')
  } catch {
    onProblem('הקישור לא הועתק.')
  }
}
