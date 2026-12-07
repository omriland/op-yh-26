import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '../ui/Button'
import { AssignedVolunteerEditBlockedDialog } from './AssignedVolunteerEditBlockedDialog'

function AssignedVolunteerEditBlockedDialogDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>פתיחת הדיאלוג</Button>
      <AssignedVolunteerEditBlockedDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

const meta = {
  title: 'Features/Events/AssignedVolunteerEditBlockedDialog',
  component: AssignedVolunteerEditBlockedDialogDemo,
  parameters: {
    docs: {
      description: {
        component:
          'חסימת עריכה למתנדב שמשובץ לאירוע. הכפתור בסיפור פותח אותה והכפתור בתוכה סוגר. ' +
          'אין מצב שלא ניתן להציג בלי שינוי קוד.',
      },
    },
  },
} satisfies Meta<typeof AssignedVolunteerEditBlockedDialogDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
