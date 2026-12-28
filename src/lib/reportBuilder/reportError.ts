/** A problem with words for the manager, and sometimes with words Claude can repair. */
export class ReportError extends Error {
  readonly repairHint?: string
  constructor(message: string, repairHint?: string) {
    super(message)
    this.repairHint = repairHint
  }
}
