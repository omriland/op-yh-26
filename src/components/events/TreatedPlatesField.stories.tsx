import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TreatedPlatesField } from './TreatedPlatesField'
import {
  commitTreatedPlate,
  removeTreatedPlate,
  setTreatedPlateLeftWhere,
  type TreatedPlate,
} from '../../lib/treatedPlates'
import { SAMPLE_TREATED_PLATES } from '../../stories/fixtures/events'

type DemoProps = {
  initialPlates: TreatedPlate[]
  initialPending?: string
  initialError?: string
  disabled?: boolean
}

function TreatedPlatesFieldDemo({ initialPlates, initialPending = '', initialError, disabled }: DemoProps) {
  const [plates, setPlates] = useState(initialPlates)
  const [pending, setPending] = useState(initialPending)
  const [error, setError] = useState(initialError)

  function commit() {
    const result = commitTreatedPlate(pending, plates)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setPlates(result.plates)
    setPending('')
    setError(undefined)
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <TreatedPlatesField
        plates={plates}
        pending={pending}
        error={error}
        disabled={disabled}
        onPendingChange={(value) => {
          setPending(value)
          setError(undefined)
        }}
        onCommit={commit}
        onRemove={(key) => setPlates((current) => removeTreatedPlate(current, key))}
        onLeftWhereChange={(key, value) =>
          setPlates((current) => setTreatedPlateLeftWhere(current, key, value))
        }
      />
    </div>
  )
}

const meta = {
  title: 'Features/Events/TreatedPlatesField',
  component: TreatedPlatesFieldDemo,
  args: { initialPlates: SAMPLE_TREATED_PLATES },
  parameters: {
    docs: {
      description: {
        component:
          'הקלידו מספר (5 עד 8 ספרות) ולחצו "הוספה" כדי להוסיף רכב; ה-X מסיר. ' +
          'לא ניתן להציג בלי שינוי קוד: חיפוש פרטי הרכב במאגר. רכב שנוסף נשאר במצב טעינה, ' +
          'וגם מצב "נכשל" מוצג רק בנתוני הדוגמה (בסיפור FailedLookup).',
      },
    },
  },
} satisfies Meta<typeof TreatedPlatesFieldDemo>

export default meta
type Story = StoryObj<typeof meta>

export const WithPlates: Story = {}

export const Empty: Story = { args: { initialPlates: [] } }

export const TypedNumber: Story = { args: { initialPlates: [], initialPending: '123456' } }

export const WithError: Story = {
  args: { initialPlates: [], initialPending: '123', initialError: 'יש להזין 5 עד 8 ספרות.' },
}

export const FailedLookup: Story = {
  args: {
    initialPlates: [{ ...SAMPLE_TREATED_PLATES[0], details_status: 'failed' }],
  },
}

export const ReadOnly: Story = { args: { disabled: true } }
