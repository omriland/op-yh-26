import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '../ui/Button'
import { JointEventConfirmDialog } from './JointEventConfirmDialog'

function JointEventConfirmDialogDemo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>פתיחת הדיאלוג</Button>
      <JointEventConfirmDialog
        open={open}
        onProceed={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </>
  )
}

const meta = {
  title: 'Features/Events/JointEventConfirmDialog',
  component: JointEventConfirmDialogDemo,
  parameters: {
    docs: {
      description: {
        component:
          'אישור לפני יצירת אירוע משותף. הכפתור בסיפור פותח אותו; שני הכפתורים סוגרים. ' +
          'אין מצב שלא ניתן להציג בלי שינוי קוד.',
      },
    },
  },
} satisfies Meta<typeof JointEventConfirmDialogDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
