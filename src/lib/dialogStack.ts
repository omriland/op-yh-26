/**
 * The dialogs open now, the last opened on top. Only the top one may answer the
 * keyboard, so Escape never closes, and Tab never enters, a dialog hidden below it.
 */
export function createDialogStack() {
  const openDialogs: object[] = []
  return {
    /** Puts a dialog on top and returns the function that takes it off again. */
    add(dialog: object): () => void {
      openDialogs.push(dialog)
      return () => {
        const position = openDialogs.indexOf(dialog)
        if (position !== -1) openDialogs.splice(position, 1)
      }
    },
    isTop(dialog: object): boolean {
      return openDialogs.at(-1) === dialog
    },
  }
}

export const dialogStack = createDialogStack()
