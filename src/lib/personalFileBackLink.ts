export type PersonalFileBackLink = {
  label: string
  view: 'users' | 'personal_files'
}

export function personalFileBackLink(isAdmin: boolean): PersonalFileBackLink {
  return isAdmin
    ? { label: 'חזרה למשתמשים', view: 'users' }
    : { label: 'חזרה לתיקים אישיים', view: 'personal_files' }
}
