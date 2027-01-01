import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Phone, Search, UserPlus, UserRound } from 'lucide-react'
import {
  fetchUnitContacts,
  filterContacts,
  sortContacts,
  toTelHref,
  toWhatsAppHref,
  type ContactSortKey,
  type SortDirection,
  type UnitContact,
} from '../lib/contacts'
import { formatPhone, monoClass } from '../lib/format'
import { buildContactVCard, vCardFileName } from '../lib/vcard'
import { useIsDesktop } from '../lib/useMediaQuery'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { HoverTip } from '../components/ui/HoverTip'
import { Ledger, LedgerRow } from '../components/ui/Ledger'
import { EventListSkeleton, EventRowsSkeleton } from '../components/ui/Skeleton'
import { WhatsAppIcon } from '../components/ui/WhatsAppIcon'

export function ContactsPage({ initialQuery = '' }: { initialQuery?: string }) {
  const isDesktop = useIsDesktop()
  const [contacts, setContacts] = useState<UnitContact[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState(initialQuery)
  const [reloadKey, setReloadKey] = useState(0)
  const [sort, setSort] = useState<{ key: ContactSortKey; direction: SortDirection }>({
    key: 'full_name',
    direction: 'asc',
  })

  useEffect(() => {
    let active = true
    setContacts(null)
    setFailed(false)
    fetchUnitContacts()
      .then((rows) => {
        if (active) setContacts(rows)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  const filtered = useMemo(
    () => sortContacts(filterContacts(contacts ?? [], query), sort.key, sort.direction),
    [contacts, query, sort],
  )

  const onSort = (key: ContactSortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    )

  return (
    <>
      <div className="page-head">
        <h1 className="t-title">אנשי קשר</h1>
      </div>
      <div className="admin-toolbar">
        <label className="search-field">
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          <span className="visually-hidden">חיפוש אנשי קשר</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="שם, או״ק, טלפון או דוא״ל"
          />
        </label>
      </div>

      {contacts === null && !failed ? (
        isDesktop ? (
          <EventRowsSkeleton />
        ) : (
          <EventListSkeleton />
        )
      ) : null}

      {failed ? (
        <EmptyState
          icon={<UserRound size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="טעינת אנשי הקשר נכשלה. בדקו את החיבור ונסו שוב."
          action={
            <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
              רענון
            </Button>
          }
        />
      ) : null}

      {contacts && filtered.length === 0 && query.trim() ? (
        <EmptyState
          icon={<Search size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="לא נמצאו אנשי קשר תואמים"
          action={
            <Button variant="ghost" onClick={() => setQuery('')}>
              ניקוי חיפוש
            </Button>
          }
        />
      ) : null}

      {contacts && filtered.length === 0 && !query.trim() ? (
        <EmptyState
          icon={<UserRound size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="אין אנשי קשר להצגה"
        />
      ) : null}

      {contacts && filtered.length > 0 && isDesktop ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {SORT_COLUMNS.map((column) => (
                  <SortHeader
                    key={column.key}
                    label={column.label}
                    direction={sort.key === column.key ? sort.direction : null}
                    onSort={() => onSort(column.key)}
                  />
                ))}
                <th>
                  <span className="visually-hidden">פעולות</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((contact) => {
                const tel = toTelHref(contact.phone)
                return (
                  <tr key={contact.id} className="is-static">
                    <td>{contact.full_name}</td>
                    <td className={monoClass(contact.callsign)}>{contact.callsign}</td>
                    <td className="num table-cell--nowrap">
                      {contact.phone ? (
                        tel ? (
                          <a
                            className={`ltr ${monoClass(contact.phone)}`}
                            href={tel}
                          >
                            {formatPhone(contact.phone)}
                          </a>
                        ) : (
                          <span className={`ltr ${monoClass(contact.phone)}`}>
                            {formatPhone(contact.phone)}
                          </span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <a className="ltr" href={`mailto:${contact.email}`}>
                        {contact.email}
                      </a>
                    </td>
                    <td>
                      <ContactActions contact={contact} labeled={false} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {contacts && filtered.length > 0 && !isDesktop ? (
        <ul className="stack-3">
          {filtered.map((contact) => {
            const tel = toTelHref(contact.phone)
            return (
              <li key={contact.id} className="card contact-card">
                <div className="contact-card__head">
                  <Avatar name={contact.full_name} size="lg" />
                  <div className="contact-card__identity">
                    <p className="t-section">{contact.full_name}</p>
                    <p className={`t-caption text-muted ${monoClass(contact.callsign)}`}>
                      {contact.callsign}
                    </p>
                  </div>
                </div>
                <Ledger>
                  <LedgerRow
                    label="טלפון"
                    numeric
                    isolate
                    value={
                      contact.phone ? (
                        tel ? (
                          <a href={tel}>{formatPhone(contact.phone)}</a>
                        ) : (
                          formatPhone(contact.phone)
                        )
                      ) : undefined
                    }
                  />
                  <LedgerRow
                    label="דוא״ל"
                    isolate
                    value={
                      <a href={`mailto:${contact.email}`}>{contact.email}</a>
                    }
                  />
                </Ledger>
                <ContactActions contact={contact} labeled />
              </li>
            )
          })}
        </ul>
      ) : null}
    </>
  )
}

const SORT_COLUMNS: { key: ContactSortKey; label: string }[] = [
  { key: 'full_name', label: 'שם מלא' },
  { key: 'callsign', label: 'או״ק' },
  { key: 'phone', label: 'טלפון' },
  { key: 'email', label: 'דוא״ל' },
]

function SortHeader({
  label,
  direction,
  onSort,
}: {
  label: string
  direction: SortDirection | null
  onSort: () => void
}) {
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown
  return (
    <th
      aria-sort={
        direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'
      }
    >
      <button
        type="button"
        className={direction ? 'table-sort table-sort--active' : 'table-sort'}
        onClick={onSort}
      >
        {label}
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </th>
  )
}

function ContactActions({
  contact,
  labeled,
}: {
  contact: UnitContact
  labeled: boolean
}) {
  const tel = toTelHref(contact.phone)
  const whatsapp = toWhatsAppHref(contact.phone)
  return (
    <div className={labeled ? 'contact-actions contact-actions--stack' : 'contact-actions'}>
      {tel ? (
        <ContactActionLink
          href={tel}
          label={`חיוג ל${contact.full_name}`}
          caption="התקשרות"
          labeled={labeled}
        >
          <Phone size={20} strokeWidth={1.75} aria-hidden="true" />
        </ContactActionLink>
      ) : null}
      {whatsapp ? (
        <ContactActionLink
          href={whatsapp}
          label={`שליחת וואטסאפ אל ${contact.full_name}`}
          caption="וואטסאפ"
          labeled={labeled}
          external
        >
          <WhatsAppIcon />
        </ContactActionLink>
      ) : null}
      <ContactActionLink
        onClick={() => downloadContactCard(contact)}
        label="שמירה באנשי הקשר בטלפון"
        caption="שמירה"
        labeled={labeled}
      >
        <UserPlus size={20} strokeWidth={1.75} aria-hidden="true" />
      </ContactActionLink>
    </div>
  )
}

function downloadContactCard(contact: UnitContact) {
  const blob = new Blob([buildContactVCard(contact)], {
    type: 'text/vcard;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = vCardFileName(contact)
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Phones (iPhone Safari especially) read the file after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function ContactActionLink({
  href,
  onClick,
  label,
  caption,
  labeled,
  external,
  children,
}: {
  href?: string
  onClick?: () => void
  label: string
  caption: string
  labeled: boolean
  external?: boolean
  children: ReactNode
}) {
  const className = ['btn', labeled ? 'btn--secondary' : 'btn--ghost btn--icon'].join(' ')
  return (
    <HoverTip
      text={label}
      mode="always"
      // The tip must not take the press: that cancels the call and the WhatsApp link.
      pinOnClick={false}
      tabIndex={-1}
      className="contact-actions__tip"
    >
      {href ? (
        <a
          className={className}
          href={href}
          aria-label={label}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {children}
          {labeled ? caption : null}
        </a>
      ) : (
        <button type="button" className={className} onClick={onClick} aria-label={label}>
          {children}
          {labeled ? caption : null}
        </button>
      )}
    </HoverTip>
  )
}
