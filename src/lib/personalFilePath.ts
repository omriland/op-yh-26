export type PersonalFilePath = { subjectId: string }

export function parsePersonalFilePath(pathname: string): PersonalFilePath | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  const match = /^\/personal-file\/([^/]+)$/.exec(path)
  if (!match) return null
  try {
    return { subjectId: decodeURIComponent(match[1]!) }
  } catch {
    return { subjectId: match[1]! }
  }
}

export function personalFilePath(subjectId: string): string {
  return `/personal-file/${encodeURIComponent(subjectId)}`
}
