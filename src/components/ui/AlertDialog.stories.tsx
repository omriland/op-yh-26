import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { AlertDialogStatus } from '../../lib/alertDialog'
import { AlertDialog } from './AlertDialog'
import { Button } from './Button'

type DemoProps = { status: AlertDialogStatus; title: string; busy?: boolean }

function AlertDialogDemo({ status, title, busy }: DemoProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>פתיחת התראה</Button>
      <AlertDialog
        open={open}
        status={status}
        title={title}
        busy={busy}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>ביטול</Button>
            <Button variant={status === 'danger' ? 'destructive' : 'primary'} onClick={() => setOpen(false)}>
              אישור
            </Button>
          </>
        }
      >
        האם להמשיך? לא ניתן לבטל את הפעולה.
      </AlertDialog>
    </>
  )
}

const meta = {
  title: 'Primitives/AlertDialog',
  component: AlertDialogDemo,
  args: { status: 'default', title: 'לאשר את הפעולה?' },
} satisfies Meta<typeof AlertDialogDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Accent: Story = { args: { status: 'accent' } }
export const Success: Story = { args: { status: 'success', title: 'האירוע נשמר' } }
export const Warning: Story = { args: { status: 'warning', title: 'חסרים פרטים באירוע' } }
export const Danger: Story = { args: { status: 'danger', title: 'למחוק את האירוע?' } }
export const Busy: Story = { args: { status: 'danger', title: 'מוחק…', busy: true } }
