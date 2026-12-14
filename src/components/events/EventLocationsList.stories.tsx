import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventLocationsList } from './EventLocationsList'
import type { LocationPlaceFields } from '../../lib/systemDistricts'
import { SAMPLE_LOCATION_ROWS } from '../../stories/fixtures/eventForms'

type DemoProps = Pick<React.ComponentProps<typeof EventLocationsList>, 'rows' | 'asTable'>

function EventLocationsListDemo({ rows, asTable }: DemoProps) {
  const [drafts, setDrafts] = useState<Record<string, LocationPlaceFields>>({})
  return (
    <EventLocationsList
      rows={rows}
      asTable={asTable}
      drafts={drafts}
      onDraftChange={(eventId, next) => setDrafts((current) => ({ ...current, [eventId]: next }))}
      onPlaceCommit={() => undefined}
      onOpen={() => undefined}
    />
  )
}

const meta = {
  title: 'Features/Events/EventLocationsList',
  component: EventLocationsListDemo,
  args: { rows: SAMPLE_LOCATION_ROWS, asTable: false },
  parameters: {
    docs: {
      description: {
        component:
          'רשימת אירועים להשלמת מיקום. שדה המיקום בכל שורה מוצג במצב גיבוי כי אין מפתח Google Maps ב-Storybook. ' +
          'לא ניתן להציג בלי שינוי קוד: הצעות מקומות ושמירת מקום שנבחר.',
      },
    },
  },
} satisfies Meta<typeof EventLocationsListDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Cards: Story = {}

export const Table: Story = { args: { asTable: true } }

export const Empty: Story = { args: { rows: [] } }
