/**
 * Remembers, for this tab, that the member opened a document's PDF, so a reload
 * does not hide the signature pad again. Storage can be blocked by the browser;
 * then the memory simply lasts only as long as the dialog.
 */
function openedKey(documentId: string): string {
  return `document-opened:${documentId}`
}

export function wasDocumentOpened(documentId: string): boolean {
  try {
    return sessionStorage.getItem(openedKey(documentId)) !== null
  } catch {
    return false
  }
}

export function rememberDocumentOpened(documentId: string): void {
  try {
    sessionStorage.setItem(openedKey(documentId), '1')
  } catch {
    // Blocked or full storage: signing still works until a reload.
  }
}
