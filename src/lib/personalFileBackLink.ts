export type PersonalFileBackLink = {
  label: string
  view: 'users' | 'personal_files'
}

export type PersonalFileOrigin = 'users' | 'personal_files'

const TO_USERS: PersonalFileBackLink = { label: 'חזרה למשתמשים', view: 'users' }
const TO_LIST: PersonalFileBackLink = { label: 'חזרה לתיקים אישיים', view: 'personal_files' }

/** Goes back to where the file was opened from; a direct link falls back to the role. */
export function personalFileBackLink(isAdmin: boolean, origin?: PersonalFileOrigin): PersonalFileBackLink {
  if (origin === 'users') return TO_USERS
  if (origin === 'personal_files') return TO_LIST
  return isAdmin ? TO_USERS : TO_LIST
}
