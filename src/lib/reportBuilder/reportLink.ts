/** The address of a saved report: the reports screen with ?report=<id>. */
const PARAMETER = 'report'

export function reportIdIn(href: string): string | null {
  return new URL(href).searchParams.get(PARAMETER) || null
}

export function hrefWithReport(href: string, id: string | null): string {
  const url = new URL(href)
  if (id) url.searchParams.set(PARAMETER, id)
  else url.searchParams.delete(PARAMETER)
  return url.href
}

/** What a manager sends to another. Whoever opens it still needs the report to be shared with them. */
export function reportLink(origin: string, id: string): string {
  return hrefWithReport(`${origin}/reports`, id)
}
