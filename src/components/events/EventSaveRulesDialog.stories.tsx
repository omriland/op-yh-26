import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '../ui/Button'
import { EventSaveRulesDialog } from './EventSaveRulesDialog'
import { MISSING_DETAILS_ISSUE, PHOTO_PROMPT_ISSUE } from '../../stories/fixtures/eventForms'

type DemoProps = Pick<React.ComponentProps<typeof EventSaveRulesDialog>, 'issues'>

function EventSaveRulesDialogDemo({ issues }: DemoProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>פתיחת הדיאלוג</Button>
      <EventSaveRulesDialog
        open={open}
        issues={issues}
        onBack={() => setOpen(false)}
        onProceed={() => setOpen(false)}
      />
    </>
  )
}

const meta = {
  title: 'Features/Events/EventSaveRulesDialog',
  component: EventSaveRulesDialogDemo,
  args: { issues: [MISSING_DETAILS_ISSUE] },
  parameters: {
    docs: {
      description: {
        component:
          'התראה לפני שמירה. הכפתור בסיפור פותח אותה; "חזרה" והכפתור הראשי סוגרים אותה. ' +
          'אין מצב שלא ניתן להציג בלי שינוי קוד.',
      },
    },
  },
} satisfies Meta<typeof EventSaveRulesDialogDemo>

export default meta
type Story = StoryObj<typeof meta>

export const MissingDetails: Story = {}

export const VehiclePhotos: Story = { args: { issues: [PHOTO_PROMPT_ISSUE] } }

export const PhotosAndText: Story = {
  args: { issues: [MISSING_DETAILS_ISSUE, PHOTO_PROMPT_ISSUE] },
}
