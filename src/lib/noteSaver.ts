export type NoteSaver = {
  write: (text: string) => void
  isDirty: () => boolean
  /** Takes a note saved elsewhere. False when the viewer has words of their own, which are kept. */
  accept: (note: string) => boolean
  /** Saves the latest words. True when everything written is saved. */
  flush: () => Promise<boolean>
}

/**
 * Saves one note in order: one request at a time, always the latest words, and nothing
 * when the viewer wrote nothing. So a slow older save can never replace a newer one.
 */
export function createNoteSaver(options: {
  saved: string
  text: string
  save: (text: string) => Promise<boolean>
}): NoteSaver {
  let saved = options.saved.trim()
  let text = options.text.trim()
  let running: Promise<boolean> | null = null

  async function saveUntilCurrent(): Promise<boolean> {
    while (text !== saved) {
      const sending = text
      if (!(await options.save(sending))) return false
      saved = sending
    }
    return true
  }

  return {
    write: (next) => {
      text = next.trim()
    },
    isDirty: () => text !== saved,
    accept: (note) => {
      if (running || text !== saved) return false
      const changed = note.trim() !== saved
      saved = note.trim()
      text = saved
      return changed
    },
    flush: () => {
      running ??= saveUntilCurrent().finally(() => {
        running = null
      })
      return running
    },
  }
}
