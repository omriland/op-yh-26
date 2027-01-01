import type { KeyboardEvent } from 'react'
import { highestRoleLabel } from '../../lib/appRoles'
import type { AppRole } from '../../lib/auth'
import { formatDate, formatDateTime, monoClass } from '../../lib/format'
import type { PersonHit } from '../../lib/smartSearchApi'
import { presenceFromLastActive } from '../../lib/userPresence'
import { volunteerStatusLabel } from '../../lib/volunteerStatus'
import { ContactQuickLinks } from '../contacts/ContactQuickLinks'
import { UserPresenceDot } from '../admin/UserPresenceDot'
import { Avatar } from '../ui/Avatar'

function presenceOf(person: PersonHit) {
  return presenceFromLastActive(person.last_active_at, Date.now(), { active: true, invite_pending: false })
}

function lastActive(person: PersonHit): string {
  return person.last_active_at ? formatDateTime(person.last_active_at) : '—'
}

function lastShift(person: PersonHit): string {
  return person.last_shift_date ? `משמרת אחרונה ${formatDate(person.last_shift_date)}` : 'אין משמרת קודמת'
}

/** Empty for someone known only from אנשי קשר, which holds no status. */
function statusLabel(person: PersonHit): string | null {
  return person.volunteer_status ? volunteerStatusLabel(person.volunteer_status) : null
}

function RoleChip({ role }: { role: string }) {
  const label = highestRoleLabel([role as AppRole])
  return label ? <span className="tag">{label}</span> : null
}

/**
 * People rows in the משתמשים list style. Admins get role and last activity, and a row
 * opens the edit dialog. Other roles get name, או״ק and status, and a row opens אנשי קשר.
 * Everyone can call a person or send them a WhatsApp from the row itself.
 */
export function PeopleResults({
  people,
  asTable,
  full,
  onOpen,
}: {
  people: PersonHit[]
  asTable: boolean
  /** The admin columns: role and last activity. */
  full: boolean
  onOpen: (person: PersonHit) => void
}) {
  const showLastShift = people.some((person) => person.last_shift_date !== undefined)
  if (!asTable) {
    return (
      <div className="stack-3">
        {people.map((person) => {
          const presence = full ? presenceOf(person) : null
          const status = statusLabel(person)
          return (
            <div key={person.id} className="card user-card">
              <button type="button" className="user-card search-person-card__open" onClick={() => onOpen(person)}>
                <span className="user-card__identity-btn">
                  {presence ? <UserPresenceDot status={presence} /> : null}
                  <Avatar name={person.full_name} size="lg" />
                  <span className="user-card__identity">
                    <span className="t-section">{person.full_name}</span>
                    <span className="t-caption text-muted">
                      או״ק <span className={monoClass(person.callsign)}>{person.callsign}</span>
                    </span>
                  </span>
                </span>
                <span className="tags">
                  {person.highest_role ? <RoleChip role={person.highest_role} /> : null}
                  {status ? <span className="tag">{status}</span> : null}
                </span>
                {full ? (
                  <span className="t-caption text-muted">
                    פעיל לאחרונה <span className={person.last_active_at ? 'mono' : undefined}>{lastActive(person)}</span>
                  </span>
                ) : null}
                {showLastShift ? <span className="t-caption text-muted">{lastShift(person)}</span> : null}
              </button>
              <ContactQuickLinks name={person.full_name} phone={person.phone} labeled />
            </div>
          )
        })}
      </div>
    )
  }

  const onKey = (person: PersonHit) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    onOpen(person)
  }

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">שם מלא</th>
            <th scope="col">או״ק</th>
            {full ? <th scope="col">תפקיד</th> : null}
            <th scope="col">סטטוס</th>
            {full ? <th scope="col">פעיל לאחרונה</th> : null}
            {showLastShift ? <th scope="col">משמרת אחרונה</th> : null}
            <th scope="col">
              <span className="visually-hidden">פעולות</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => {
            const presence = full ? presenceOf(person) : null
            return (
              <tr
                key={person.id}
                tabIndex={0}
                role="button"
                aria-label={full ? `עריכת ${person.full_name}` : `פתיחת ${person.full_name} באנשי קשר`}
                onClick={() => onOpen(person)}
                onKeyDown={onKey(person)}
              >
                <td>
                  <span className="user-name-with-presence">
                    {presence ? <UserPresenceDot status={presence} /> : null}
                    {person.full_name}
                  </span>
                </td>
                <td className={monoClass(person.callsign)}>{person.callsign}</td>
                {full ? <td>{person.highest_role ? <RoleChip role={person.highest_role} /> : null}</td> : null}
                <td>{statusLabel(person) ?? '—'}</td>
                {full ? (
                  <td className={`table-cell--nowrap ${person.last_active_at ? 'mono' : 'text-muted'}`}>
                    {lastActive(person)}
                  </td>
                ) : null}
                {showLastShift ? (
                  <td className={`table-cell--nowrap ${person.last_shift_date ? 'mono' : 'text-muted'}`}>
                    {person.last_shift_date ? formatDate(person.last_shift_date) : 'אין'}
                  </td>
                ) : null}
                {/* A call or a WhatsApp must not also open the row. */}
                <td onClick={(event) => event.stopPropagation()}>
                  <ContactQuickLinks name={person.full_name} phone={person.phone} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
