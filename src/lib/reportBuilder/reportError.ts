type ErrorDetails = {
  /** What went wrong, in words Claude can act on. */
  repairHint?: string
  /** A name in a filter that nobody in the system has. */
  unknownName?: string
  /** The saved report is not there any more. */
  isGone?: boolean
}

/** A problem with words for the manager, and with what the code needs to act on it. */
export class ReportError extends Error {
  readonly details: ErrorDetails
  constructor(message: string, details: ErrorDetails = {}) {
    super(message)
    this.details = details
  }
}
