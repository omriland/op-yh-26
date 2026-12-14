import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { LocationPlacesField } from './LocationPlacesField'
import type { LocationPlaceFields } from '../../lib/systemDistricts'
import { EMPTY_LOCATION_PLACE, PICKED_LOCATION_PLACE } from '../../stories/fixtures/eventForms'

type DemoProps = Omit<
  React.ComponentProps<typeof LocationPlacesField>,
  'value' | 'onChange'
> & { initialValue: LocationPlaceFields }

function LocationPlacesFieldDemo({ initialValue, ...fieldProps }: DemoProps) {
  const [value, setValue] = useState(initialValue)
  return (
    <div style={{ maxWidth: 480 }}>
      <LocationPlacesField {...fieldProps} value={value} onChange={setValue} />
    </div>
  )
}

const meta = {
  title: 'Features/Events/LocationPlacesField',
  component: LocationPlacesFieldDemo,
  args: { initialValue: EMPTY_LOCATION_PLACE },
  parameters: {
    docs: {
      description: {
        component:
          'אין מפתח Google Maps ב-Storybook, ולכן השדה מציג את מצב הגיבוי: הקלדה חופשית בלי הצעות. ' +
          'לא ניתן להציג בלי שינוי קוד: רשימת הצעות מ-Google, בחירת מקום (onPlaceCommit) ' +
          'וחיפוש צמתים בכבישים (דורש גישה למסד הנתונים).',
      },
    },
  },
} satisfies Meta<typeof LocationPlacesFieldDemo>

export default meta
type Story = StoryObj<typeof meta>

/** Type any text: it is kept as free text. */
export const ManualEntry: Story = {}

export const WithValue: Story = { args: { initialValue: PICKED_LOCATION_PLACE } }

export const Required: Story = { args: { required: true } }

export const WithError: Story = { args: { error: 'יש להזין מיקום', required: true } }

export const HiddenLabel: Story = { args: { hideLabel: true } }
