export type DocumentAudienceKind = 'everyone' | 'chosen'

/** Whether this user is in the document's audience. The chosen list is ignored for 'everyone'. */
export function userMustSignDocument(
  document: { audience_kind: DocumentAudienceKind },
  userId: string,
  chosenUserIds: readonly string[],
): boolean {
  if (document.audience_kind === 'everyone') return true
  return chosenUserIds.includes(userId)
}
