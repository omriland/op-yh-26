import { useEffect, useMemo, useState } from 'react'
import { Search, UserRound } from 'lucide-react'
import { fetchUnitContacts, type UnitContact } from '../lib/contacts'
import { monoClass } from '../lib/format'
import { filterVolunteersForPersonalFiles } from '../lib/personalFilesList'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { EventListSkeleton } from '../components/ui/Skeleton'

type PersonalFilesListPageProps = {
  onOpenFile: (subjectId: string) => void
}

function VolunteerRow({ volunteer, onOpen }: { volunteer: UnitContact; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="personal-files-row" onClick={onOpen}>
        <Avatar name={volunteer.full_name} size="lg" />
        <span className="personal-files-row__name">
          <span className="t-section">{volunteer.full_name}</span>
          <span className={`t-caption text-muted ${monoClass(volunteer.callsign)}`}>
            {volunteer.callsign}
          </span>
        </span>
      </button>
    </li>
  )
}

export function PersonalFilesListPage({ onOpenFile }: PersonalFilesListPageProps) {
  const [volunteers, setVolunteers] = useState<UnitContact[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setVolunteers(null)
    setFailed(false)
    fetchUnitContacts()
      .then((rows) => {
        if (active) setVolunteers(rows)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  const shown = useMemo(
    () => filterVolunteersForPersonalFiles(volunteers ?? [], query),
    [volunteers, query],
  )

  const body = () => {
    if (failed) {
      return (
        <EmptyState
          icon={<UserRound size={40} strokeWidth={1.75} aria-hidden="true" />}
          title="טעינת המתנדבים נכשלה. בדקו את החיבור ונסו שוב."
          action={
            <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
              רענון
            </Button>
          }
        />
      )
    }
    if (!volunteers) return <EventListSkeleton />
    if (shown.length === 0) {
      return (
        <EmptyState
          icon={<UserRound size={40} strokeWidth={1.75} aria-hidden="true" />}
          title={query.trim() ? 'לא נמצאו מתנדבים' : 'אין מתנדבים להצגה'}
        />
      )
    }
    return (
      <ul className="personal-files-list">
        {shown.map((volunteer) => (
          <VolunteerRow
            key={volunteer.id}
            volunteer={volunteer}
            onOpen={() => onOpenFile(volunteer.id)}
          />
        ))}
      </ul>
    )
  }

  return (
    <>
      <div className="page-head">
        <h1 className="t-title">תיקים אישיים</h1>
      </div>
      <div className="admin-toolbar">
        <label className="search-field">
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          <span className="visually-hidden">חיפוש מתנדבים</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="שם או או״ק"
          />
        </label>
      </div>
      {body()}
    </>
  )
}
