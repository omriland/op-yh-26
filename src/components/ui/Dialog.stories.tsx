import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { TextField } from './TextField'

type DemoProps = { form?: boolean; wide?: boolean }

function DialogDemo({ form, wide }: DemoProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>פתיחת חלון</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="עריכת פרטי אירוע"
        form={form}
        wide={wide}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>ביטול</Button>
            <Button onClick={() => setOpen(false)}>שמירה</Button>
          </>
        }
      >
        <p>עדכנו את פרטי האירוע ולחצו על שמירה.</p>
        {form ? <TextField label="כתובת" defaultValue="הרצל 12, תל אביב" /> : null}
      </Dialog>
    </>
  )
}

const meta = {
  title: 'Primitives/Dialog',
  component: DialogDemo,
} satisfies Meta<typeof DialogDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Form: Story = { args: { form: true } }
export const Wide: Story = { args: { wide: true } }
